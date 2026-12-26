const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('../database');
const { decodeHtml } = require('../utils/html');
const { getYT } = require('./ytStreamResolver');
const { parseVideoItem } = require('../utils/youtubeHelpers');
const { isValidYouTubeId, stripProtoPollutionKeys } = require('../utils/security');
const {
  noteRateLimit,
  isRateLimited,
  canRecCall,
  consumeRecCall,
  getRateLimiterSnapshot,
} = require('./ytRateLimiter');

const TARGET_TOTAL = 12;
const MAX_CHANNEL_POOL = 4;
const MIN_VIDEO_DURATION_SEC = 60;
const MIN_UNSEEN_POOL_SIZE = 15;
const MAX_POOL_ENTRIES = 120;
const MAX_DURATION_ENTRIES = 1500;
const RSS_TIMEOUT_MS = 5000;
const PACING_DELAY_MS = 450;

const CHANNEL_RSS_TTL_MS = 30 * 60 * 1000;
const RELATED_POOL_TTL_MS = 60 * 60 * 1000;
const TOPIC_POOL_TTL_MS = 2 * 60 * 60 * 1000;
const DURATION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const YT_RECS_STATE_FILE = path.join(DATA_DIR, 'yt_recs_state.json');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'you', 'are', 'was',
  'how', 'what', 'why', 'when', 'where', 'who', 'can', 'will', 'new', 'best', 'top',
  'full', 'official', 'video', 'youtube', 'watch', 'live', 'episode', 'part', 'feat',
  'ft', 'vs', 'hd', '4k', 'shorts', 'short', 'clip', 'clips', 'highlights', 'review',
  'latest', '2024', '2025', '2026', '2027', 'free', 'online', 'today', 'now', 'all',
]);

const LANGUAGE_HINTS = {
  hindi: /\b(hindi|hinglish|desi|bharat|india|indian|kaise|kya|kyu|kyun|aur|mein|hai|nahi|karo|bhai|yaar|baat|samjho|seekho|kahani|vlog)\b/i,
  urdu: /\b(urdu|pakistan|pakistani|kahani|dastaan|shair|gazal|ghazal|kya|aur|mein|hai)\b/i,
  punjabi: /\b(punjabi|punjab|gabru|jatt|yaar|dil|tera|mera)\b/i,
  tamil: /\b(tamil|chennai|kollywood)\b/i,
  telugu: /\b(telugu|hyderabad|tollywood)\b/i,
  bengali: /\b(bengali|bangla|kolkata)\b/i,
  marathi: /\b(marathi|pune|mumbai)\b/i,
  english: /\b(explained|tutorial|guide|documentary|breakdown|podcast|analysis|deep dive|science|history|tech|coding|gaming|news|essay)\b/i,
};

let persistedState = {
  channelFetchedAt: {}, // { [channelKey]: ts }
  relatedFetchedAt: {}, // { [videoId]: ts }
  topicFetchedAt: {},   // { [topicKey]: ts }
  lastRelatedRefreshAt: 0,
  lastTopicRefreshAt: 0,
  channelPool: [],      // persisted candidate videos from liked channels
  relatedPool: [],      // persisted candidate videos from watch_next_feed
  topicPool: [],        // persisted candidate videos from topic searches
  durationCache: {},    // { [videoId]: { dur: number, ts: number } }
};

function loadState() {
  try {
    if (!fs.existsSync(YT_RECS_STATE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(YT_RECS_STATE_FILE, 'utf8'));
    if (!raw || typeof raw !== 'object') return;
    persistedState = {
      channelFetchedAt: raw.channelFetchedAt && typeof raw.channelFetchedAt === 'object' ? raw.channelFetchedAt : {},
      relatedFetchedAt: raw.relatedFetchedAt && typeof raw.relatedFetchedAt === 'object' ? raw.relatedFetchedAt : {},
      topicFetchedAt: raw.topicFetchedAt && typeof raw.topicFetchedAt === 'object' ? raw.topicFetchedAt : {},
      lastRelatedRefreshAt: Number(raw.lastRelatedRefreshAt) || 0,
      lastTopicRefreshAt: Number(raw.lastTopicRefreshAt) || 0,
      channelPool: Array.isArray(raw.channelPool) ? raw.channelPool : [],
      relatedPool: Array.isArray(raw.relatedPool) ? raw.relatedPool : [],
      topicPool: Array.isArray(raw.topicPool) ? raw.topicPool : [],
      durationCache: raw.durationCache && typeof raw.durationCache === 'object' ? raw.durationCache : {},
    };
  } catch (err) {
    console.warn('[YTRecs] Failed to load state:', err.message);
  }
}

function saveState() {
  try {
    const now = Date.now();
    // Prune expired duration cache entries
    const durEntries = Object.entries(persistedState.durationCache)
      .filter(([, entry]) => entry && now - (entry.ts || 0) <= DURATION_CACHE_TTL_MS)
      .slice(-MAX_DURATION_ENTRIES);
    persistedState.durationCache = Object.fromEntries(durEntries);
    persistedState.channelPool = persistedState.channelPool.slice(0, MAX_POOL_ENTRIES);
    persistedState.relatedPool = persistedState.relatedPool.slice(0, MAX_POOL_ENTRIES);
    persistedState.topicPool = persistedState.topicPool.slice(0, MAX_POOL_ENTRIES);
    fs.writeFileSync(YT_RECS_STATE_FILE, JSON.stringify(persistedState), 'utf8');
  } catch (err) {
    console.warn('[YTRecs] Failed to save state:', err.message);
  }
}

loadState();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeTextKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF\u0900-\u097F\u0A00-\u0A7F\u0B80-\u0BFF\u0C00-\u0C7F]+/g, ' ')
    .trim();
}

function getVideoDedupKey(video) {
  const titleKey = normalizeTextKey(video?.title || '');
  const chKey = normalizeTextKey(video?.channelTitle || video?.artist || '');
  if (!titleKey) return '';
  return `${titleKey}::${chKey}`;
}

function detectTextLanguage(text) {
  const raw = String(text || '');
  if (!raw) return '';
  if (/[\u0900-\u097F]/.test(raw)) return 'hindi';
  if (/[\u0A00-\u0A7F]/.test(raw)) return 'punjabi';
  if (/[\u0600-\u06FF]/.test(raw)) return 'urdu';
  if (/[\u0B80-\u0BFF]/.test(raw)) return 'tamil';
  if (/[\u0C00-\u0C7F]/.test(raw)) return 'telugu';
  if (/[\u0980-\u09FF]/.test(raw)) return 'bengali';

  for (const [lang, pattern] of Object.entries(LANGUAGE_HINTS)) {
    if (lang === 'english') continue;
    if (pattern.test(raw)) return lang;
  }
  if (LANGUAGE_HINTS.english.test(raw)) return 'english';
  return '';
}

function parsePublishedAgeDays(publishedText) {
  if (typeof publishedText === 'number' && Number.isFinite(publishedText) && publishedText > 0) {
    return Math.max(0, (Date.now() - publishedText) / (24 * 60 * 60 * 1000));
  }
  const raw = String(publishedText || '').trim();
  if (!raw) return 9999;

  // Support ISO timestamps from YouTube Atom RSS feeds
  const parsedIso = Date.parse(raw);
  if (Number.isFinite(parsedIso) && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return Math.max(0, (Date.now() - parsedIso) / (24 * 60 * 60 * 1000));
  }

  const lower = raw.toLowerCase();
  const match = lower.match(/(\d+)\s*(second|sec|minute|min|hour|hr|day|week|month|year)/i);
  if (!match) {
    if (/just now|today/i.test(lower)) return 0;
    if (/yesterday/i.test(lower)) return 1;
    return 9999;
  }
  const num = parseInt(match[1], 10) || 0;
  const unit = match[2].toLowerCase();
  if (unit.startsWith('sec') || unit.startsWith('min')) return num / 1440;
  if (unit.startsWith('hour') || unit.startsWith('hr')) return num / 24;
  if (unit.startsWith('day')) return num;
  if (unit.startsWith('week')) return num * 7;
  if (unit.startsWith('month')) return num * 30;
  if (unit.startsWith('year')) return num * 365;
  return 9999;
}

function seededShuffle(items, seed) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const hash = crypto.createHash('sha1').update(`${seed}:${i}:${arr[i]?.id || arr[i] || ''}`).digest();
    const j = hash.readUInt32BE(0) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function mergeIntoPool(existingPool, incoming) {
  const byId = new Map();
  for (const item of [...incoming, ...existingPool]) {
    if (!item || !isValidYouTubeId(item.id) || !item.title) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
    } else if (!(Number(prev.duration) > 0) && Number(item.duration) > 0) {
      byId.set(item.id, { ...prev, duration: item.duration });
    }
  }
  return Array.from(byId.values()).slice(0, MAX_POOL_ENTRIES);
}

function extractXmlTag(block, tagName) {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`, 'i');
  const m = block.match(re);
  if (!m) return '';
  return decodeHtml(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim());
}

function parseChannelRssXml(xml, fallbackChannelId = '', fallbackChannelName = '') {
  if (!xml || typeof xml !== 'string') return [];
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
  const videos = [];

  for (const entry of entries) {
    const videoId = extractXmlTag(entry, 'yt:videoId');
    if (!videoId || !isValidYouTubeId(videoId)) continue;
    const title = extractXmlTag(entry, 'title');
    if (!title) continue;
    const channelId = extractXmlTag(entry, 'yt:channelId') || fallbackChannelId;
    const authorMatch = entry.match(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/i);
    const channelTitle = authorMatch ? decodeHtml(authorMatch[1].trim()) : fallbackChannelName;
    const published = extractXmlTag(entry, 'published');
    const thumbMatch = entry.match(/<media:thumbnail[^>]*url="([^"]+)"/i);
    const albumArt = thumbMatch ? decodeHtml(thumbMatch[1]) : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const cachedDur = persistedState.durationCache[videoId]?.dur || 0;

    // YouTube Shorts links appear as /shorts/ in RSS feeds; exclude them immediately
    if (/youtube\.com\/shorts\//i.test(entry)) continue;

    videos.push({
      id: videoId,
      source: 'youtube',
      title,
      artist: channelTitle || fallbackChannelName || 'Unknown',
      channelId,
      channelTitle: channelTitle || fallbackChannelName || 'Unknown',
      channelAvatar: '',
      album: '',
      albumArt,
      duration: cachedDur,
      published,
      type: 'video',
    });
  }
  return videos;
}

async function fetchChannelRssVideos(channel) {
  if (!channel?.id || !channel.id.startsWith('UC') || channel.id.length < 20) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RSS_TIMEOUT_MS);
  try {
    const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.id)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const xml = await res.text();
    return parseChannelRssXml(xml, channel.id, channel.name);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getCachedDuration(videoId) {
  const entry = persistedState.durationCache[videoId];
  if (!entry) return null;
  if (Date.now() - (entry.ts || 0) > DURATION_CACHE_TTL_MS) {
    delete persistedState.durationCache[videoId];
    return null;
  }
  return Number(entry.dur) || 0;
}

function setCachedDuration(videoId, seconds) {
  if (!videoId || !(seconds >= 0)) return;
  persistedState.durationCache[videoId] = { dur: Math.round(seconds), ts: Date.now() };
}

function extractTopicPhrases(titles = [], maxTopics = 3) {
  const result = [];
  const seen = new Set();
  for (const title of titles) {
    const clean = normalizeTextKey(title);
    const words = clean.split(/\s+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
    const phrase = words.slice(0, 3).join(' ');
    if (phrase.length >= 5 && !seen.has(phrase)) {
      seen.add(phrase);
      result.push(phrase);
    }
    if (result.length >= maxTopics) break;
  }
  return result;
}

function getTopicTerms(queries = [], seedVideos = []) {
  const terms = new Set();
  for (const q of [...queries, ...seedVideos.map((v) => v.title || '')]) {
    const words = normalizeTextKey(q)
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !LANGUAGE_HINTS[w]);
    for (const w of words) terms.add(w);
  }
  return terms;
}

function scoreTopicRelevance(video, topicTerms) {
  if (!topicTerms || topicTerms.size === 0) return 0;
  const hay = normalizeTextKey(`${video?.title || ''} ${video?.channelTitle || video?.artist || ''}`);
  if (!hay) return 0;
  let score = 0;
  for (const term of topicTerms) {
    if (hay.includes(term)) score += 1;
  }
  return score;
}

function scoreLanguageMatch(video, preferredLanguages) {
  if (!preferredLanguages.length) return 0;
  const text = `${video?.title || ''} ${video?.channelTitle || video?.artist || ''}`;
  const detected = detectTextLanguage(text);
  if (!detected) return 0;
  const idx = preferredLanguages.indexOf(detected);
  if (idx === 0) return 2;
  if (idx > 0) return 1;
  return 0;
}

function sanitizeInput(rawBody = {}) {
  const clean = stripProtoPollutionKeys(rawBody);
  const strList = (arr, max, len = 180) =>
    Array.isArray(arr)
      ? arr.filter((x) => typeof x === 'string' && x.trim()).slice(0, max).map((x) => x.trim().slice(0, len))
      : [];

  const likedChannels = (Array.isArray(clean.likedChannels) ? clean.likedChannels : [])
    .slice(0, 12)
    .filter((c) => c && typeof c === 'object' && (c.id || c.name))
    .map((c) => ({
      id: typeof c.id === 'string' ? c.id.trim().slice(0, 128) : '',
      name: typeof c.name === 'string' ? c.name.trim().slice(0, 128) : '',
    }))
    .filter((c) => c.id || c.name);

  const seedVideos = (Array.isArray(clean.seedVideos) ? clean.seedVideos : [])
    .slice(0, 8)
    .filter((v) => v && typeof v === 'object' && v.id && isValidYouTubeId(String(v.id)))
    .map((v) => ({
      id: String(v.id),
      title: typeof v.title === 'string' ? v.title.trim().slice(0, 200) : '',
      artist: typeof v.artist === 'string' ? v.artist.trim().slice(0, 128) : '',
      channelId: typeof v.channelId === 'string' ? v.channelId.trim().slice(0, 128) : '',
    }));

  return {
    likedChannels,
    seedVideos,
    watchedVideoIds: strList(clean.watchedVideoIds, 800, 64),
    watchedVideoKeys: strList(clean.watchedVideoKeys, 800, 240).map((k) => k.toLowerCase()),
    excludeIds: strList(clean.excludeIds, 300, 64),
    lastRecommendedIds: strList(clean.lastRecommendedIds, 40, 64),
    searchTopics: strList(clean.searchTopics, 12, 120),
    preferredLanguages: strList(clean.preferredLanguages, 3, 32).map((l) => l.toLowerCase()),
    refreshNonce:
      typeof clean.refreshNonce === 'string' || typeof clean.refreshNonce === 'number'
        ? String(clean.refreshNonce).slice(0, 64)
        : '',
  };
}

function buildTopicQueriesLocal(input, likedChannelVideos = []) {
  const seedTopics = [...input.searchTopics.slice(0, 2)];

  // Include topic phrases from watched videos AND liked channels' latest RSS titles
  const candidateTitles = [
    ...input.seedVideos.map((v) => v.title),
    ...likedChannelVideos.slice(0, 6).map((v) => v.title),
    ...persistedState.relatedPool.slice(0, 6).map((v) => v.title),
  ];
  const extracted = extractTopicPhrases(candidateTitles, 4);
  for (const phrase of extracted) {
    if (seedTopics.length >= 4) break;
    if (!seedTopics.some((t) => normalizeTextKey(t) === normalizeTextKey(phrase))) {
      seedTopics.push(phrase);
    }
  }

  // Also include a liked channel name as a related-content discovery seed when fewer than 4 topics
  for (const ch of input.likedChannels.slice(0, 2)) {
    if (seedTopics.length >= 4) break;
    const name = String(ch?.name || '').trim();
    if (name && !seedTopics.some((t) => normalizeTextKey(t) === normalizeTextKey(name))) {
      seedTopics.push(name);
    }
  }

  const primaryLang = input.preferredLanguages[0] || '';
  const queries = [];
  const seen = new Set();
  for (const topic of seedTopics) {
    const topicLang = detectTextLanguage(topic);
    const isLikedChannelName = input.likedChannels.some(
      (ch) => normalizeTextKey(ch.name) === normalizeTextKey(topic)
    );
    const q =
      isLikedChannelName
        ? `${topic} similar`
        : primaryLang && primaryLang !== 'english' && !topicLang
        ? `${topic} ${primaryLang}`
        : topic;
    const key = normalizeTextKey(q);
    if (key && !seen.has(key)) {
      seen.add(key);
      queries.push(q);
    }
  }
  return queries.slice(0, 4);
}

async function resolveMissingDurationBudgeted(videoId, youtube) {
  const cached = getCachedDuration(videoId);
  if (cached !== null) return cached;
  if (!consumeRecCall('duration')) return 0;

  try {
    const info = await youtube.getBasicInfo(videoId);
    const seconds = Math.round(Number(info?.basic_info?.duration) || 0);
    setCachedDuration(videoId, seconds);
    return seconds;
  } catch (err) {
    if (/\b(403|429)\b/.test(String(err?.message || ''))) {
      noteRateLimit();
    }
    return 0;
  }
}

async function maybeRefreshChannels(likedChannels, getYoutubeFn) {
  const now = Date.now();
  let updated = false;
  const staleChannels = likedChannels
    .slice(0, 5)
    .filter((ch) => {
      const key = (ch.id || ch.name).toLowerCase();
      return now - (persistedState.channelFetchedAt[key] || 0) >= CHANNEL_RSS_TTL_MS;
    });

  // Always prefer official public Atom RSS feed (zero youtubei quota cost!)
  let fallbackUsed = false;
  for (const ch of staleChannels) {
    const key = (ch.id || ch.name).toLowerCase();
    const rssVideos = await fetchChannelRssVideos(ch);
    if (rssVideos && rssVideos.length > 0) {
      persistedState.channelPool = mergeIntoPool(persistedState.channelPool, rssVideos);
      persistedState.channelFetchedAt[key] = now;
      updated = true;
      if (staleChannels.length > 1) await sleep(150);
      continue;
    }

    // Only allow at most 1 direct getChannel fallback per cycle (no internal youtube.search fan-out!)
    if (!fallbackUsed && ch.id?.startsWith('UC') && canRecCall('info') && consumeRecCall('info')) {
      fallbackUsed = true;
      try {
        const youtube = await getYoutubeFn();
        if (typeof youtube.getChannel === 'function') {
          const channel = await youtube.getChannel(ch.id);
          const channelVideos = await channel.getVideos().catch(() => ({ videos: [] }));
          const channelName = channel?.metadata?.title || ch.name || 'YouTube Channel';
          const videos = (channelVideos?.videos || [])
            .map((v) => parseVideoItem(v, channelName))
            .filter((v) => v && isValidYouTubeId(v.id))
            .slice(0, 12);
          if (videos.length > 0) {
            persistedState.channelPool = mergeIntoPool(persistedState.channelPool, videos);
            persistedState.channelFetchedAt[key] = now;
            updated = true;
          }
        }
      } catch (err) {
        if (/\b(403|429)\b/.test(String(err?.message || ''))) {
          noteRateLimit();
          break;
        }
      }
    }
  }
  return updated;
}

async function maybeRefreshOneRelatedSeed(seedVideos, unseenCount, getYoutubeFn) {
  const now = Date.now();
  const isStale = now - persistedState.lastRelatedRefreshAt >= RELATED_POOL_TTL_MS;
  if (unseenCount >= MIN_UNSEEN_POOL_SIZE && !isStale) return false;
  if (seedVideos.length === 0 || !canRecCall('info')) return false;

  // Pick the stalest seed video (at most 1 getInfo call per cycle!)
  const ordered = [...seedVideos].sort(
    (a, b) => (persistedState.relatedFetchedAt[a.id] || 0) - (persistedState.relatedFetchedAt[b.id] || 0)
  );
  const seed = ordered[0];
  if (now - (persistedState.relatedFetchedAt[seed.id] || 0) < RELATED_POOL_TTL_MS && unseenCount >= 8) {
    return false;
  }

  if (!consumeRecCall('info')) return false;
  try {
    const youtube = await getYoutubeFn();
    const info = await youtube.getInfo(seed.id);
    const feed = Array.isArray(info?.watch_next_feed) ? info.watch_next_feed : [];
    const videos = [];
    for (const item of feed) {
      if (!item) continue;
      if (item.type !== 'LockupView' && item.type !== 'CompactVideo' && item.type !== 'Video') {
        if (item.content_type && item.content_type !== 'VIDEO') continue;
      }
      const parsed = parseVideoItem(item);
      if (parsed && isValidYouTubeId(parsed.id) && parsed.title) {
        videos.push(parsed);
      }
    }
    persistedState.relatedFetchedAt[seed.id] = now;
    persistedState.lastRelatedRefreshAt = now;
    if (videos.length > 0) {
      persistedState.relatedPool = mergeIntoPool(persistedState.relatedPool, videos);
      return true;
    }
  } catch (err) {
    if (/\b(403|429)\b/.test(String(err?.message || ''))) {
      noteRateLimit();
    }
  }
  return false;
}

async function maybeRefreshOneTopic(topicQueries, unseenCount, getYoutubeFn) {
  const now = Date.now();
  const isStale = now - persistedState.lastTopicRefreshAt >= TOPIC_POOL_TTL_MS;
  if (unseenCount >= MIN_UNSEEN_POOL_SIZE && !isStale) return false;
  if (topicQueries.length === 0 || !canRecCall('search')) return false;

  // Pick the stalest topic query (at most 1 youtubei/v1/search call per cycle!)
  const ordered = [...topicQueries].sort((a, b) => {
    const ak = normalizeTextKey(a);
    const bk = normalizeTextKey(b);
    return (persistedState.topicFetchedAt[ak] || 0) - (persistedState.topicFetchedAt[bk] || 0);
  });
  const query = ordered[0];
  const queryKey = normalizeTextKey(query);
  if (now - (persistedState.topicFetchedAt[queryKey] || 0) < TOPIC_POOL_TTL_MS && unseenCount >= 8) {
    return false;
  }

  if (!consumeRecCall('search')) return false;
  try {
    const youtube = await getYoutubeFn();
    const res = await youtube.search(query, { type: 'video' });
    const videos = [];
    for (const item of res?.results || []) {
      if (item.type === 'Video' || item.type === 'CompactVideo' || item.type === 'LockupView') {
        const parsed = parseVideoItem(item);
        if (parsed && isValidYouTubeId(parsed.id) && parsed.title) {
          videos.push(parsed);
        }
      }
    }
    persistedState.topicFetchedAt[queryKey] = now;
    persistedState.lastTopicRefreshAt = now;
    if (videos.length > 0) {
      persistedState.topicPool = mergeIntoPool(persistedState.topicPool, videos);
      return true;
    }
  } catch (err) {
    if (/\b(403|429)\b/.test(String(err?.message || ''))) {
      noteRateLimit();
    }
  }
  return false;
}

async function generateYouTubeRecommendations(rawBody = {}, options = {}) {
  const input = sanitizeInput(rawBody);
  const getYoutubeFn = options.getYoutubeFn || getYT;
  const seed = input.refreshNonce || String(Date.now());
  const watchedIds = new Set([...input.watchedVideoIds, ...input.excludeIds]);
  const watchedKeys = new Set(input.watchedVideoKeys);
  const lastIds = new Set(input.lastRecommendedIds);

  const preferredLanguages = [...input.preferredLanguages];
  if (preferredLanguages.length === 0) {
    const counts = new Map();
    for (const text of [...input.seedVideos.map((v) => v.title), ...input.searchTopics]) {
      const lang = detectTextLanguage(text);
      if (lang) counts.set(lang, (counts.get(lang) || 0) + 1);
    }
    preferredLanguages.push(
      ...Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([l]) => l)
    );
  }

  const isEligible = (v) => {
    if (!v || !isValidYouTubeId(v.id) || !v.title) return false;
    if (watchedIds.has(v.id)) return false;
    const key = getVideoDedupKey(v);
    if (key && watchedKeys.has(key)) return false;
    const dur = Number(v.duration) || getCachedDuration(v.id) || 0;
    if (dur > 0 && dur < MIN_VIDEO_DURATION_SEC) return false;
    if (/#shorts?\b/i.test(String(v.title))) return false;
    return true;
  };

  // Gently refresh liked channels via official Atom RSS first (zero youtubei quota cost!)
  let stateChanged = false;
  if (input.likedChannels.length > 0) {
    stateChanged = (await maybeRefreshChannels(input.likedChannels, getYoutubeFn)) || stateChanged;
  }

  const likedChannelIds = new Set(input.likedChannels.map((c) => c.id).filter(Boolean));
  const likedChannelNames = new Set(input.likedChannels.map((c) => normalizeTextKey(c.name)).filter(Boolean));
  const likedChannelVideos = persistedState.channelPool.filter(
    (v) =>
      v &&
      ((v.channelId && likedChannelIds.has(v.channelId)) ||
        likedChannelNames.has(normalizeTextKey(v.channelTitle || v.artist)))
  );

  // Build topic queries using watched videos, search history, AND liked channels + their latest RSS titles
  const topicQueries = buildTopicQueriesLocal(
    { ...input, preferredLanguages },
    likedChannelVideos
  );

  // Combine watched seeds + newest liked-channel videos so related watch_next_feed covers liked channels too
  const combinedRelatedSeeds = [];
  const seenSeedIds = new Set();
  for (const s of [...likedChannelVideos.slice(0, 4), ...input.seedVideos]) {
    if (!s?.id || seenSeedIds.has(s.id)) continue;
    seenSeedIds.add(s.id);
    combinedRelatedSeeds.push({
      id: s.id,
      title: s.title || '',
      artist: s.channelTitle || s.artist || '',
      channelId: s.channelId || '',
    });
  }

  const unseenRelatedCount = persistedState.relatedPool.filter(isEligible).length;
  const unseenTopicCount = persistedState.topicPool.filter(isEligible).length;

  if (!isRateLimited()) {
    const refreshedRelated = await maybeRefreshOneRelatedSeed(
      combinedRelatedSeeds,
      unseenRelatedCount,
      getYoutubeFn
    );
    if (refreshedRelated) {
      stateChanged = true;
      await sleep(PACING_DELAY_MS);
    }
    const refreshedTopic = await maybeRefreshOneTopic(topicQueries, unseenTopicCount, getYoutubeFn);
    if (refreshedTopic) {
      stateChanged = true;
    }
  }

  // Hydrate channel/related/topic candidate lists from persisted pools (always works even during 403/429 cooldown!)
  const topicTerms = getTopicTerms(topicQueries, [
    ...input.seedVideos,
    ...likedChannelVideos.slice(0, 4),
  ]);
  const likedChannelTerms = getTopicTerms(
    input.likedChannels.map((c) => c.name),
    likedChannelVideos.slice(0, 4)
  );

  const channelCandidates = persistedState.channelPool
    .filter((v) => {
      if (!isEligible(v)) return false;
      if (likedChannelIds.size === 0 && likedChannelNames.size === 0) return false;
      return (
        (v.channelId && likedChannelIds.has(v.channelId)) ||
        likedChannelNames.has(normalizeTextKey(v.channelTitle || v.artist))
      );
    })
    .map((v) => ({
      ...v,
      duration: Number(v.duration) || getCachedDuration(v.id) || 0,
      isNewUpload: parsePublishedAgeDays(v.published) <= 14,
      recReason: parsePublishedAgeDays(v.published) <= 14 ? 'New upload' : 'From your channels',
    }))
    .sort((a, b) => {
      const aAge = parsePublishedAgeDays(a.published);
      const bAge = parsePublishedAgeDays(b.published);
      const aRecent = aAge <= 14 ? 0 : 1;
      const bRecent = bAge <= 14 ? 0 : 1;
      if (aRecent !== bRecent) return aRecent - bRecent;
      if (aAge !== bAge) return aAge - bAge;
      return (lastIds.has(a.id) ? 1 : 0) - (lastIds.has(b.id) ? 1 : 0);
    });

  const relatedCandidates = seededShuffle(persistedState.relatedPool.filter(isEligible), `${seed}:rel`)
    .map((v) => {
      const relScore = scoreTopicRelevance(v, topicTerms);
      const chRelScore = scoreTopicRelevance(v, likedChannelTerms);
      return {
        ...v,
        duration: Number(v.duration) || getCachedDuration(v.id) || 0,
        _rel: relScore + (chRelScore > 0 ? 1 : 0),
        _lang: scoreLanguageMatch(v, preferredLanguages),
        recReason: chRelScore > 0 ? 'Related to your liked channels' : 'Related to your watch history',
      };
    })
    .sort((a, b) => {
      const aLast = lastIds.has(a.id) ? 1 : 0;
      const bLast = lastIds.has(b.id) ? 1 : 0;
      if (aLast !== bLast) return aLast - bLast;
      if (a._rel !== b._rel) return b._rel - a._rel;
      return b._lang - a._lang;
    });

  const topicScored = persistedState.topicPool
    .filter(isEligible)
    .map((v) => ({
      ...v,
      duration: Number(v.duration) || getCachedDuration(v.id) || 0,
      _rel: scoreTopicRelevance(v, topicTerms),
      _lang: scoreLanguageMatch(v, preferredLanguages),
      recReason: 'Based on your topics',
    }));
  const topicRelevant = topicScored.filter((v) => v._rel > 0);
  const topicCandidates = seededShuffle(topicRelevant.length >= 4 ? topicRelevant : topicScored, `${seed}:topic`).sort(
    (a, b) => {
      const aLast = lastIds.has(a.id) ? 1 : 0;
      const bLast = lastIds.has(b.id) ? 1 : 0;
      if (aLast !== bLast) return aLast - bLast;
      if (a._rel !== b._rel) return b._rel - a._rel;
      return b._lang - a._lang;
    }
  );

  // Deduplicate & balance: up to 4 from liked channels first, then alternating related & topic
  const seenIds = new Set();
  const seenKeys = new Set();
  const addUnique = (target, list, limit, maxPerChannel = 2) => {
    const chCounts = new Map();
    for (const v of list) {
      if (target.length >= limit) break;
      if (seenIds.has(v.id)) continue;
      const key = getVideoDedupKey(v);
      if (key && seenKeys.has(key)) continue;
      const chKey = normalizeTextKey(v.channelId || v.channelTitle || v.artist);
      if (chKey && (chCounts.get(chKey) || 0) >= maxPerChannel) continue;
      seenIds.add(v.id);
      if (key) seenKeys.add(key);
      if (chKey) chCounts.set(chKey, (chCounts.get(chKey) || 0) + 1);
      target.push(v);
    }
  };

  const poolA = [];
  addUnique(poolA, channelCandidates, MAX_CHANNEL_POOL + 2, 2);
  const poolB = [];
  addUnique(poolB, relatedCandidates, 8, 2);
  const poolC = [];
  addUnique(poolC, topicCandidates, 8, 2);

  const combined = [...poolA.slice(0, MAX_CHANNEL_POOL)];
  const maxBC = Math.max(poolB.length, poolC.length);
  for (let i = 0; i < maxBC; i++) {
    if (i < poolB.length) combined.push(poolB[i]);
    if (i < poolC.length) combined.push(poolC[i]);
  }
  combined.push(...poolA.slice(MAX_CHANNEL_POOL));

  // Gently resolve at most 3 missing durations per cycle (never bursting!)
  let lookups = 0;
  const verified = [];
  for (const v of combined) {
    if (verified.length >= TARGET_TOTAL) break;
    let dur = Number(v.duration) || 0;
    if (!(dur > 0) && lookups < 3 && canRecCall('duration')) {
      lookups += 1;
      try {
        const youtube = await getYoutubeFn();
        dur = await resolveMissingDurationBudgeted(v.id, youtube);
        stateChanged = true;
      } catch {
        // leave as 0
      }
      if (dur > 0 && dur < MIN_VIDEO_DURATION_SEC) continue;
    }
    const { _rel, _lang, ...clean } = v;
    verified.push({ ...clean, duration: dur });
  }

  if (stateChanged) {
    saveState();
  }

  return {
    videos: verified.slice(0, TARGET_TOTAL),
    detectedLanguages: preferredLanguages,
    topicsUsed: topicQueries,
    rateLimitStatus: getRateLimiterSnapshot(),
    generatedAt: new Date().toISOString(),
  };
}

function _resetStateForTests() {
  persistedState = {
    channelFetchedAt: {},
    relatedFetchedAt: {},
    topicFetchedAt: {},
    lastRelatedRefreshAt: 0,
    lastTopicRefreshAt: 0,
    channelPool: [],
    relatedPool: [],
    topicPool: [],
    durationCache: {},
  };
}

module.exports = {
  generateYouTubeRecommendations,
  parseChannelRssXml,
  detectTextLanguage,
  parsePublishedAgeDays,
  _resetStateForTests,
};
