import type { PlayEvent } from '@/lib/trackerDB';
import { decodeHtml } from '@/utils/text';
import type {
  FollowedArtistRecord,
  MediaSource,
  SavedAlbumRecord,
  Song,
  TasteArtistSeed,
  TasteProfile,
  TasteTrackSeed,
  TimeOfDayBucket,
} from '@/types/media';

const FAST_SKIPS_STORAGE_KEY = 'lucid_fast_skips_v1';
const STARTER_ARTISTS_STORAGE_KEY = 'lucid_starter_artists_v1';
const MAX_FAST_SKIP_ENTRIES = 300;
const MAX_HEARD_ENTRIES = 500;
const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;
const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getTimeOfDayBucket(date: Date = new Date()): TimeOfDayBucket {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

export function getRotationSlot(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / FOUR_HOURS_MS);
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeHeardKey(title?: string, artist?: string): string {
  const cleanTitle = decodeHtml(title || '')
    .toLowerCase()
    .replace(/\([^)]*(?:feat|ft|official|lyric|video|audio|from)[^)]*\)/gi, ' ')
    .replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF\u0900-\u097F]+/g, ' ')
    .trim();
  const primaryArtist = splitArtists(artist)[0] || '';
  const cleanArtist = primaryArtist
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF\u0900-\u097F]+/g, ' ')
    .trim();
  if (!cleanTitle) return '';
  return `${cleanTitle}::${cleanArtist}`;
}

const KNOWN_LANGUAGES = new Set([
  'hindi',
  'english',
  'punjabi',
  'urdu',
  'tamil',
  'telugu',
  'marathi',
  'gujarati',
  'bengali',
  'kannada',
  'malayalam',
  'bhojpuri',
  'haryanvi',
  'rajasthani',
  'odia',
  'assamese',
  'korean',
  'spanish',
  'japanese',
]);

interface FastSkipEntry {
  count: number;
  lastAt: number;
}

type FastSkipMap = Record<string, FastSkipEntry>;

export interface ComputeTasteProfileInput {
  events: PlayEvent[];
  likedSongs: Song[];
  followedArtists: FollowedArtistRecord[];
  savedAlbums: SavedAlbumRecord[];
  recentSongs?: Song[];
  searchHistory?: string[];
  starterArtists?: TasteArtistSeed[];
  nowMs?: number;
}

export const STARTER_ARTIST_SUGGESTIONS: TasteArtistSeed[] = [
  { id: 'starter-arijit-singh', name: 'Arijit Singh', source: 'jiosaavn', language: 'hindi' },
  { id: 'starter-karan-aujla', name: 'Karan Aujla', source: 'jiosaavn', language: 'punjabi' },
  { id: 'starter-talha-anjum', name: 'Talha Anjum', source: 'ytmusic', language: 'urdu' },
  { id: 'starter-the-weeknd', name: 'The Weeknd', source: 'ytmusic', language: 'english' },
  { id: 'starter-kendrick-lamar', name: 'Kendrick Lamar', source: 'ytmusic', language: 'english' },
  { id: 'starter-diljit-dosanjh', name: 'Diljit Dosanjh', source: 'jiosaavn', language: 'punjabi' },
  { id: 'starter-billie-eilish', name: 'Billie Eilish', source: 'ytmusic', language: 'english' },
  { id: 'starter-pritam', name: 'Pritam', source: 'jiosaavn', language: 'hindi' },
  { id: 'starter-taylor-swift', name: 'Taylor Swift', source: 'ytmusic', language: 'english' },
  { id: 'starter-seedhe-maut', name: 'Seedhe Maut', source: 'ytmusic', language: 'hindi' },
  { id: 'starter-travis-scott', name: 'Travis Scott', source: 'ytmusic', language: 'english' },
  { id: 'starter-shreya-ghoshal', name: 'Shreya Ghoshal', source: 'jiosaavn', language: 'hindi' },
];

function safeGetStorageItem(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorageItem(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function safeRemoveStorageItem(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function readFastSkipMap(): FastSkipMap {
  const raw = safeGetStorageItem(FAST_SKIPS_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const valid: FastSkipMap = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (
        id &&
        entry &&
        typeof entry === 'object' &&
        typeof (entry as FastSkipEntry).count === 'number' &&
        (entry as FastSkipEntry).count > 0
      ) {
        valid[id] = {
          count: (entry as FastSkipEntry).count,
          lastAt: Number((entry as FastSkipEntry).lastAt) || 0,
        };
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function writeFastSkipMap(map: FastSkipMap): void {
  const entries = Object.entries(map);
  if (entries.length > MAX_FAST_SKIP_ENTRIES) {
    entries.sort((a, b) => b[1].lastAt - a[1].lastAt);
    const pruned: FastSkipMap = {};
    for (const [id, entry] of entries.slice(0, MAX_FAST_SKIP_ENTRIES)) {
      pruned[id] = entry;
    }
    safeSetStorageItem(FAST_SKIPS_STORAGE_KEY, JSON.stringify(pruned));
    return;
  }
  safeSetStorageItem(FAST_SKIPS_STORAGE_KEY, JSON.stringify(map));
}

export function recordShortSkip(songId: string): void {
  if (!songId) return;
  const map = readFastSkipMap();
  const prev = map[songId];
  map[songId] = {
    count: (prev?.count || 0) + 1,
    lastAt: Date.now(),
  };
  writeFastSkipMap(map);
}

export function clearSkipPenalty(songId: string): void {
  if (!songId) return;
  const map = readFastSkipMap();
  if (!(songId in map)) return;
  delete map[songId];
  writeFastSkipMap(map);
}

export function getAutoExcludedIds(): string[] {
  const map = readFastSkipMap();
  return Object.entries(map)
    .filter(([, entry]) => entry.count >= 2)
    .map(([songId]) => songId);
}

export function getStarterArtists(): TasteArtistSeed[] {
  const raw = safeGetStorageItem(STARTER_ARTISTS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: TasteArtistSeed[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as Partial<TasteArtistSeed>;
      const name = decodeHtml(candidate.name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({
        id: String(candidate.id || `starter-${key.replace(/[^a-z0-9]+/g, '-')}`),
        name,
        source: candidate.source || 'jiosaavn',
        ...(candidate.image ? { image: candidate.image } : {}),
        ...(candidate.language ? { language: normalizeLanguage(candidate.language) } : {}),
      });
    }
    return result;
  } catch {
    return [];
  }
}

export function saveStarterArtists(artists: TasteArtistSeed[]): void {
  const seen = new Set<string>();
  const deduped: TasteArtistSeed[] = [];
  for (const artist of artists) {
    const name = decodeHtml(artist?.name || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const normalizedLang = normalizeLanguage(artist.language);
    deduped.push({
      id: String(artist.id || `starter-${key.replace(/[^a-z0-9]+/g, '-')}`),
      name,
      source: artist.source || 'jiosaavn',
      ...(artist.image ? { image: artist.image } : {}),
      ...(normalizedLang ? { language: normalizedLang } : {}),
    });
  }
  safeSetStorageItem(STARTER_ARTISTS_STORAGE_KEY, JSON.stringify(deduped));
}

export function clearStarterArtists(): void {
  safeRemoveStorageItem(STARTER_ARTISTS_STORAGE_KEY);
}

function normalizeLanguage(lang?: string | null): string {
  if (!lang || typeof lang !== 'string') return '';
  const cleaned = lang.trim().toLowerCase();
  if (!cleaned || cleaned === 'unknown' || cleaned === 'undefined' || cleaned === 'null' || cleaned === 'none') {
    return '';
  }
  return cleaned;
}

function splitArtists(rawArtist?: string): string[] {
  const decoded = decodeHtml(rawArtist || '').trim();
  if (!decoded) return [];
  return decoded
    .split(/\s*(?:,|;|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b)\s*/i)
    .map(part => part.trim())
    .filter(part => part.length > 0 && part.toLowerCase() !== 'unknown');
}

function inferSource(source: MediaSource | string | undefined, songId: string): MediaSource | string {
  if (source === 'youtube' || source === 'ytmusic' || source === 'jiosaavn') {
    return source;
  }
  return songId.length === 11 ? 'ytmusic' : 'jiosaavn';
}

function isYouTubeCandidate(id: string, source: MediaSource | string): boolean {
  return id.length === 11 || source === 'ytmusic' || source === 'youtube';
}

function hashProfileString(input: string): string {
  // Deterministic 64-bit split FNV-1a hex digest so identical profiles yield identical hashes
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `tp_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computeTasteProfile(input: ComputeTasteProfileInput): TasteProfile {
  const {
    events = [],
    likedSongs = [],
    followedArtists = [],
    savedAlbums = [],
    recentSongs = [],
    searchHistory = [],
  } = input;

  const now = typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const nowDate = new Date(now);
  const timeOfDay = getTimeOfDayBucket(nowDate);
  const rotationSlot = getRotationSlot(now);
  const dailyDateKey = getLocalDateKey(nowDate);
  const fastSkips = readFastSkipMap();
  const starterArtists = input.starterArtists ?? getStarterArtists();

  // 1. Metadata lookup map so historical PlayEvents lacking duration/language infer accurately
  const songMetaById = new Map<
    string,
    { duration: number; language: string; artist: string; title: string; source: string }
  >();
  const artistLangMap = new Map<string, string>();
  const artistIdMap = new Map<string, { id: string; source: string; image?: string }>();

  const registerSongMeta = (song: Song) => {
    if (!song?.id) return;
    const prev = songMetaById.get(song.id);
    const lang = normalizeLanguage(song.language) || prev?.language || '';
    const dur = Number(song.duration) || prev?.duration || 0;
    const artist = decodeHtml(song.artist || prev?.artist || '').trim();
    const title = decodeHtml(song.title || prev?.title || '').trim();
    const source = String(inferSource(song.source || prev?.source, song.id));
    songMetaById.set(song.id, { duration: dur, language: lang, artist, title, source });

    if (lang) {
      for (const name of splitArtists(artist)) {
        const key = name.toLowerCase();
        if (!artistLangMap.has(key)) {
          artistLangMap.set(key, lang);
        }
      }
    }
    if (song.artistId && artist) {
      const firstArtist = splitArtists(artist)[0];
      if (firstArtist && !artistIdMap.has(firstArtist.toLowerCase())) {
        artistIdMap.set(firstArtist.toLowerCase(), {
          id: song.artistId,
          source,
        });
      }
    }
  };

  for (const song of recentSongs) registerSongMeta(song);
  for (const song of likedSongs) registerSongMeta(song);

  for (const album of savedAlbums) {
    const albumWithLang = album as SavedAlbumRecord & { language?: string };
    const lang = normalizeLanguage(albumWithLang.language);
    if (lang) {
      for (const name of splitArtists(album.artist)) {
        const key = name.toLowerCase();
        if (!artistLangMap.has(key)) {
          artistLangMap.set(key, lang);
        }
      }
    }
  }

  for (const artist of followedArtists) {
    const cleanName = decodeHtml(artist.name || '').trim();
    if (cleanName) {
      artistIdMap.set(cleanName.toLowerCase(), {
        id: artist.id,
        source: String(artist.source || 'jiosaavn'),
        ...(artist.image || artist.image_url ? { image: artist.image || artist.image_url } : {}),
      });
    }
  }

  for (const starter of starterArtists) {
    const cleanName = decodeHtml(starter.name || '').trim();
    if (cleanName) {
      const key = cleanName.toLowerCase();
      if (!artistIdMap.has(key)) {
        artistIdMap.set(key, {
          id: starter.id,
          source: String(starter.source || 'jiosaavn'),
          ...(starter.image ? { image: starter.image } : {}),
        });
      }
      const lang = normalizeLanguage(starter.language);
      if (lang && !artistLangMap.has(key)) {
        artistLangMap.set(key, lang);
      }
    }
  }

  // Score accumulators
  const artistScores = new Map<
    string,
    { id: string; name: string; source: MediaSource | string; score: number; image?: string; language?: string }
  >();
  const languageScores = new Map<string, number>();
  const trackScores = new Map<
    string,
    { id: string; title: string; artist: string; source: MediaSource | string; language?: string; score: number }
  >();

  const addArtistScore = (
    rawName: string,
    delta: number,
    meta?: { id?: string; source?: MediaSource | string; image?: string; language?: string }
  ) => {
    const name = decodeHtml(rawName).trim();
    if (!name || delta === 0) return;
    const key = name.toLowerCase();
    const known = artistIdMap.get(key);
    const existing = artistScores.get(key);
    const resolvedId = meta?.id || existing?.id || known?.id || '';
    const resolvedSource = meta?.source || existing?.source || known?.source || 'jiosaavn';
    const resolvedImage = meta?.image || existing?.image || known?.image;
    const resolvedLanguage = normalizeLanguage(meta?.language) || existing?.language || artistLangMap.get(key);

    if (existing) {
      existing.score += delta;
      if (!existing.id && resolvedId) existing.id = resolvedId;
      if (resolvedSource && existing.source === 'jiosaavn' && resolvedSource !== 'jiosaavn') {
        existing.source = resolvedSource;
      }
      if (!existing.image && resolvedImage) existing.image = resolvedImage;
      if (!existing.language && resolvedLanguage) existing.language = resolvedLanguage;
    } else {
      artistScores.set(key, {
        id: resolvedId,
        name,
        source: resolvedSource,
        score: delta,
        ...(resolvedImage ? { image: resolvedImage } : {}),
        ...(resolvedLanguage ? { language: resolvedLanguage } : {}),
      });
    }
  };

  const addLanguageScore = (rawLang: string | undefined, delta: number) => {
    const lang = normalizeLanguage(rawLang);
    if (!lang || delta === 0) return;
    languageScores.set(lang, (languageScores.get(lang) || 0) + delta);
  };

  const addTrackScore = (
    track: { id: string; title: string; artist: string; source: MediaSource | string; language?: string },
    delta: number
  ) => {
    if (!track.id || !track.title || delta === 0) return;
    const existing = trackScores.get(track.id);
    const lang = normalizeLanguage(track.language) || existing?.language || '';
    if (existing) {
      existing.score += delta;
      if (!existing.language && lang) existing.language = lang;
    } else {
      trackScores.set(track.id, {
        id: track.id,
        title: decodeHtml(track.title).trim(),
        artist: decodeHtml(track.artist).trim(),
        source: inferSource(track.source, track.id),
        ...(lang ? { language: lang } : {}),
        score: delta,
      });
    }
  };

  // Precompute short-skip counts & 48h fatigue counts across play events
  const eventShortSkipCounts = new Map<string, number>();
  const playsLast48h = new Map<string, number>();
  const allTimePlayScores = new Map<string, number>();

  for (const event of events) {
    if (!event?.songId) continue;
    const meta = songMetaById.get(event.songId);
    const trackDur = Number(event.trackDuration) || meta?.duration || 0;
    const listenDuration = Math.max(0, Number(event.listenDuration) || 0);
    const ratio =
      trackDur > 0 ? Math.min(1.5, listenDuration / trackDur) : Math.min(1.2, listenDuration / 180);

    if (ratio < 0.25) {
      eventShortSkipCounts.set(event.songId, (eventShortSkipCounts.get(event.songId) || 0) + 1);
    }

    if (now - event.timestamp <= FORTY_EIGHT_HOURS_MS && listenDuration >= 5) {
      playsLast48h.set(event.songId, (playsLast48h.get(event.songId) || 0) + 1);
    }

    if (ratio >= 0.4 || listenDuration >= 30) {
      allTimePlayScores.set(
        event.songId,
        (allTimePlayScores.get(event.songId) || 0) + (ratio >= 0.75 ? 1.5 : 1.0)
      );
    }
  }

  // 2. Score each PlayEvent (with time-of-day affinity boost)
  let timeOfDayPlays = 0;
  const heardRecencyById = new Map<string, number>();
  const heardRecencyByKey = new Map<string, number>();
  const markHeard = (id?: string, title?: string, artist?: string, ts = now) => {
    if (id && ts >= (heardRecencyById.get(id) || 0)) {
      heardRecencyById.set(id, ts);
    }
    const key = normalizeHeardKey(title, artist);
    if (key && ts >= (heardRecencyByKey.get(key) || 0)) {
      heardRecencyByKey.set(key, ts);
    }
  };

  for (const event of events) {
    if (!event?.songId) continue;
    const meta = songMetaById.get(event.songId);
    const trackDur = Number(event.trackDuration) || meta?.duration || 0;
    const listenDuration = Math.max(0, Number(event.listenDuration) || 0);
    const ageDays = Math.max(0, (now - event.timestamp) / MS_PER_DAY);
    const recencyWeight = ageDays <= 7 ? 1.5 : ageDays <= 30 ? 0.9 : 0.45;
    const ratio =
      trackDur > 0 ? Math.min(1.5, listenDuration / trackDur) : Math.min(1.2, listenDuration / 180);
    const completionMultiplier =
      ratio >= 0.75 ? 1.6 : ratio >= 0.4 ? 1.0 : ratio < 0.2 ? -0.8 : 0.4;

    if (listenDuration >= 5) {
      markHeard(event.songId, event.title || meta?.title, event.artist || meta?.artist, event.timestamp);
    }

    const isSameTimeOfDay =
      Number.isFinite(event.timestamp) &&
      event.timestamp > 0 &&
      getTimeOfDayBucket(new Date(event.timestamp)) === timeOfDay;
    if (isSameTimeOfDay && listenDuration >= 5) {
      timeOfDayPlays += 1;
    }
    const todMultiplier = isSameTimeOfDay ? 1.65 : 1.0;

    const repeatedShortSkip =
      (fastSkips[event.songId]?.count || 0) >= 2 ||
      (eventShortSkipCounts.get(event.songId) || 0) >= 2;

    let eventScore = recencyWeight * completionMultiplier * todMultiplier;
    if (repeatedShortSkip && eventScore > 0) {
      eventScore *= 0.25;
    } else if (repeatedShortSkip) {
      eventScore -= 0.5 * recencyWeight;
    }

    const source = inferSource(event.source || meta?.source, event.songId);
    const artistNames = splitArtists(event.artist || meta?.artist);
    const primaryArtistKey = artistNames[0]?.toLowerCase() || '';
    const lang =
      normalizeLanguage(event.language) ||
      meta?.language ||
      (primaryArtistKey ? artistLangMap.get(primaryArtistKey) : '') ||
      '';

    artistNames.forEach((name, idx) => {
      const weight = idx === 0 ? 1 : 0.6;
      addArtistScore(name, eventScore * weight, { source, language: lang });
    });

    if (lang) {
      addLanguageScore(lang, eventScore);
    }

    addTrackScore(
      {
        id: event.songId,
        title: event.title || meta?.title || '',
        artist: event.artist || meta?.artist || '',
        source,
        language: lang,
      },
      eventScore
    );
  }

  // Mild fallback signal from recentSongs (covers tracks played before trackerDB or synced recently)
  for (const song of recentSongs) {
    if (!song?.id) continue;
    markHeard(song.id, song.title, song.artist, song.playedAt || now);
    const lang = normalizeLanguage(song.language);
    const source = inferSource(song.source, song.id);
    const artists = splitArtists(song.artist);
    artists.forEach((name, idx) => {
      addArtistScore(name, idx === 0 ? 0.8 : 0.4, { source, language: lang });
    });
    if (lang) addLanguageScore(lang, 0.8);
    addTrackScore(
      {
        id: song.id,
        title: song.title,
        artist: song.artist,
        source,
        language: lang,
      },
      0.8
    );
  }

  // 3. Explicit positive signals
  for (const song of likedSongs) {
    if (!song?.id) continue;
    const lang = normalizeLanguage(song.language);
    const source = inferSource(song.source, song.id);
    const artists = splitArtists(song.artist);
    artists.forEach((name, idx) => {
      addArtistScore(name, idx === 0 ? 3.5 : 2.1, {
        id: idx === 0 ? song.artistId : undefined,
        source,
        language: lang,
      });
    });
    if (lang) addLanguageScore(lang, 3.5);
    addTrackScore(
      {
        id: song.id,
        title: song.title,
        artist: song.artist,
        source,
        language: lang,
      },
      3.5
    );
    allTimePlayScores.set(song.id, (allTimePlayScores.get(song.id) || 0) + 3.5);
  }

  for (const artist of followedArtists) {
    const cleanName = decodeHtml(artist.name || '').trim();
    if (!cleanName) continue;
    const artistWithLang = artist as FollowedArtistRecord & { language?: string };
    const lang =
      normalizeLanguage(artistWithLang.language) || artistLangMap.get(cleanName.toLowerCase()) || '';
    addArtistScore(cleanName, 3.0, {
      id: artist.id,
      source: artist.source || 'jiosaavn',
      image: artist.image || artist.image_url,
      language: lang,
    });
    if (lang) addLanguageScore(lang, 1.5);
  }

  for (const album of savedAlbums) {
    const albumWithLang = album as SavedAlbumRecord & { language?: string };
    const artists = splitArtists(album.artist);
    const lang =
      normalizeLanguage(albumWithLang.language) ||
      (artists[0] ? artistLangMap.get(artists[0].toLowerCase()) : '') ||
      '';
    artists.forEach((name, idx) => {
      addArtistScore(name, idx === 0 ? 1.5 : 0.9, {
        source: album.source || 'jiosaavn',
        language: lang,
      });
    });
    if (lang) addLanguageScore(lang, 1.5);
  }

  for (const starter of starterArtists) {
    const cleanName = decodeHtml(starter.name || '').trim();
    if (!cleanName) continue;
    const lang =
      normalizeLanguage(starter.language) || artistLangMap.get(cleanName.toLowerCase()) || '';
    addArtistScore(cleanName, 4.0, {
      id: starter.id,
      source: starter.source || 'jiosaavn',
      image: starter.image,
      language: lang,
    });
    if (lang) addLanguageScore(lang, 3.0);
  }

  // Light signal from searchHistory (only match existing artists or explicit language keywords)
  for (const query of searchHistory) {
    const q = (query || '').trim().toLowerCase();
    if (!q) continue;
    for (const [artistKey, entry] of artistScores.entries()) {
      if (artistKey.length >= 3 && q.includes(artistKey)) {
        entry.score += 0.5;
      }
    }
    for (const token of q.split(/\s+/)) {
      if (KNOWN_LANGUAGES.has(token)) {
        addLanguageScore(token, 0.8);
      }
    }
  }

  // 4. Compute top 3 all-time favorites and excludeIds (fast skips + overplayed 48h fatigue)
  const top3AllTimeIds = new Set(
    Array.from(allTimePlayScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id]) => id)
  );

  const likedIdSet = new Set(likedSongs.map(s => s.id).filter(Boolean));
  const excludeSet = new Set<string>(getAutoExcludedIds());

  // Never keep a liked song auto-excluded by stale fast skips
  for (const likedId of likedIdSet) {
    excludeSet.delete(likedId);
  }

  for (const [songId, count48h] of playsLast48h.entries()) {
    if (count48h >= 4 && !top3AllTimeIds.has(songId)) {
      excludeSet.add(songId);
    }
  }

  const excludeIds = Array.from(excludeSet).sort();

  // 5. Build ranked artists -> topArtists (top 8), midArtists (occasionally listened), and releaseArtists (liked/followed/top)
  const rankedArtists: Array<TasteArtistSeed & { score: number }> = Array.from(artistScores.values())
    .filter(a => a.name && a.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map(a => ({
      id: a.id || a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: a.name,
      source: a.source,
      score: Math.round(a.score * 100) / 100,
      ...(a.image ? { image: a.image } : {}),
      ...(a.language ? { language: a.language } : {}),
    }));

  const topArtists = rankedArtists.slice(0, 8);
  const midArtists: TasteArtistSeed[] = rankedArtists
    .slice(5, 16)
    .slice(0, 8)
    .map(({ score: _score, ...rest }) => rest);

  // Release artists: union of followed + liked-song primary artists + top played artists
  const releaseArtistSeen = new Set<string>();
  const releaseArtists: TasteArtistSeed[] = [];
  const pushReleaseArtist = (artist: TasteArtistSeed) => {
    const cleanName = decodeHtml(artist.name || '').trim();
    if (!cleanName) return;
    const key = cleanName.toLowerCase();
    if (releaseArtistSeen.has(key) || releaseArtists.length >= 8) return;
    releaseArtistSeen.add(key);
    releaseArtists.push({
      id: artist.id || key.replace(/[^a-z0-9]+/g, '-'),
      name: cleanName,
      source: artist.source || 'jiosaavn',
      ...(artist.image ? { image: artist.image } : {}),
      ...(artist.language ? { language: artist.language } : {}),
    });
  };
  for (const fa of followedArtists) {
    pushReleaseArtist({
      id: fa.id,
      name: fa.name,
      source: fa.source || 'jiosaavn',
      image: fa.image || fa.image_url,
      language: artistLangMap.get((fa.name || '').toLowerCase()),
    });
  }
  for (const ls of likedSongs) {
    const firstArtist = splitArtists(ls.artist)[0];
    if (!firstArtist) continue;
    pushReleaseArtist({
      id: ls.artistId || firstArtist.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: firstArtist,
      source: ls.source || 'jiosaavn',
      language: normalizeLanguage(ls.language) || artistLangMap.get(firstArtist.toLowerCase()),
    });
  }
  for (const ta of topArtists) {
    pushReleaseArtist(ta);
  }

  const heardIds = Array.from(heardRecencyById.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_HEARD_ENTRIES)
    .map(([id]) => id);
  const heardKeys = Array.from(heardRecencyByKey.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_HEARD_ENTRIES)
    .map(([key]) => key);

  // 6. Build topLanguages (top 1-3 normalized lowercase languages backed by positive signals)
  const topLanguages = Array.from(languageScores.entries())
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([lang]) => lang);

  // 7. Build seedTracks (top 8 safe non-excluded tracks, balancing 11-char YT/YTMusic IDs when present)
  const eligibleTracks = Array.from(trackScores.values())
    .filter(t => t.id && t.title && t.score > 0 && !excludeSet.has(t.id))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const ytCandidates = eligibleTracks.filter(t => isYouTubeCandidate(t.id, t.source));
  const otherCandidates = eligibleTracks.filter(t => !isYouTubeCandidate(t.id, t.source));

  const chosenTracks: typeof eligibleTracks = [];
  if (ytCandidates.length > 0 && otherCandidates.length > 0) {
    let yi = 0;
    let oi = 0;
    while (chosenTracks.length < 8 && (yi < ytCandidates.length || oi < otherCandidates.length)) {
      if (yi < ytCandidates.length && chosenTracks.length < 8) {
        chosenTracks.push(ytCandidates[yi++]);
      }
      if (oi < otherCandidates.length && chosenTracks.length < 8) {
        chosenTracks.push(otherCandidates[oi++]);
      }
    }
  } else {
    chosenTracks.push(...eligibleTracks.slice(0, 8));
  }

  const seedTracks: TasteTrackSeed[] = chosenTracks.map(t => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    source: t.source,
    ...(t.language ? { language: t.language } : {}),
  }));

  const totalPlays = events.length + recentSongs.length;

  const canonicalHashInput = JSON.stringify({
    a: topArtists.map(a => a.name.toLowerCase()),
    m: midArtists.map(a => a.name.toLowerCase()),
    r: releaseArtists.map(a => a.name.toLowerCase()),
    l: topLanguages,
    t: seedTracks.map(t => t.id),
    s: starterArtists.map(a => a.name.toLowerCase()),
    e: excludeIds,
    tod: timeOfDay,
    slot: rotationSlot,
    day: dailyDateKey,
  });

  return {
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
    timeOfDayPlays,
    rotationSlot,
    dailyDateKey,
    totalPlays,
    profileHash: hashProfileString(canonicalHashInput),
  };
}
