import axios from 'axios';
import { apiClient } from '@/lib/apiConfig';
import { sanitizePlaylist } from '@/api/jiosaavn';
import type {
  DiscoverHomeResponse,
  Playlist,
  RawPlaylistInput,
  TasteProfile,
} from '@/types/media';

const DISCOVER_HOME_CACHE_KEY = 'lucid_discover_home_cache_v1';
const DISCOVER_CHARTS_CACHE_KEY = 'lucid_discover_charts_cache_v1';
const MAX_CACHED_CHARTS = 20;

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

export function getCachedDiscoverHome(profileHash?: string): DiscoverHomeResponse | null {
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

export async function fetchDiscoverHome(
  profile: TasteProfile,
  forceRefresh = false
): Promise<DiscoverHomeResponse> {
  try {
    const { data } = await apiClient.post<DiscoverHomeResponse>('/discover/home', {
      profile,
      forceRefresh,
    });
    const sanitized = sanitizeDiscoverHomeResponse(data);
    writeHomeCache({ hash: profile.profileHash, data: sanitized });
    return sanitized;
  } catch (err) {
    if (!forceRefresh && !isDiscoverRouteMissingError(err)) {
      const cached = getCachedDiscoverHome(profile.profileHash);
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
