import type { PlayEvent } from '@/lib/trackerDB';
import { decodeHtml } from '@/utils/text';
import type { FollowedArtistRecord, Song } from '@/types/media';

const YT_SEARCH_HISTORY_KEY = 'lucid_yt_search_history_v1';
const MAX_YT_SEARCH_HISTORY = 25;
const MAX_WATCHED_ENTRIES = 800;
const YT_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

const LANGUAGE_HINTS: Record<string, RegExp> = {
  hindi: /\b(hindi|hinglish|desi|bharat|india|indian|kaise|kya|kyu|kyun|aur|mein|hai|nahi|karo|bhai|yaar|baat|samjho|seekho|kahani|vlog)\b/i,
  urdu: /\b(urdu|pakistan|pakistani|kahani|dastaan|shair|gazal|ghazal|kya|aur|mein|hai)\b/i,
  punjabi: /\b(punjabi|punjab|gabru|jatt|yaar|dil|tera|mera)\b/i,
  tamil: /\b(tamil|chennai|kollywood)\b/i,
  telugu: /\b(telugu|hyderabad|tollywood)\b/i,
  bengali: /\b(bengali|bangla|kolkata)\b/i,
  marathi: /\b(marathi|pune|mumbai)\b/i,
  english: /\b(explained|tutorial|guide|documentary|breakdown|podcast|analysis|deep dive|science|history|tech|coding|gaming|news|essay)\b/i,
};

function safeReadStorage(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export function getYouTubeSearchTopics(): string[] {
  const raw = safeReadStorage(YT_SEARCH_HISTORY_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  } catch {
    return [];
  }
}

export function addYouTubeSearchTopic(query: string): void {
  const clean = query.trim();
  if (!clean) return;
  const existing = getYouTubeSearchTopics().filter(
    item => item.toLowerCase() !== clean.toLowerCase()
  );
  existing.unshift(clean);
  safeWriteStorage(YT_SEARCH_HISTORY_KEY, JSON.stringify(existing.slice(0, MAX_YT_SEARCH_HISTORY)));
}

function normalizeTextKey(str?: string): string {
  return decodeHtml(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF\u0900-\u097F\u0A00-\u0A7F\u0B80-\u0BFF\u0C00-\u0C7F]+/g, ' ')
    .trim();
}

function makeVideoKey(title?: string, channel?: string): string {
  const t = normalizeTextKey(title);
  if (!t) return '';
  const c = normalizeTextKey(channel);
  return `${t}::${c}`;
}

function detectTextLanguage(text: string): string {
  if (!text) return '';
  if (/[\u0900-\u097F]/.test(text)) return 'hindi';
  if (/[\u0A00-\u0A7F]/.test(text)) return 'punjabi';
  if (/[\u0600-\u06FF]/.test(text)) return 'urdu';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'tamil';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'telugu';
  if (/[\u0980-\u09FF]/.test(text)) return 'bengali';

  for (const [lang, pattern] of Object.entries(LANGUAGE_HINTS)) {
    if (lang === 'english') continue;
    if (pattern.test(text)) return lang;
  }
  if (LANGUAGE_HINTS.english.test(text)) return 'english';
  return '';
}

export function isYouTubeVideoItem(item?: { source?: string; type?: string; id?: string }): boolean {
  if (!item?.id) return false;
  if (item.source === 'ytmusic' || item.source === 'jiosaavn') return false;
  return item.source === 'youtube' || item.type === 'video';
}

export function isLikedYouTubeChannel(record?: FollowedArtistRecord): boolean {
  if (!record) return false;
  return record.type === 'channel' || record.source === 'youtube';
}

export interface YouTubeVideoProfile {
  isEligible: boolean;
  ytVideosPlayed: number;
  likedChannels: Array<{ id: string; name: string }>;
  watchedVideoIds: string[];
  watchedVideoKeys: string[];
  seedVideos: Array<{ id: string; title: string; artist: string; channelId?: string }>;
  searchTopics: string[];
  preferredLanguages: string[];
}

export interface ComputeYouTubeVideoProfileInput {
  events: PlayEvent[];
  recentSongs?: Song[];
  likedSongs: Song[];
  followedArtists: FollowedArtistRecord[];
  searchHistory?: string[];
  ytSearchTopics?: string[];
}

export function computeYouTubeVideoProfile(
  input: ComputeYouTubeVideoProfileInput
): YouTubeVideoProfile {
  const {
    events = [],
    recentSongs = [],
    likedSongs = [],
    followedArtists = [],
    searchHistory = [],
    ytSearchTopics = getYouTubeSearchTopics(),
  } = input;

  const likedChannels = followedArtists
    .filter(isLikedYouTubeChannel)
    .map(ch => ({
      id: String(ch.id || '').trim(),
      name: decodeHtml(ch.name || '').trim(),
    }))
    .filter(ch => ch.id || ch.name);

  const watchedRecencyById = new Map<string, number>();
  const watchedRecencyByKey = new Map<string, number>();
  const seedScoreById = new Map<
    string,
    { id: string; title: string; artist: string; channelId?: string; score: number; ts: number }
  >();
  const langScores = new Map<string, number>();

  const addLangScore = (text?: string, weight = 1) => {
    if (!text) return;
    const lang = detectTextLanguage(text);
    if (lang) langScores.set(lang, (langScores.get(lang) || 0) + weight);
  };

  const markWatched = (id?: string, title?: string, channel?: string, ts = 0) => {
    if (id && ts >= (watchedRecencyById.get(id) || 0)) {
      watchedRecencyById.set(id, ts);
    }
    const key = makeVideoKey(title, channel);
    if (key && ts >= (watchedRecencyByKey.get(key) || 0)) {
      watchedRecencyByKey.set(key, ts);
    }
  };

  const playedUniqueVideoIds = new Set<string>();
  let ytEventCount = 0;

  for (const ev of events) {
    if (!ev?.songId || !isYouTubeVideoItem({ source: ev.source, id: ev.songId })) continue;
    const dur = Number(ev.listenDuration) || 0;
    if (dur < 5) continue;
    ytEventCount += 1;
    playedUniqueVideoIds.add(ev.songId);
    markWatched(ev.songId, ev.title, ev.artist, ev.timestamp || 0);
    if (ev.language) {
      const normLang = ev.language.trim().toLowerCase();
      if (normLang) langScores.set(normLang, (langScores.get(normLang) || 0) + 1.5);
    }
    addLangScore(`${ev.title || ''} ${ev.artist || ''}`, 1.2);

    if (YT_VIDEO_ID_RE.test(ev.songId)) {
      const trackDur = Number(ev.trackDuration) || 0;
      const ratio = trackDur > 0 ? Math.min(1.2, dur / trackDur) : Math.min(1.0, dur / 180);
      const prev = seedScoreById.get(ev.songId);
      const score = (prev?.score || 0) + (ratio >= 0.5 ? 2 : 1);
      seedScoreById.set(ev.songId, {
        id: ev.songId,
        title: decodeHtml(ev.title || prev?.title || ''),
        artist: decodeHtml(ev.artist || prev?.artist || ''),
        score,
        ts: Math.max(prev?.ts || 0, ev.timestamp || 0),
      });
    }
  }

  for (const song of recentSongs) {
    if (!isYouTubeVideoItem(song)) continue;
    playedUniqueVideoIds.add(song.id);
    markWatched(song.id, song.title, song.channelTitle || song.artist, song.playedAt || 0);
    addLangScore(`${song.title || ''} ${song.channelTitle || song.artist || ''}`, 1.0);
    if (YT_VIDEO_ID_RE.test(song.id) && !seedScoreById.has(song.id)) {
      seedScoreById.set(song.id, {
        id: song.id,
        title: decodeHtml(song.title || ''),
        artist: decodeHtml(song.channelTitle || song.artist || ''),
        channelId: song.channelId || undefined,
        score: 1.5,
        ts: song.playedAt || 0,
      });
    }
  }

  for (const song of likedSongs) {
    if (!isYouTubeVideoItem(song)) continue;
    markWatched(song.id, song.title, song.channelTitle || song.artist, song.addedAt || 0);
    addLangScore(`${song.title || ''} ${song.channelTitle || song.artist || ''}`, 1.5);
    if (YT_VIDEO_ID_RE.test(song.id)) {
      const prev = seedScoreById.get(song.id);
      seedScoreById.set(song.id, {
        id: song.id,
        title: decodeHtml(song.title || prev?.title || ''),
        artist: decodeHtml(song.channelTitle || song.artist || prev?.artist || ''),
        channelId: song.channelId || prev?.channelId,
        score: (prev?.score || 0) + 3,
        ts: Math.max(prev?.ts || 0, song.addedAt || 0),
      });
    }
  }

  const effectiveTopics =
    ytSearchTopics.length > 0 ? ytSearchTopics.slice(0, 8) : searchHistory.slice(0, 5);
  for (const topic of effectiveTopics) {
    addLangScore(topic, 1.0);
  }

  const preferredLanguages = Array.from(langScores.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([lang]) => lang);

  const watchedVideoIds = Array.from(watchedRecencyById.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_WATCHED_ENTRIES)
    .map(([id]) => id);

  const watchedVideoKeys = Array.from(watchedRecencyByKey.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_WATCHED_ENTRIES)
    .map(([key]) => key);

  const seedVideos = Array.from(seedScoreById.values())
    .sort((a, b) => b.ts - a.ts || b.score - a.score)
    .slice(0, 6)
    .map(({ id, title, artist, channelId }) => ({
      id,
      title,
      artist,
      ...(channelId ? { channelId } : {}),
    }));

  const ytVideosPlayed = Math.max(playedUniqueVideoIds.size, ytEventCount);
  const isEligible = ytVideosPlayed >= 3 || likedChannels.length >= 1;

  return {
    isEligible,
    ytVideosPlayed,
    likedChannels,
    watchedVideoIds,
    watchedVideoKeys,
    seedVideos,
    searchTopics: effectiveTopics,
    preferredLanguages,
  };
}
