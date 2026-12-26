const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('../database');
const { decodeHtml, cleanTrackTitle } = require('../utils/html');
const { stripProtoPollutionKeys } = require('../utils/security');
const { getYT } = require('./ytStreamResolver');
const {
  getYTMusic,
  normalizeImage,
  transformSong: transformYtmSong,
  getAlbumDetails: getYtmAlbumDetails,
  getArtistDetails: getYtmArtistDetails,
  getPlaylistDetails: getYtmPlaylistDetails,
} = require('./ytmusicClient');
const {
  resolveTopGenres,
  getGenreSearchQueries,
} = require('./genreService');
const {
  saavnApi,
  normalizeLanguages,
  toArray,
  transformSong: transformSaavnSong,
  getHomePayload: getJioSaavnHomePayload,
} = require('./jiosaavnClient');

const HOME_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
const DAILY_MIX_CACHE_MAX = 40;
const DAILY_MIX_TTL_MS = 24 * 60 * 60 * 1000;
const CHART_CACHE_MAX = 80;
const CHART_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const ROTATION_HISTORY_MAX = 40;
const ROTATION_COOLDOWN_COUNT = 2;
const DISCOVER_STATE_FILE = path.join(DATA_DIR, 'discover_state.json');
const VALID_TIME_OF_DAY = new Set(['morning', 'afternoon', 'evening', 'night']);
const TIME_OF_DAY_LABELS = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

const YT_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

const MAX_USER_STATES = 25;
const dailyMixCache = new Map();
const rotationHistoryCache = new Map();
const chartCache = new Map();
const userScheduleStates = new Map();

function createEmptyScheduleState() {
  return {
    dailyDateKey: '',
    dailyMixChart: null,
    nonDailyGeneratedAt: 0,
    nonDailyCharts: [],
    topGenres: [],
    selectedArtist: '',
    selectedGenre: '',
    recentArtists: [],
    recentGenres: [],
    languages: [],
    timeOfDay: 'evening',
    updatedAt: 0,
  };
}

function normalizeUserState(raw) {
  const base = createEmptyScheduleState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    nonDailyCharts: Array.isArray(raw.nonDailyCharts) ? raw.nonDailyCharts : [],
    topGenres: Array.isArray(raw.topGenres) ? raw.topGenres : [],
    recentArtists: Array.isArray(raw.recentArtists) ? raw.recentArtists.slice(-ROTATION_COOLDOWN_COUNT) : [],
    recentGenres: Array.isArray(raw.recentGenres) ? raw.recentGenres.slice(-ROTATION_COOLDOWN_COUNT) : [],
    languages: Array.isArray(raw.languages) ? raw.languages : [],
  };
}

function resolveUserKey(userId, profile) {
  const cleanUid = typeof userId === 'string' ? userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
  if (cleanUid && cleanUid !== 'guest') {
    return `u_${cleanUid}`;
  }
  // When anonymous/guest, isolate by hashed taste signature so distinct listeners never share cached mixes
  const sig = computeHash({
    a: (profile.topArtists || []).map((a) => a.name.toLowerCase()),
    s: (profile.starterArtists || []).map((a) => a.name.toLowerCase()),
    l: profile.topLanguages || [],
  });
  return `g_${sig}`;
}

function loadPersistedDiscoverState() {
  try {
    if (!fs.existsSync(DISCOVER_STATE_FILE)) return;
    const raw = fs.readFileSync(DISCOVER_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;

    const now = Date.now();
    if (Array.isArray(parsed.userStates)) {
      for (const [key, state] of parsed.userStates) {
        if (typeof key === 'string' && state && typeof state === 'object') {
          userScheduleStates.set(key, normalizeUserState(state));
        }
      }
    }

    if (Array.isArray(parsed.dailyMixEntries)) {
      for (const [key, entry] of parsed.dailyMixEntries) {
        if (entry && entry.data && now - (entry.ts || 0) <= DAILY_MIX_TTL_MS) {
          dailyMixCache.set(key, entry);
        }
      }
    }

    if (Array.isArray(parsed.chartEntries)) {
      for (const [key, entry] of parsed.chartEntries) {
        if (entry && entry.data && now - (entry.ts || 0) <= CHART_CACHE_TTL_MS) {
          chartCache.set(key, entry);
        }
      }
    }

    if (Array.isArray(parsed.rotationEntries)) {
      for (const [key, entry] of parsed.rotationEntries) {
        if (entry && entry.data && now - (entry.ts || 0) <= DAILY_MIX_TTL_MS) {
          rotationHistoryCache.set(key, entry);
        }
      }
    }
  } catch (err) {
    console.warn('[Discover] Failed to load persisted state:', err.message);
  }
}

function persistDiscoverState() {
  try {
    const now = Date.now();
    const pruneEntries = (map, ttlMs, maxItems) => {
      const entries = [];
      for (const [k, v] of map.entries()) {
        if (v && now - (v.ts || 0) <= ttlMs) {
          entries.push([k, v]);
        }
      }
      return entries.slice(-maxItems);
    };

    const userEntries = Array.from(userScheduleStates.entries())
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .slice(0, MAX_USER_STATES);

    const payload = {
      userStates: userEntries,
      dailyMixEntries: pruneEntries(dailyMixCache, DAILY_MIX_TTL_MS, 25),
      chartEntries: pruneEntries(chartCache, CHART_CACHE_TTL_MS, 80),
      rotationEntries: pruneEntries(rotationHistoryCache, DAILY_MIX_TTL_MS, 25),
    };
    fs.writeFileSync(DISCOVER_STATE_FILE, JSON.stringify(payload), 'utf8');
  } catch (err) {
    console.warn('[Discover] Failed to persist state:', err.message);
  }
}

loadPersistedDiscoverState();

function getCacheEntry(cache, key, ttlMs) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttlMs) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.data;
}

function setCacheEntry(cache, key, data, maxEntries) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { ts: Date.now(), data });
}

function getReadyEmbeddingService() {
  if (process.platform === 'android') return null;
  try {
    const resolved = require.resolve('./embeddingService');
    const cached = require.cache[resolved];
    const svc = cached?.exports;
    if (svc && svc.pipeline) return svc;
  } catch {
    // Optional; never block or download models during discovery
  }
  return null;
}

function sanitizeArtistEntry(raw) {
  if (typeof raw === 'string') {
    const name = raw.trim().slice(0, 128);
    return name ? { id: '', name, playCount: 0, source: '' } : null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = stripProtoPollutionKeys(raw);
  const name = typeof obj.name === 'string'
    ? obj.name.trim().slice(0, 128)
    : typeof obj.title === 'string'
      ? obj.title.trim().slice(0, 128)
      : '';
  if (!name) return null;
  const id = typeof obj.id === 'string'
    ? obj.id.trim().slice(0, 128)
    : typeof obj.id === 'number'
      ? String(obj.id)
      : '';
  const source = typeof obj.source === 'string' ? obj.source.trim().slice(0, 32) : '';
  const language = typeof obj.language === 'string' ? obj.language.trim().toLowerCase().slice(0, 32) : '';
  const playCount = Math.max(0, parseInt(obj.playCount, 10) || 0);
  return { id, name, playCount, source, language };
}

function sanitizeSeedTrack(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = stripProtoPollutionKeys(raw);
  const id = typeof obj.id === 'string'
    ? obj.id.trim().slice(0, 128)
    : typeof obj.videoId === 'string'
      ? obj.videoId.trim().slice(0, 128)
      : '';
  const title = typeof obj.title === 'string'
    ? obj.title.trim().slice(0, 200)
    : typeof obj.name === 'string'
      ? obj.name.trim().slice(0, 200)
      : '';
  if (!id && !title) return null;
  const artist = typeof obj.artist === 'string' ? obj.artist.trim().slice(0, 200) : '';
  const album = typeof obj.album === 'string' ? obj.album.trim().slice(0, 200) : '';
  const albumArt = typeof obj.albumArt === 'string' ? obj.albumArt.trim().slice(0, 512) : '';
  const source = typeof obj.source === 'string' ? obj.source.trim().slice(0, 32) : '';
  return { id, title, artist, album, albumArt, source };
}

function sanitizeStringList(rawList, maxItems = 500) {
  const out = [];
  if (!Array.isArray(rawList)) return out;
  for (const item of rawList.slice(0, maxItems)) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim().slice(0, 180));
    } else if (typeof item === 'number' && Number.isFinite(item)) {
      out.push(String(item));
    }
  }
  return out;
}

function sanitizeProfile(rawProfile) {
  const clean = stripProtoPollutionKeys(rawProfile);
  const topArtists = (Array.isArray(clean.topArtists) ? clean.topArtists : [])
    .slice(0, 8)
    .map(sanitizeArtistEntry)
    .filter(Boolean);

  const midArtists = (Array.isArray(clean.midArtists) ? clean.midArtists : [])
    .slice(0, 8)
    .map(sanitizeArtistEntry)
    .filter(Boolean);

  const releaseArtists = (Array.isArray(clean.releaseArtists) ? clean.releaseArtists : [])
    .slice(0, 8)
    .map(sanitizeArtistEntry)
    .filter(Boolean);

  const starterArtists = (Array.isArray(clean.starterArtists) ? clean.starterArtists : [])
    .slice(0, 6)
    .map(sanitizeArtistEntry)
    .filter(Boolean);

  const explicitLanguages = normalizeLanguages(clean.topLanguages);
  const derivedArtistLanguages = normalizeLanguages([
    ...topArtists.map((a) => a.language),
    ...starterArtists.map((a) => a.language),
  ]);
  const topLanguages = explicitLanguages.length > 0 ? explicitLanguages : derivedArtistLanguages;

  const seedTracks = (Array.isArray(clean.seedTracks) ? clean.seedTracks : [])
    .slice(0, 8)
    .map(sanitizeSeedTrack)
    .filter(Boolean);

  const excludeIds = sanitizeStringList(clean.excludeIds, 500);
  const heardIds = sanitizeStringList(clean.heardIds, 500);
  const heardKeys = sanitizeStringList(clean.heardKeys, 500).map((k) => k.toLowerCase());

  const rawTod = typeof clean.timeOfDay === 'string' ? clean.timeOfDay.trim().toLowerCase() : '';
  const timeOfDay = VALID_TIME_OF_DAY.has(rawTod) ? rawTod : getCurrentTimeOfDay();
  const rotationSlot = Number.isFinite(Number(clean.rotationSlot))
    ? Math.floor(Number(clean.rotationSlot))
    : Math.floor(Date.now() / HOME_CACHE_TTL_MS);

  const rawDateKey = typeof clean.dailyDateKey === 'string' ? clean.dailyDateKey.trim() : '';
  const dailyDateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDateKey) ? rawDateKey : getCurrentLocalDateKey();

  const totalPlays = Math.max(0, parseInt(clean.totalPlays, 10) || 0);
  const timeOfDayPlays = Math.max(0, parseInt(clean.timeOfDayPlays, 10) || 0);

  return {
    totalPlays,
    timeOfDayPlays,
    topArtists,
    midArtists,
    releaseArtists,
    topLanguages,
    seedTracks,
    starterArtists,
    excludeIds,
    heardIds,
    heardKeys,
    timeOfDay,
    rotationSlot,
    dailyDateKey,
  };
}

function getCurrentLocalDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentTimeOfDay() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

function computeHash(payload) {
  return crypto.createHash('sha1').update(JSON.stringify(payload)).digest('hex').slice(0, 10);
}

function normalizeTextKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF\u0900-\u097F]+/g, ' ')
    .trim();
}

function getTrackDedupKey(track) {
  const cleanTitle = cleanTrackTitle(track.title || '', {
    stripFeaturing: true,
    stripPipe: true,
    stripOfficialDash: true,
  });
  const primaryArtist = String(track.artist || '').split(/[,&]/)[0] || '';
  return `${normalizeTextKey(cleanTitle)}::${normalizeTextKey(primaryArtist)}`;
}

function getPrimaryArtistKey(track) {
  const primary = String(track.artist || 'Unknown').split(/[,&]/)[0] || 'Unknown';
  return normalizeTextKey(primary) || 'unknown';
}

function collectUniqueTracks(tracks, excludeSet, options = {}) {
  const { maxTracks = 25, maxPerArtist = 3, existingIds, existingKeys } = options;
  const seenIds = new Set(existingIds || []);
  const seenKeys = new Set(existingKeys || []);
  const resultById = new Map();
  const resultByKey = new Map();
  const artistCounts = new Map();
  const result = [];

  for (const track of tracks) {
    if (!track || !track.id || !track.title) continue;
    const dedupKey = getTrackDedupKey(track);
    const dur = Number(track.duration) > 0 ? Math.round(Number(track.duration)) : 0;

    // If we already kept this track with missing duration, backfill duration from the duplicate candidate
    const existing = resultById.get(track.id) || (dedupKey !== '::' ? resultByKey.get(dedupKey) : null);
    if (existing) {
      if (!(Number(existing.duration) > 0) && dur > 0) {
        existing.duration = dur;
      }
      continue;
    }

    if (excludeSet.has(track.id) || seenIds.has(track.id)) continue;
    if (dedupKey !== '::' && seenKeys.has(dedupKey)) continue;
    if (result.length >= maxTracks) continue;

    const artistKey = getPrimaryArtistKey(track);
    const currentArtistCount = artistCounts.get(artistKey) || 0;
    if (currentArtistCount >= maxPerArtist) continue;

    const entry = dur !== track.duration ? { ...track, duration: dur } : track;
    seenIds.add(entry.id);
    if (dedupKey !== '::') seenKeys.add(dedupKey);
    artistCounts.set(artistKey, currentArtistCount + 1);
    resultById.set(entry.id, entry);
    if (dedupKey !== '::') resultByKey.set(dedupKey, entry);
    result.push(entry);
  }

  return result;
}

function extractFlexArtist(item) {
  const runs = item?.flex_columns?.[1]?.title?.runs;
  if (!Array.isArray(runs) || runs.length === 0) return '';

  const parts = [];
  for (const run of runs) {
    const txt = run?.text || '';
    if (!txt) continue;
    if (txt.includes('•')) break;
    parts.push(txt);
  }
  const joined = decodeHtml(parts.join('').trim());
  if (joined && !/\bviews?\b/i.test(joined) && !/^\d+:\d+$/.test(joined)) {
    return joined;
  }
  return decodeHtml(runs[0]?.text || '');
}

function parseInnertubeMusicItem(item) {
  if (!item || typeof item !== 'object') return null;

  const id = item.id || item.videoId || item.endpoint?.payload?.videoId || '';
  if (!id || typeof id !== 'string') return null;

  if (
    item.item_type === 'album' ||
    item.item_type === 'playlist' ||
    item.item_type === 'artist' ||
    id.startsWith('PL') ||
    id.startsWith('VL') ||
    id.startsWith('MPRE') ||
    id.startsWith('UC')
  ) {
    return null;
  }

  const rawTitle =
    typeof item.title === 'string'
      ? item.title
      : item.title?.text || item.flex_columns?.[0]?.title?.text || item.name || '';
  const title = decodeHtml(rawTitle);
  if (!title) return null;

  let artist = '';
  if (Array.isArray(item.artists) && item.artists.length > 0) {
    artist = item.artists.map((a) => decodeHtml(a?.name || '')).filter(Boolean).join(', ');
  }
  if (!artist && item.author) {
    artist = decodeHtml(typeof item.author === 'string' ? item.author : item.author?.name || '');
  }
  if (!artist) {
    artist = extractFlexArtist(item);
  }

  const thumbSource = item.thumbnail?.contents || item.thumbnails || item.thumbnail;
  const albumArt = normalizeImage(thumbSource) || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  const album = decodeHtml(item.album?.name || (typeof item.album === 'string' ? item.album : '') || '');
  const albumId = item.album?.id || item.album?.albumId || '';
  const artistId =
    item.artists?.[0]?.channel_id ||
    item.artists?.[0]?.artistId ||
    item.author?.channel_id ||
    '';
  const duration =
    item.duration?.seconds ||
    item.duration?.totalSeconds ||
    (typeof item.duration === 'number' ? item.duration : 0);

  return {
    id,
    source: 'ytmusic',
    title,
    artist: artist || 'Unknown',
    album,
    albumArt,
    duration,
    type: 'music',
    albumId,
    artistId,
  };
}

function parseExploreSections(explore) {
  const trendingSongs = [];
  const newReleaseSongs = [];
  const sections = Array.isArray(explore?.sections) ? explore.sections : [];

  for (const section of sections) {
    const headerTitle = section?.header?.title?.text || section?.title?.text || '';
    const contents = Array.isArray(section?.contents) ? section.contents : [];
    if (/trending/i.test(headerTitle)) {
      for (const item of contents) {
        const parsed = parseInnertubeMusicItem(item);
        if (parsed) trendingSongs.push(parsed);
      }
    } else if (/new music|new releases/i.test(headerTitle)) {
      for (const item of contents) {
        const parsed = parseInnertubeMusicItem(item);
        if (parsed) newReleaseSongs.push(parsed);
      }
    }
  }

  return { trendingSongs, newReleaseSongs };
}

function parseRelatedTracks(related) {
  const tracks = [];
  const shelves = Array.isArray(related?.contents) ? related.contents : [];

  for (const shelf of shelves) {
    if (!Array.isArray(shelf?.contents) || shelf.contents.length === 0) continue;
    const headerTitle = shelf?.header?.title?.text || '';
    if (
      /recommended playlists|similar artists/i.test(headerTitle) &&
      !/you might also like|songs/i.test(headerTitle)
    ) {
      continue;
    }
    if (
      !headerTitle ||
      /you might also like|songs|similar|related|other performances/i.test(headerTitle) ||
      shelf.type === 'MusicCarouselShelf'
    ) {
      for (const item of shelf.contents) {
        const parsed = parseInnertubeMusicItem(item);
        if (parsed) tracks.push(parsed);
      }
    }
  }

  return tracks;
}

async function resolveYtmVideoId(seed, ytm) {
  if (seed?.id && YT_VIDEO_ID_RE.test(seed.id)) {
    return seed.id;
  }
  const query = `${cleanTrackTitle(seed?.title || '')} ${seed?.artist || ''}`.trim();
  if (!query) return null;
  try {
    const results = await ytm.searchSongs(query);
    const match = (results || []).map(transformYtmSong).find((s) => s && YT_VIDEO_ID_RE.test(s.id));
    return match ? match.id : null;
  } catch {
    return null;
  }
}

async function fetchArtistSongsAndRelated(artist, ytm) {
  let ownSongs = [];
  let resolvedArtistName = artist.name;

  try {
    if (artist.id && artist.id.startsWith('UC')) {
      const details = await getYtmArtistDetails(artist.id).catch(() => null);
      if (details?.name) resolvedArtistName = details.name;
      ownSongs = details?.topSongs || [];
    } else if (artist.id && /^\d+$/.test(artist.id)) {
      const data = await saavnApi(
        'artist.getArtistPageDetails',
        `&artistId=${encodeURIComponent(artist.id)}&n_song=30&n_album=10`
      ).catch(() => null);
      if (data?.name) resolvedArtistName = decodeHtml(data.name);
      ownSongs = toArray(data?.topSongs || data?.songs).map(transformSaavnSong);
    }

    if (ownSongs.length === 0 && artist.name) {
      const foundArtists = await ytm.searchArtists(artist.name).catch(() => []);
      const bestMatch = (foundArtists || []).find(
        (a) => a?.artistId && a.artistId.startsWith('UC')
      );
      if (bestMatch) {
        const details = await getYtmArtistDetails(bestMatch.artistId).catch(() => null);
        if (details?.topSongs?.length) {
          resolvedArtistName = details.name || resolvedArtistName;
          ownSongs = details.topSongs;
        }
      }
      if (ownSongs.length === 0) {
        const searched = await ytm.searchSongs(artist.name).catch(() => []);
        ownSongs = (searched || []).map(transformYtmSong).filter(Boolean);
      }
    }
  } catch (err) {
    console.warn(`[Discover] Failed fetching artist "${artist.name}":`, err.message);
  }

  let relatedSongs = [];
  if (ownSongs.length > 0) {
    const leadTrack = ownSongs[0];
    const leadVideoId = await resolveYtmVideoId(leadTrack, ytm);
    if (leadVideoId) {
      const upNextRaw = await ytm.getUpNexts(leadVideoId).catch(() => []);
      relatedSongs = (upNextRaw || []).map(transformYtmSong).filter(Boolean);
    }
  }

  return {
    artistName: resolvedArtistName,
    ownSongs,
    relatedSongs,
  };
}

function buildChartPayload({
  id,
  title,
  subtitle,
  description,
  songs,
  chartType = 'dynamic',
  source = 'discover',
}) {
  const validSongs = (songs || []).filter((s) => s && s.id && s.title);
  const images = [];
  const seenImages = new Set();
  for (const s of validSongs) {
    if (s.albumArt && !seenImages.has(s.albumArt)) {
      seenImages.add(s.albumArt);
      images.push(s.albumArt);
      if (images.length >= 4) break;
    }
  }
  const coverArt = images[0] || '';
  return {
    id,
    name: title,
    title,
    subtitle,
    description,
    coverArt,
    image: coverArt,
    images,
    songCount: validSongs.length,
    songs: validSongs,
    chartType,
    source,
  };
}

function toChartSummary(chart) {
  return {
    id: chart.id,
    name: chart.name,
    title: chart.title,
    subtitle: chart.subtitle,
    description: chart.description,
    coverArt: chart.coverArt,
    image: chart.image,
    images: chart.images,
    songCount: chart.songCount,
    chartType: chart.chartType,
    source: chart.source,
  };
}

function cacheDynamicCharts(charts) {
  for (const chart of charts) {
    if (chart && chart.id && chart.songs?.length > 0) {
      setCacheEntry(chartCache, chart.id, chart, CHART_CACHE_MAX);
    }
  }
}

function formatTrendingCharts(jioCharts) {
  return (jioCharts || [])
    .filter((c) => c && c.id && Number(c.songCount) > 0)
    .map((c) => {
      const img = c.coverArt || c.image || '';
      return {
        id: c.id,
        name: c.name || c.title || '',
        title: c.title || c.name || '',
        subtitle: c.subtitle || '',
        description: c.description || c.subtitle || '',
        coverArt: img,
        image: img,
        images: Array.isArray(c.images) && c.images.length > 0 ? c.images : (img ? [img] : []),
        songCount: Number(c.songCount),
        chartType: 'editorial',
        source: 'jiosaavn',
      };
    });
}

async function maybeRerankByEmbeddings(tracks, tasteQuery) {
  const emb = getReadyEmbeddingService();
  if (!emb || !tasteQuery || tracks.length < 2) return tracks;
  try {
    const queryVec = await emb.embed(tasteQuery);
    const scored = await Promise.all(
      tracks.map(async (t) => {
        const vec = await emb.embed(`${t.title} ${t.artist} ${t.album || ''}`);
        return { track: t, score: emb.cosineSimilarity(queryVec, vec) };
      })
    );
    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.track);
  } catch {
    return tracks;
  }
}

async function buildDailyMixChart(profile, excludeSet, tasteHash, yt, ytm) {
  let seeds = profile.seedTracks.slice(0, 4);

  if (seeds.length === 0) {
    const fallbackArtists = [...profile.topArtists, ...profile.starterArtists].slice(0, 2);
    const searched = await Promise.allSettled(
      fallbackArtists.map((a) => ytm.searchSongs(a.name))
    );
    const synth = [];
    for (const res of searched) {
      if (res.status === 'fulfilled' && Array.isArray(res.value) && res.value[0]) {
        const t = transformYtmSong(res.value[0]);
        if (t) synth.push(t);
      }
    }
    seeds = synth;
  }

  if (seeds.length === 0) return null;

  const resolvedIds = (
    await Promise.allSettled(seeds.map((s) => resolveYtmVideoId(s, ytm)))
  )
    .map((r) => (r.status === 'fulfilled' ? r.value : null))
    .filter(Boolean);

  if (resolvedIds.length === 0) return null;

  const candidateSets = await Promise.allSettled(
    resolvedIds.map(async (videoId) => {
      const [upNextRes, relatedRes] = await Promise.allSettled([
        ytm.getUpNexts(videoId),
        yt.music.getRelated(videoId),
      ]);
      const upNextSongs =
        upNextRes.status === 'fulfilled'
          ? (upNextRes.value || []).map(transformYtmSong).filter(Boolean)
          : [];
      const relatedSongs =
        relatedRes.status === 'fulfilled' ? parseRelatedTracks(relatedRes.value) : [];
      return [...upNextSongs, ...relatedSongs];
    })
  );

  const allCandidates = [];
  for (const res of candidateSets) {
    if (res.status === 'fulfilled') {
      allCandidates.push(...res.value);
    }
  }

  const knownArtistKeys = new Set(
    [
      ...profile.topArtists.map((a) => a.name),
      ...profile.starterArtists.map((a) => a.name),
      ...seeds.map((s) => String(s.artist || '').split(/[,&]/)[0]),
    ]
      .map(normalizeTextKey)
      .filter(Boolean)
  );

  const unfamiliarPool = [];
  const familiarPool = [];
  for (const track of allCandidates) {
    if (knownArtistKeys.has(getPrimaryArtistKey(track))) {
      familiarPool.push(track);
    } else {
      unfamiliarPool.push(track);
    }
  }

  const tasteQuery = [...knownArtistKeys].slice(0, 5).join(' ');
  const [rankedUnfamiliar, rankedFamiliar] = await Promise.all([
    maybeRerankByEmbeddings(unfamiliarPool, tasteQuery),
    maybeRerankByEmbeddings(familiarPool, tasteQuery),
  ]);

  // Balance ~60% unfamiliar (15) + ~40% familiar (10), backfilling up to 25
  const pickedUnfamiliar = collectUniqueTracks(rankedUnfamiliar, excludeSet, {
    maxTracks: 15,
    maxPerArtist: 3,
  });
  const usedIds = new Set(pickedUnfamiliar.map((t) => t.id));
  const usedKeys = new Set(pickedUnfamiliar.map(getTrackDedupKey));

  const pickedFamiliar = collectUniqueTracks(rankedFamiliar, excludeSet, {
    maxTracks: 25 - pickedUnfamiliar.length,
    maxPerArtist: 3,
    existingIds: usedIds,
    existingKeys: usedKeys,
  });
  for (const t of pickedFamiliar) {
    usedIds.add(t.id);
    usedKeys.add(getTrackDedupKey(t));
  }

  const combined = [...pickedUnfamiliar, ...pickedFamiliar];
  if (combined.length < 25) {
    const backfill = collectUniqueTracks(allCandidates, excludeSet, {
      maxTracks: 25 - combined.length,
      maxPerArtist: 3,
      existingIds: usedIds,
      existingKeys: usedKeys,
    });
    combined.push(...backfill);
  }

  if (combined.length === 0) return null;

  const seedNames = [...new Set(seeds.map((s) => s.artist).filter(Boolean))].slice(0, 3);
  const todLabel = TIME_OF_DAY_LABELS[profile.timeOfDay] || 'Daily';
  const subtitle =
    seedNames.length > 0
      ? `${todLabel} mix • ${seedNames.join(', ')}`
      : `Your ${todLabel.toLowerCase()} rotation`;

  return buildChartPayload({
    id: `disc_daily_${tasteHash}`,
    title: 'Daily Mix',
    subtitle,
    description: `A balanced mix of fresh discoveries and familiar favorites shaped for your ${todLabel.toLowerCase()} listening.`,
    songs: combined,
    chartType: 'dynamic',
    source: 'discover',
  });
}

function normalizeCooldownList(list) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    const key = normalizeTextKey(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out.slice(-ROTATION_COOLDOWN_COUNT);
}

function pushCooldownList(existingList, nextValue) {
  const clean = typeof nextValue === 'string' ? nextValue.trim() : '';
  if (!clean) return normalizeCooldownList(existingList);
  const nextKey = normalizeTextKey(clean);
  const filtered = normalizeCooldownList(existingList).filter(
    (item) => normalizeTextKey(item) !== nextKey
  );
  filtered.push(clean);
  return filtered.slice(-ROTATION_COOLDOWN_COUNT);
}

function seededPick(
  items,
  seedString,
  { avoidValues = [], keyFn = (x) => String(x || '') } = {}
) {
  if (!Array.isArray(items) || items.length === 0) return null;
  if (items.length === 1) return items[0];

  const avoidKeys = avoidValues
    .map((v) => normalizeTextKey(v))
    .filter(Boolean)
    .slice(-ROTATION_COOLDOWN_COUNT);

  let activePool = items;
  if (avoidKeys.length > 0) {
    const excludeAll = new Set(avoidKeys);
    const fullFiltered = items.filter((item) => !excludeAll.has(normalizeTextKey(keyFn(item))));
    if (fullFiltered.length > 0) {
      activePool = fullFiltered;
    } else if (avoidKeys.length > 1) {
      // Fall back to excluding only the most recent pick when candidate list has <= 2 entries
      const mostRecent = avoidKeys[avoidKeys.length - 1];
      const latestFiltered = items.filter((item) => normalizeTextKey(keyFn(item)) !== mostRecent);
      if (latestFiltered.length > 0) activePool = latestFiltered;
    }
  }

  const digest = crypto.createHash('sha1').update(String(seedString)).digest();
  const num = digest.readUInt32BE(0);
  return activePool[num % activePool.length];
}

function interleaveArrays(arrays, maxTotal = 20) {
  const result = [];
  let maxLen = 0;
  for (const arr of arrays) {
    if (Array.isArray(arr) && arr.length > maxLen) maxLen = arr.length;
  }
  for (let i = 0; i < maxLen && result.length < maxTotal; i++) {
    for (const arr of arrays) {
      if (i < arr.length) {
        result.push(arr[i]);
        if (result.length >= maxTotal) break;
      }
    }
  }
  return result;
}

async function resolveYtmArtistCatalog(artist, ytm) {
  let artistId = '';
  let resolvedName = artist?.name || '';
  if (!resolvedName && !artist?.id) return null;

  try {
    if (artist.id && artist.id.startsWith('UC')) {
      artistId = artist.id;
    } else if (resolvedName) {
      const found = await ytm.searchArtists(resolvedName).catch(() => []);
      const nameKey = normalizeTextKey(resolvedName);
      const exact = (found || []).find(
        (a) => a?.artistId?.startsWith('UC') && normalizeTextKey(a.name) === nameKey
      );
      const fallback = (found || []).find((a) => a?.artistId?.startsWith('UC'));
      const match = exact || fallback;
      if (match) {
        artistId = match.artistId;
        resolvedName = match.name || resolvedName;
      }
    }
    if (!artistId) return null;
    const details = await getYtmArtistDetails(artistId).catch(() => null);
    if (!details) return null;
    return {
      artistId,
      name: details.name || resolvedName,
      topSongs: Array.isArray(details.topSongs) ? details.topSongs : [],
      topAlbums: Array.isArray(details.topAlbums) ? details.topAlbums : [],
    };
  } catch {
    return null;
  }
}

async function buildNewReleasesChart(releaseArtists, excludeSet, tasteHash, ytm) {
  const targets = releaseArtists.slice(0, 6);
  if (targets.length === 0) return null;

  const currentYear = new Date().getFullYear();
  const settled = await Promise.allSettled(
    targets.map(async (artist) => {
      const catalog = await resolveYtmArtistCatalog(artist, ytm);
      if (!catalog || catalog.topAlbums.length === 0) return [];

      // Sort albums & singles strictly newest-first by year
      const sortedReleases = [...catalog.topAlbums]
        .filter((alb) => alb && alb.id)
        .sort((a, b) => (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0));

      const recentReleases = sortedReleases.filter(
        (alb) => (parseInt(alb.year, 10) || 0) >= currentYear - 1
      );
      const chosenReleases = (recentReleases.length > 0 ? recentReleases : sortedReleases).slice(0, 2);

      const albumResults = await Promise.allSettled(
        chosenReleases.map((alb) => getYtmAlbumDetails(alb.id))
      );

      const tracks = [];
      for (let i = 0; i < albumResults.length; i++) {
        const res = albumResults[i];
        if (res.status !== 'fulfilled' || !res.value?.songs?.length) continue;
        const releaseYear = parseInt(res.value.year || chosenReleases[i].year, 10) || 0;
        for (const s of res.value.songs.slice(0, 4)) {
          tracks.push({ ...s, year: s.year || (releaseYear ? String(releaseYear) : '') });
        }
      }
      return tracks;
    })
  );

  const perArtistBuckets = settled
    .filter((r) => r.status === 'fulfilled' && r.value.length > 0)
    .map((r) => r.value);

  if (perArtistBuckets.length === 0) return null;

  const interleaved = interleaveArrays(perArtistBuckets, 60);
  const songs = collectUniqueTracks(interleaved, excludeSet, {
    maxTracks: 20,
    maxPerArtist: 4,
  });

  if (songs.length === 0) return null;

  const artistNames = targets.slice(0, 3).map((a) => a.name).filter(Boolean);
  return buildChartPayload({
    id: `disc_releases_${tasteHash}`,
    title: 'New Releases',
    subtitle:
      artistNames.length > 0
        ? `Latest drops from ${artistNames.join(', ')} & more`
        : 'Latest singles & albums from your artists',
    description: 'The newest singles and albums from artists you follow, like, and play often.',
    songs,
    chartType: 'dynamic',
    source: 'discover',
  });
}

async function buildMoreLikeArtistChart(selectedArtist, excludeSet, tasteHash, ytm, todLabel) {
  if (!selectedArtist) return null;
  const { artistName, ownSongs, relatedSongs } = await fetchArtistSongsAndRelated(selectedArtist, ytm);
  const artistKey = normalizeTextKey(artistName);

  // Strictly prioritize tracks by the selected artist for the first up to 5 slots
  const artistPrimarySongs = ownSongs.filter((t) => getPrimaryArtistKey(t) === artistKey);
  const artistOtherSongs = ownSongs.filter((t) => getPrimaryArtistKey(t) !== artistKey);

  const leadSongs = collectUniqueTracks(
    [...artistPrimarySongs, ...artistOtherSongs],
    excludeSet,
    { maxTracks: 5, maxPerArtist: 5 }
  );

  const usedIds = new Set(leadSongs.map((t) => t.id));
  const usedKeys = new Set(leadSongs.map(getTrackDedupKey));

  // Remaining ~15 songs: collaborators & similar artists (avoid repeating selected artist as primary)
  const similarOnly = relatedSongs.filter((t) => getPrimaryArtistKey(t) !== artistKey);
  let similarSongs = collectUniqueTracks(similarOnly, excludeSet, {
    maxTracks: 20 - leadSongs.length,
    maxPerArtist: 2,
    existingIds: usedIds,
    existingKeys: usedKeys,
  });

  if (leadSongs.length + similarSongs.length < 20) {
    const extraSearch = await ytm.searchSongs(`${artistName} similar artists`).catch(() => []);
    const extraTracks = (extraSearch || [])
      .map(transformYtmSong)
      .filter((t) => t && getPrimaryArtistKey(t) !== artistKey);
    for (const t of similarSongs) {
      usedIds.add(t.id);
      usedKeys.add(getTrackDedupKey(t));
    }
    const backfill = collectUniqueTracks([...extraTracks, ...similarOnly], excludeSet, {
      maxTracks: 20 - leadSongs.length - similarSongs.length,
      maxPerArtist: 3,
      existingIds: usedIds,
      existingKeys: usedKeys,
    });
    similarSongs = [...similarSongs, ...backfill];
  }

  const songs = [...leadSongs, ...similarSongs].slice(0, 20);
  if (songs.length === 0) return null;

  return buildChartPayload({
    id: `disc_more_like_${tasteHash}`,
    title: `More Like ${artistName}`,
    subtitle: `${todLabel} spotlight • ${artistName} & similar sounds`,
    description: `Starts with up to 5 tracks from ${artistName}, followed by similar artists and collaborators.`,
    songs,
    chartType: 'dynamic',
    source: 'discover',
  });
}

async function buildNewAndFreshUnheardChart(
  profile,
  mergedArtists,
  topGenres,
  excludeSet,
  heardIdSet,
  heardKeySet,
  newReleaseIds,
  tasteHash,
  yt,
  ytm
) {
  const combinedExclude = new Set([...excludeSet, ...heardIdSet, ...newReleaseIds]);
  const topArtistKeys = new Set(mergedArtists.slice(0, 5).map((a) => normalizeTextKey(a.name)));
  const todLabel = TIME_OF_DAY_LABELS[profile.timeOfDay] || 'Your';

  const topPoolPromise = (async () => {
    const picks = mergedArtists.slice(0, 3);
    const catalogs = await Promise.allSettled(picks.map((a) => resolveYtmArtistCatalog(a, ytm)));
    const tracks = [];
    for (const res of catalogs) {
      if (res.status === 'fulfilled' && res.value?.topSongs?.length) {
        tracks.push(...res.value.topSongs);
      }
    }
    return tracks;
  })();

  const midPoolPromise = (async () => {
    const midTargets = (profile.midArtists || []).slice(0, 3);
    if (midTargets.length === 0) return [];
    const results = await Promise.allSettled(midTargets.map((a) => ytm.searchSongs(a.name)));
    const tracks = [];
    for (const res of results) {
      if (res.status === 'fulfilled') {
        tracks.push(...(res.value || []).map(transformYtmSong).filter(Boolean));
      }
    }
    return tracks;
  })();

  const adjacentPoolPromise = (async () => {
    const tracks = [];
    const altSeed = profile.seedTracks[1] || profile.seedTracks[0];
    const genreQuery = topGenres[0]
      ? getGenreSearchQueries(topGenres[0], profile.topLanguages).songQueries[0]
      : '';
    const altGenreQuery = topGenres[1]
      ? getGenreSearchQueries(topGenres[1], profile.topLanguages).songQueries[0]
      : '';

    const tasks = [];
    if (altSeed) {
      tasks.push(
        (async () => {
          const vid = await resolveYtmVideoId(altSeed, ytm);
          if (!vid) return [];
          const rel = await yt.music.getRelated(vid);
          return parseRelatedTracks(rel);
        })()
      );
    }
    if (genreQuery) {
      tasks.push(
        ytm.searchSongs(genreQuery).then((r) => (r || []).map(transformYtmSong).filter(Boolean))
      );
    }
    if (altGenreQuery) {
      tasks.push(
        ytm.searchSongs(altGenreQuery).then((r) => (r || []).map(transformYtmSong).filter(Boolean))
      );
    }

    const settled = await Promise.allSettled(tasks);
    for (const res of settled) {
      if (res.status === 'fulfilled') tracks.push(...res.value);
    }
    return tracks.filter((t) => !topArtistKeys.has(getPrimaryArtistKey(t)));
  })();

  const [topRaw, midRaw, adjRaw] = await Promise.all([
    topPoolPromise,
    midPoolPromise,
    adjacentPoolPromise,
  ]);

  const filterUnheard = (arr) =>
    (arr || []).filter((t) => {
      if (!t || !t.id || !t.title) return false;
      if (combinedExclude.has(t.id)) return false;
      const key = getTrackDedupKey(t);
      if (key !== '::' && heardKeySet.has(key)) return false;
      return true;
    });

  const poolA = collectUniqueTracks(filterUnheard(topRaw), combinedExclude, {
    maxTracks: 7,
    maxPerArtist: 3,
    existingKeys: heardKeySet,
  });
  const usedIds = new Set(poolA.map((t) => t.id));
  const usedKeys = new Set([...heardKeySet, ...poolA.map(getTrackDedupKey)]);

  const poolB = collectUniqueTracks(filterUnheard(midRaw), combinedExclude, {
    maxTracks: 6,
    maxPerArtist: 2,
    existingIds: usedIds,
    existingKeys: usedKeys,
  });
  for (const t of poolB) {
    usedIds.add(t.id);
    usedKeys.add(getTrackDedupKey(t));
  }

  const poolC = collectUniqueTracks(filterUnheard(adjRaw), combinedExclude, {
    maxTracks: 20 - poolA.length - poolB.length,
    maxPerArtist: 2,
    existingIds: usedIds,
    existingKeys: usedKeys,
  });
  for (const t of poolC) {
    usedIds.add(t.id);
    usedKeys.add(getTrackDedupKey(t));
  }

  let songs = interleaveArrays([poolC, poolA, poolB], 20);
  if (songs.length < 20) {
    const backfill = collectUniqueTracks(
      filterUnheard([...adjRaw, ...midRaw, ...topRaw]),
      combinedExclude,
      {
        maxTracks: 20 - songs.length,
        maxPerArtist: 3,
        existingIds: usedIds,
        existingKeys: usedKeys,
      }
    );
    songs = [...songs, ...backfill];
  }

  if (songs.length === 0) return null;

  return buildChartPayload({
    id: `disc_fresh_${tasteHash}`,
    title: 'New & Fresh For You',
    subtitle: `${todLabel} unheard mix • Familiar vibes & new voices`,
    description: '20 songs you have not listened to yet, blended from top artists, occasional favorites, and adjacent discoveries.',
    songs: songs.slice(0, 20),
    chartType: 'dynamic',
    source: 'discover',
  });
}

async function buildMoreOfGenreChart(selectedGenre, topLanguages, excludeSet, tasteHash, ytm, todLabel) {
  if (!selectedGenre) return null;
  const { playlistQuery, songQueries } = getGenreSearchQueries(selectedGenre, topLanguages);

  const [plTracksRes, ...songSearchResults] = await Promise.allSettled([
    (async () => {
      const playlists = await ytm.searchPlaylists(playlistQuery).catch(() => []);
      const firstId = playlists?.[0]?.playlistId;
      if (!firstId) return [];
      const details = await getYtmPlaylistDetails(firstId).catch(() => null);
      return details?.songs || [];
    })(),
    ...songQueries.map((q) =>
      ytm.searchSongs(q).then((res) => (res || []).map(transformYtmSong).filter(Boolean))
    ),
  ]);

  const pool = [];
  if (plTracksRes.status === 'fulfilled') pool.push(...plTracksRes.value);
  for (const res of songSearchResults) {
    if (res.status === 'fulfilled') pool.push(...res.value);
  }

  let songs = collectUniqueTracks(pool, excludeSet, {
    maxTracks: 20,
    maxPerArtist: 2,
  });

  if (songs.length < 20) {
    const usedIds = new Set(songs.map((t) => t.id));
    const usedKeys = new Set(songs.map(getTrackDedupKey));
    const extra = collectUniqueTracks(pool, excludeSet, {
      maxTracks: 20 - songs.length,
      maxPerArtist: 4,
      existingIds: usedIds,
      existingKeys: usedKeys,
    });
    songs = [...songs, ...extra];
  }

  if (songs.length === 0) return null;

  return buildChartPayload({
    id: `disc_genre_${tasteHash}`,
    title: `More of ${selectedGenre}`,
    subtitle: `${todLabel} pick • 20 ${selectedGenre} tracks`,
    description: `Curated 20-song ${selectedGenre} rotation selected from your top 5 most listened genres.`,
    songs: songs.slice(0, 20),
    chartType: 'dynamic',
    source: 'discover',
  });
}

function mergeArtists(topArtists, starterArtists) {
  const seen = new Set();
  const merged = [];
  for (const artist of [...topArtists, ...starterArtists]) {
    const key = normalizeTextKey(artist.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(artist);
  }
  return merged;
}

async function generateColdStartHome(profile, excludeSet, yt) {
  const [exploreRes, jioRes] = await Promise.allSettled([
    yt.music.getExplore(),
    getJioSaavnHomePayload(profile.topLanguages),
  ]);

  const exploreParsed =
    exploreRes.status === 'fulfilled'
      ? parseExploreSections(exploreRes.value)
      : { trendingSongs: [], newReleaseSongs: [] };

  const exploreSongs = collectUniqueTracks(
    [...exploreParsed.trendingSongs, ...exploreParsed.newReleaseSongs],
    excludeSet,
    { maxTracks: 25, maxPerArtist: 3 }
  );

  const exploreChart =
    exploreSongs.length > 0
      ? buildChartPayload({
          id: 'disc_explore_ytm',
          title: 'Trending on YouTube Music',
          subtitle: 'Popular tracks & new music videos',
          description: 'What listeners are playing right now across YouTube Music.',
          songs: exploreSongs,
          chartType: 'editorial',
          source: 'discover',
        })
      : null;

  if (exploreChart) {
    cacheDynamicCharts([exploreChart]);
  }

  const jioHome = jioRes.status === 'fulfilled' ? jioRes.value : { charts: [] };
  const trendingCharts = formatTrendingCharts(jioHome.charts);

  return {
    madeForYouCharts: exploreChart ? [toChartSummary(exploreChart)] : [],
    trendingCharts,
    isColdStart: true,
    languages: profile.topLanguages,
    generatedAt: new Date().toISOString(),
  };
}

async function generateDiscoverHome(
  rawProfile = {},
  {
    userId = '',
    forceRefresh = false,
    rotationNonce = '',
    lastArtist = '',
    lastGenre = '',
    recentArtists = [],
    recentGenres = [],
    refreshDailyMix,
    refreshNonDaily,
  } = {}
) {
  const profile = sanitizeProfile(rawProfile);
  const excludeSet = new Set(profile.excludeIds);
  const heardIdSet = new Set(profile.heardIds);
  const heardKeySet = new Set(profile.heardKeys);
  const todLabel = TIME_OF_DAY_LABELS[profile.timeOfDay] || 'Daily';
  const now = Date.now();
  const nonceStr = typeof rotationNonce === 'string' || typeof rotationNonce === 'number'
    ? String(rotationNonce).slice(0, 64)
    : '';
  const slotSeed = `${profile.dailyDateKey}:${profile.timeOfDay}:${now}:${nonceStr || 'auto'}`;

  const isColdStart =
    profile.totalPlays < 5 &&
    profile.starterArtists.length === 0 &&
    profile.seedTracks.length === 0 &&
    profile.topArtists.length === 0;

  if (isColdStart) {
    const [yt] = await Promise.all([getYT()]);
    return generateColdStartHome(profile, excludeSet, yt);
  }

  const userKey = resolveUserKey(userId, profile);
  const userShortHash = computeHash({ userKey }).slice(0, 8);
  const dailyCacheKey = `${userKey}:${profile.dailyDateKey}`;
  const currentState = userScheduleStates.get(userKey) || createEmptyScheduleState();

  // Determine independently whether Daily Mix (once/day) and the other 4 playlists (every 4h or manual) need refresh
  const hasDailyForToday =
    currentState.dailyDateKey === profile.dailyDateKey &&
    Boolean(currentState.dailyMixChart?.id) &&
    Boolean(getCacheEntry(dailyMixCache, dailyCacheKey, DAILY_MIX_TTL_MS));
  const shouldRefreshDaily = refreshDailyMix === true ? true : !hasDailyForToday;

  const isNonDailyStillFresh =
    currentState.nonDailyGeneratedAt > 0 &&
    now - currentState.nonDailyGeneratedAt < HOME_CACHE_TTL_MS &&
    Array.isArray(currentState.nonDailyCharts) &&
    currentState.nonDailyCharts.length > 0;
  const shouldRefreshNonDaily =
    forceRefresh || refreshNonDaily === true || !isNonDailyStillFresh;

  // Return persisted per-user snapshot immediately when neither clock is due (zero upstream API calls, zero rotation!)
  if (!shouldRefreshDaily && !shouldRefreshNonDaily) {
    const cachedCharts = [
      currentState.dailyMixChart,
      ...currentState.nonDailyCharts,
    ].filter(Boolean);
    return {
      madeForYouCharts: cachedCharts.slice(0, 5).map(toChartSummary),
      trendingCharts: [],
      isColdStart: false,
      languages: currentState.languages.length > 0 ? currentState.languages : profile.topLanguages,
      topGenres: currentState.topGenres,
      selectedArtist: currentState.selectedArtist,
      selectedGenre: currentState.selectedGenre,
      recentArtists: currentState.recentArtists,
      recentGenres: currentState.recentGenres,
      timeOfDay: currentState.timeOfDay || profile.timeOfDay,
      dailyDateKey: currentState.dailyDateKey,
      nonDailyGeneratedAt: currentState.nonDailyGeneratedAt,
      generatedAt: new Date(currentState.nonDailyGeneratedAt || now).toISOString(),
    };
  }

  const [yt, ytm] = await Promise.all([getYT(), getYTMusic()]);

  const storedHistory = getCacheEntry(rotationHistoryCache, userKey, DAILY_MIX_TTL_MS) || {
    recentArtists: currentState.recentArtists || [],
    recentGenres: currentState.recentGenres || [],
  };
  const artistAvoidList = normalizeCooldownList([
    ...storedHistory.recentArtists,
    ...(Array.isArray(recentArtists) ? recentArtists : []),
    ...(lastArtist ? [lastArtist] : []),
  ]);
  const genreAvoidList = normalizeCooldownList([
    ...storedHistory.recentGenres,
    ...(Array.isArray(recentGenres) ? recentGenres : []),
    ...(lastGenre ? [lastGenre] : []),
  ]);

  const mergedArtists = mergeArtists(profile.topArtists, profile.starterArtists);
  const releaseArtists = mergeArtists(profile.releaseArtists, mergedArtists);
  const top5Artists = mergedArtists.slice(0, 5);

  const tasteHash = computeHash({
    userShortHash,
    dailyDateKey: profile.dailyDateKey,
    timeOfDay: profile.timeOfDay,
    now,
    ...(nonceStr ? { nonce: nonceStr } : {}),
  });

  // 1. Daily Mix: strictly once per local calendar day, isolated per user
  let dailyChart = hasDailyForToday ? getCacheEntry(dailyMixCache, dailyCacheKey, DAILY_MIX_TTL_MS) : null;
  let nextDailyDateKey = currentState.dailyDateKey;
  if (shouldRefreshDaily || !dailyChart) {
    const dailyKeyId = `${userShortHash}_${profile.dailyDateKey}`;
    const generatedDaily = await buildDailyMixChart(profile, excludeSet, dailyKeyId, yt, ytm).catch((err) => {
      console.warn('[Discover] Daily Mix error:', err.message);
      return null;
    });
    if (generatedDaily) {
      dailyChart = generatedDaily;
      nextDailyDateKey = profile.dailyDateKey;
      setCacheEntry(dailyMixCache, dailyCacheKey, generatedDaily, DAILY_MIX_CACHE_MAX);
      cacheDynamicCharts([generatedDaily]);
    }
  }

  // 2. Non-daily 4 playlists: strictly on 4-hour interval or manual Refresh, isolated per user
  let nextNonDailyCharts = currentState.nonDailyCharts;
  let nextNonDailyGeneratedAt = currentState.nonDailyGeneratedAt;
  let nextTopGenres = currentState.topGenres;
  let nextSelectedArtist = currentState.selectedArtist;
  let nextSelectedGenre = currentState.selectedGenre;
  let nextRecentArtists = artistAvoidList;
  let nextRecentGenres = genreAvoidList;
  let trendingCharts = [];

  if (shouldRefreshNonDaily) {
    const selectedArtist = seededPick(top5Artists, `${userShortHash}:${slotSeed}:artist`, {
      avoidValues: artistAvoidList,
      keyFn: (a) => a?.name || '',
    });

    const [topGenres, jioHome] = await Promise.all([
      resolveTopGenres(mergedArtists, {
        seedTracks: profile.seedTracks,
        topLanguages: profile.topLanguages,
        limit: 5,
      }).catch(() => []),
      getJioSaavnHomePayload(profile.topLanguages).catch(() => ({
        charts: [],
        trending: [],
      })),
    ]);

    const selectedGenre = seededPick(topGenres, `${userShortHash}:${slotSeed}:genre`, {
      avoidValues: genreAvoidList,
      keyFn: (g) => g || '',
    });

    nextRecentArtists = pushCooldownList(artistAvoidList, selectedArtist?.name || '');
    nextRecentGenres = pushCooldownList(genreAvoidList, selectedGenre || '');
    setCacheEntry(
      rotationHistoryCache,
      userKey,
      { recentArtists: nextRecentArtists, recentGenres: nextRecentGenres },
      ROTATION_HISTORY_MAX
    );

    const [releasesRes, moreLikeRes, moreOfGenreRes] = await Promise.all([
      buildNewReleasesChart(releaseArtists, excludeSet, tasteHash, ytm).catch((err) => {
        console.warn('[Discover] New Releases error:', err.message);
        return null;
      }),
      buildMoreLikeArtistChart(selectedArtist, excludeSet, tasteHash, ytm, todLabel).catch((err) => {
        console.warn('[Discover] More Like artist error:', err.message);
        return null;
      }),
      buildMoreOfGenreChart(selectedGenre, profile.topLanguages, excludeSet, tasteHash, ytm, todLabel).catch((err) => {
        console.warn('[Discover] More of genre error:', err.message);
        return null;
      }),
    ]);

    const newReleaseIds = new Set((releasesRes?.songs || []).map((s) => s.id));
    const freshRes = await buildNewAndFreshUnheardChart(
      profile,
      mergedArtists,
      topGenres,
      excludeSet,
      heardIdSet,
      heardKeySet,
      newReleaseIds,
      tasteHash,
      yt,
      ytm
    ).catch((err) => {
      console.warn('[Discover] New & Fresh For You error:', err.message);
      return null;
    });

    const builtNonDaily = [releasesRes, freshRes, moreLikeRes, moreOfGenreRes].filter(Boolean);
    if (builtNonDaily.length > 0) {
      cacheDynamicCharts(builtNonDaily);
      nextNonDailyCharts = builtNonDaily;
      nextNonDailyGeneratedAt = now;
      nextTopGenres = topGenres;
      nextSelectedArtist = selectedArtist?.name || '';
      nextSelectedGenre = selectedGenre || '';
    }
    trendingCharts = formatTrendingCharts(jioHome.charts);
  }

  const nextState = {
    dailyDateKey: nextDailyDateKey || profile.dailyDateKey,
    dailyMixChart: dailyChart ? toChartSummary(dailyChart) : currentState.dailyMixChart,
    nonDailyGeneratedAt: nextNonDailyGeneratedAt || now,
    nonDailyCharts: (nextNonDailyCharts || []).map(toChartSummary),
    topGenres: nextTopGenres,
    selectedArtist: nextSelectedArtist,
    selectedGenre: nextSelectedGenre,
    recentArtists: nextRecentArtists,
    recentGenres: nextRecentGenres,
    languages: profile.topLanguages,
    timeOfDay: profile.timeOfDay,
    updatedAt: now,
  };
  userScheduleStates.set(userKey, nextState);
  persistDiscoverState();

  const orderedCharts = [dailyChart, ...(nextNonDailyCharts || [])].filter(Boolean);
  return {
    madeForYouCharts: orderedCharts.slice(0, 5).map(toChartSummary),
    trendingCharts,
    isColdStart: false,
    languages: profile.topLanguages,
    topGenres: nextTopGenres,
    selectedArtist: nextSelectedArtist,
    selectedGenre: nextSelectedGenre,
    recentArtists: nextRecentArtists,
    recentGenres: nextRecentGenres,
    timeOfDay: profile.timeOfDay,
    dailyDateKey: nextState.dailyDateKey,
    nonDailyGeneratedAt: nextState.nonDailyGeneratedAt,
    generatedAt: new Date(nextState.nonDailyGeneratedAt || now).toISOString(),
  };
}

const durationCache = new Map();
const DURATION_CACHE_MAX = 2000;

function parseDurationValue(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    if (/^\d+$/.test(trimmed)) {
      const sec = parseInt(trimmed, 10);
      return Number.isFinite(sec) && sec > 0 ? sec : 0;
    }
    const parts = trimmed.split(':').map((p) => parseInt(p, 10));
    if (parts.length >= 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return parts.reduce((acc, n) => acc * 60 + n, 0);
    }
    return 0;
  }
  if (raw && typeof raw === 'object') {
    return parseDurationValue(raw.totalSeconds) || parseDurationValue(raw.seconds) || parseDurationValue(raw.text) || 0;
  }
  return 0;
}

function setDurationCache(id, seconds) {
  if (!id || !(seconds > 0)) return;
  if (durationCache.size >= DURATION_CACHE_MAX) {
    const oldest = durationCache.keys().next().value;
    if (oldest !== undefined) durationCache.delete(oldest);
  }
  durationCache.set(id, Math.round(seconds));
}

async function resolveMissingDuration(song, ytm) {
  const cached = durationCache.get(song.id);
  if (cached > 0) return cached;

  let dur = 0;
  if (song.id && YT_VIDEO_ID_RE.test(song.id)) {
    try {
      const info = await ytm.getSong(song.id);
      dur = parseDurationValue(info?.duration);
    } catch {
      // fall through to search lookup
    }
  }

  if (!(dur > 0) && song.title) {
    try {
      const query = `${cleanTrackTitle(song.title)} ${song.artist || ''}`.trim();
      const results = await ytm.searchSongs(query);
      const exact = (results || []).find((r) => r?.videoId === song.id && parseDurationValue(r?.duration) > 0);
      const first = exact || (results || []).find((r) => parseDurationValue(r?.duration) > 0);
      if (first) {
        dur = parseDurationValue(first.duration);
      }
    } catch {
      // leave as 0 if upstream fails
    }
  }

  if (dur > 0) setDurationCache(song.id, dur);
  return dur;
}

async function enrichTrackDurations(songs, ytmClient) {
  if (!Array.isArray(songs) || songs.length === 0) return { songs: [], updated: false };

  // Seed cache from any tracks that already have valid durations
  for (const s of songs) {
    const d = parseDurationValue(s?.duration);
    if (s?.id && d > 0) setDurationCache(s.id, d);
  }

  const missingIndices = [];
  for (let i = 0; i < songs.length; i++) {
    const d = parseDurationValue(songs[i]?.duration);
    if (songs[i]?.id && !(d > 0)) {
      missingIndices.push(i);
    }
  }
  if (missingIndices.length === 0) return { songs, updated: false };

  const ytm = ytmClient || (await getYTMusic().catch(() => null));
  if (!ytm) return { songs, updated: false };

  const enriched = [...songs];
  let updated = false;
  const BATCH_SIZE = 6;
  for (let start = 0; start < missingIndices.length; start += BATCH_SIZE) {
    const slice = missingIndices.slice(start, start + BATCH_SIZE);
    const settled = await Promise.allSettled(
      slice.map((idx) => resolveMissingDuration(enriched[idx], ytm))
    );
    settled.forEach((res, offset) => {
      if (res.status === 'fulfilled' && res.value > 0) {
        const idx = slice[offset];
        enriched[idx] = { ...enriched[idx], duration: res.value };
        updated = true;
      }
    });
  }

  return { songs: enriched, updated };
}

async function getChartById(id) {
  if (!id || typeof id !== 'string') return null;
  const cached = getCacheEntry(chartCache, id, CHART_CACHE_TTL_MS);
  if (!cached) return null;

  let songs = Array.isArray(cached.songs) ? cached.songs : [];
  if (songs.some((s) => s?.id && !(Number(s.duration) > 0))) {
    const result = await enrichTrackDurations(songs);
    songs = result.songs;
    if (result.updated) {
      setCacheEntry(chartCache, id, { ...cached, songs }, CHART_CACHE_MAX);
      persistDiscoverState();
    }
  }

  return {
    id: cached.id,
    name: cached.name || cached.title,
    title: cached.title || cached.name,
    subtitle: cached.subtitle || '',
    description: cached.description || '',
    coverArt: cached.coverArt || cached.image || '',
    image: cached.image || cached.coverArt || '',
    images: Array.isArray(cached.images) ? cached.images : [],
    songCount: songs.length || Number(cached.songCount || 0),
    songs,
    chartType: cached.chartType || 'dynamic',
    source: 'discover',
  };
}

module.exports = {
  sanitizeProfile,
  parseInnertubeMusicItem,
  parseExploreSections,
  parseRelatedTracks,
  generateDiscoverHome,
  getChartById,
};
