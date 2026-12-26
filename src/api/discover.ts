import axios from 'axios';
import { apiClient } from '@/lib/apiConfig';
import { sanitizePlaylist } from '@/api/jiosaavn';
import { auth } from '@/lib/firebase';
import type {
  DiscoverHomeResponse,
  Playlist,
  RawPlaylistInput,
  TasteProfile,
} from '@/types/media';

const DISCOVER_HOME_CACHE_KEY = 'lucid_discover_home_cache_v1';
const DISCOVER_CHARTS_CACHE_KEY = 'lucid_discover_charts_cache_v1';
const DISCOVER_ROTATION_HISTORY_KEY = 'lucid_discover_rotation_history_v1';
const MAX_CACHED_CHARTS = 20;

interface DiscoverRotationHistory {
  recentArtists: string[];
  recentGenres: string[];
}

function getActiveUserKey(explicitUserId?: string): string {
  const raw = explicitUserId ?? auth.currentUser?.uid ?? 'guest';
  const clean = String(raw).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean || 'guest';
}

function getRotationHistoryKey(userKey: string): string {
  return `${DISCOVER_ROTATION_HISTORY_KEY}:${userKey}`;
}

function getScheduleKey(userKey: string): string {
  return `${DISCOVER_SCHEDULE_KEY}:${userKey}`;
}

function readRotationHistory(userKey: string): DiscoverRotationHistory {
  const raw = safeReadStorage(getRotationHistoryKey(userKey));
  if (!raw) return { recentArtists: [], recentGenres: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<DiscoverRotationHistory>;
    return {
      recentArtists: Array.isArray(parsed.recentArtists)
        ? parsed.recentArtists.filter((x): x is string => typeof x === 'string').slice(-2)
        : [],
      recentGenres: Array.isArray(parsed.recentGenres)
        ? parsed.recentGenres.filter((x): x is string => typeof x === 'string').slice(-2)
        : [],
    };
  } catch {
    return { recentArtists: [], recentGenres: [] };
  }
}

function writeRotationHistory(userKey: string, history: DiscoverRotationHistory): void {
  safeWriteStorage(
    getRotationHistoryKey(userKey),
    JSON.stringify({
      recentArtists: history.recentArtists.slice(-2),
      recentGenres: history.recentGenres.slice(-2),
    })
  );
}

interface DiscoverHomeCacheEntry {
  hash: string;
  data: DiscoverHomeResponse;
}

interface DiscoverChartCacheEntry {
  data: Playlist;
  cachedAt: number;
}

type DiscoverChartsCacheMap = Record<string, DiscoverChartCacheEntry>;

let inMemoryHomeCache: DiscoverHomeCacheEntry | null = null;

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
    // ignore storage quota / privacy mode errors
  }
}

function sanitizeDiscoverHomeResponse(raw: DiscoverHomeResponse): DiscoverHomeResponse {
  return {
    madeForYouCharts: Array.isArray(raw.madeForYouCharts)
      ? raw.madeForYouCharts.map(sanitizePlaylist)
      : [],
    trendingCharts: Array.isArray(raw.trendingCharts)
      ? raw.trendingCharts.map(sanitizePlaylist)
      : [],
    isColdStart: Boolean(raw.isColdStart),
    languages: Array.isArray(raw.languages)
      ? raw.languages.filter((l): l is string => typeof l === 'string')
      : [],
    topGenres: Array.isArray(raw.topGenres)
      ? raw.topGenres.filter((g): g is string => typeof g === 'string')
      : [],
    selectedArtist: typeof raw.selectedArtist === 'string' ? raw.selectedArtist : undefined,
    selectedGenre: typeof raw.selectedGenre === 'string' ? raw.selectedGenre : undefined,
    recentArtists: Array.isArray(raw.recentArtists)
      ? raw.recentArtists.filter((a): a is string => typeof a === 'string').slice(-2)
      : undefined,
    recentGenres: Array.isArray(raw.recentGenres)
      ? raw.recentGenres.filter((g): g is string => typeof g === 'string').slice(-2)
      : undefined,
    timeOfDay: raw.timeOfDay,
    dailyDateKey: typeof raw.dailyDateKey === 'string' ? raw.dailyDateKey : undefined,
    nonDailyGeneratedAt:
      typeof raw.nonDailyGeneratedAt === 'number' && Number.isFinite(raw.nonDailyGeneratedAt)
        ? raw.nonDailyGeneratedAt
        : undefined,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : new Date().toISOString(),
  };
}

function readStoredHomeCache(): DiscoverHomeCacheEntry | null {
  const raw = safeReadStorage(DISCOVER_HOME_CACHE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DiscoverHomeCacheEntry>;
    if (parsed && typeof parsed === 'object' && parsed.data && typeof parsed.hash === 'string') {
      return { hash: parsed.hash, data: parsed.data };
    }
    return null;
  } catch {
    return null;
  }
}

function writeHomeCache(entry: DiscoverHomeCacheEntry): void {
  inMemoryHomeCache = entry;
  safeWriteStorage(DISCOVER_HOME_CACHE_KEY, JSON.stringify(entry));
}

function readChartsCache(): DiscoverChartsCacheMap {
  const raw = safeReadStorage(DISCOVER_CHARTS_CACHE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as DiscoverChartsCacheMap;
  } catch {
    return {};
  }
}

function writeChartToCache(id: string, playlist: Playlist): void {
  const map = readChartsCache();
  map[id] = {
    data: playlist,
    cachedAt: Date.now(),
  };

  const entries = Object.entries(map);
  if (entries.length > MAX_CACHED_CHARTS) {
    entries.sort((a, b) => (b[1]?.cachedAt || 0) - (a[1]?.cachedAt || 0));
    const pruned: DiscoverChartsCacheMap = {};
    for (const [key, val] of entries.slice(0, MAX_CACHED_CHARTS)) {
      pruned[key] = val;
    }
    safeWriteStorage(DISCOVER_CHARTS_CACHE_KEY, JSON.stringify(pruned));
    return;
  }

  safeWriteStorage(DISCOVER_CHARTS_CACHE_KEY, JSON.stringify(map));
}

const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
const DISCOVER_SCHEDULE_KEY = 'lucid_discover_schedule_v2';

export interface PersistedDiscoverSchedule {
  data: DiscoverHomeResponse;
  dailyDateKey: string;
  nonDailyGeneratedAt: number;
}

function getTodayLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function readDiscoverSchedule(explicitUserId?: string): PersistedDiscoverSchedule | null {
  const userKey = getActiveUserKey(explicitUserId);
  const raw = safeReadStorage(getScheduleKey(userKey));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedDiscoverSchedule>;
    if (
      parsed &&
      parsed.data &&
      Array.isArray(parsed.data.madeForYouCharts) &&
      typeof parsed.dailyDateKey === 'string' &&
      typeof parsed.nonDailyGeneratedAt === 'number'
    ) {
      return {
        data: parsed.data,
        dailyDateKey: parsed.dailyDateKey,
        nonDailyGeneratedAt: parsed.nonDailyGeneratedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeDiscoverSchedule(userKey: string, schedule: PersistedDiscoverSchedule): void {
  safeWriteStorage(getScheduleKey(userKey), JSON.stringify(schedule));
}

export function clearDiscoverSchedule(explicitUserId?: string): void {
  const userKey = getActiveUserKey(explicitUserId);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(getScheduleKey(userKey));
      localStorage.removeItem(DISCOVER_HOME_CACHE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  inMemoryHomeCache = null;
}

export function getDiscoverRefreshNeed(
  todayKey: string = getTodayLocalDateKey(),
  explicitUserId?: string
): {
  needsDaily: boolean;
  needsNonDaily: boolean;
  schedule: PersistedDiscoverSchedule | null;
} {
  const schedule = readDiscoverSchedule(explicitUserId);
  if (!schedule || schedule.data.isColdStart || schedule.data.madeForYouCharts.length === 0) {
    return { needsDaily: true, needsNonDaily: true, schedule };
  }
  const needsDaily = schedule.dailyDateKey !== todayKey;
  const needsNonDaily = Date.now() - schedule.nonDailyGeneratedAt >= FOUR_HOURS_MS;
  return { needsDaily, needsNonDaily, schedule };
}

export function getCachedDiscoverHome(
  profileHash?: string,
  explicitUserId?: string
): DiscoverHomeResponse | null {
  const schedule = readDiscoverSchedule(explicitUserId);
  if (schedule?.data && schedule.data.madeForYouCharts.length > 0) {
    return schedule.data;
  }
  if (!profileHash) return null;
  if (inMemoryHomeCache?.hash === profileHash) {
    return inMemoryHomeCache.data;
  }
  const stored = readStoredHomeCache();
  if (stored?.hash === profileHash && stored.data) {
    inMemoryHomeCache = stored;
    return stored.data;
  }
  return null;
}

export function isDiscoverRouteMissingError(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 404;
}

export interface DiscoverHomeRequestOptions {
  userId?: string;
  rotationNonce?: string;
  lastArtist?: string;
  lastGenre?: string;
}

export async function fetchDiscoverHome(
  profile: TasteProfile,
  forceRefresh = false,
  options: DiscoverHomeRequestOptions = {}
): Promise<DiscoverHomeResponse> {
  const userKey = getActiveUserKey(options.userId);
  const todayKey = profile.dailyDateKey || getTodayLocalDateKey();
  const { needsDaily, needsNonDaily, schedule } = getDiscoverRefreshNeed(todayKey, userKey);

  // Never hit the network on browser reload / tab switch if both clocks are still fresh for THIS user
  if (!forceRefresh && schedule && !needsDaily && !needsNonDaily) {
    return schedule.data;
  }

  const requestDaily = needsDaily;
  const requestNonDaily = forceRefresh || needsNonDaily;
  const history = readRotationHistory(userKey);

  try {
    const { data } = await apiClient.post<DiscoverHomeResponse>('/discover/home', {
      userId: userKey,
      profile,
      forceRefresh,
      refreshDailyMix: requestDaily,
      refreshNonDaily: requestNonDaily,
      recentArtists: history.recentArtists,
      recentGenres: history.recentGenres,
      ...(options.rotationNonce ? { rotationNonce: options.rotationNonce } : {}),
      ...(options.lastArtist ? { lastArtist: options.lastArtist } : {}),
      ...(options.lastGenre ? { lastGenre: options.lastGenre } : {}),
    });
    const sanitized = sanitizeDiscoverHomeResponse(data);
    if (sanitized.recentArtists?.length || sanitized.recentGenres?.length) {
      writeRotationHistory(userKey, {
        recentArtists: sanitized.recentArtists || history.recentArtists,
        recentGenres: sanitized.recentGenres || history.recentGenres,
      });
    }

    const nextDailyDateKey = sanitized.dailyDateKey || todayKey;
    const nextNonDailyGeneratedAt = requestNonDaily
      ? sanitized.nonDailyGeneratedAt || Date.now()
      : schedule?.nonDailyGeneratedAt || sanitized.nonDailyGeneratedAt || Date.now();

    if (!sanitized.isColdStart && sanitized.madeForYouCharts.length > 0) {
      writeDiscoverSchedule(userKey, {
        data: {
          ...sanitized,
          dailyDateKey: nextDailyDateKey,
          nonDailyGeneratedAt: nextNonDailyGeneratedAt,
        },
        dailyDateKey: nextDailyDateKey,
        nonDailyGeneratedAt: nextNonDailyGeneratedAt,
      });
    }
    writeHomeCache({ hash: profile.profileHash, data: sanitized });
    return sanitized;
  } catch (err) {
    if (!forceRefresh && !isDiscoverRouteMissingError(err)) {
      if (schedule?.data) {
        return schedule.data;
      }
      const cached = getCachedDiscoverHome(profile.profileHash, userKey);
      if (cached) {
        return cached;
      }
    }
    throw err;
  }
}

export async function fetchDiscoverChart(id: string): Promise<Playlist> {
  const cachedCharts = readChartsCache();
  const cachedEntry = cachedCharts[id];

  try {
    const { data } = await apiClient.get<RawPlaylistInput>(
      `/discover/chart/${encodeURIComponent(id)}`
    );
    const playlist = sanitizePlaylist(data);
    writeChartToCache(id, playlist);
    return playlist;
  } catch (err) {
    if (cachedEntry?.data) {
      return cachedEntry.data;
    }
    throw err;
  }
}
