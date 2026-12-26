import { apiClient } from '@/lib/apiConfig';
import { decodeHtml } from '@/utils/text';
import type {
  Song,
  Album,
  Artist,
  Playlist,
  MediaSource,
  RawImageValue,
  RawSongInput,
  RawAlbumInput,
  RawArtistInput,
  RawPlaylistInput,
} from '@/types/media';

export type { Song, Album, Artist, Playlist, MediaSource };

export interface SearchResults {
  songs: Song[];
  albums: Album[];
  artists: Artist[];
  playlists?: Playlist[];
}

export interface HomeDataResponse {
  trending: Song[];
  playlists: Playlist[];
  albums: Album[];
  charts: Playlist[];
  modules?: {
    new_releases?: { data?: Album[] };
    top_playlists?: { data?: Playlist[] };
    [key: string]: { data?: Array<Album | Playlist | Song> } | undefined;
  };
}

function extractImageString(val?: RawImageValue): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    const last = val[val.length - 1];
    return last?.url || last?.link || val[0]?.url || val[0]?.link || '';
  }
  return val.url || val.link || '';
}

function toMediaSource(source?: string): MediaSource {
  if (source === 'youtube' || source === 'ytmusic' || source === 'jiosaavn') {
    return source;
  }
  return 'jiosaavn';
}

export function sanitizeSong(song: Song | RawSongInput): Song {
  if (!song) {
    return {
      id: '',
      source: 'jiosaavn',
      title: '',
      artist: '',
      album: '',
      albumArt: '',
      duration: 0,
    };
  }
  const raw = song as RawSongInput;
  return {
    ...(song as Song),
    id: String(raw.id ?? ''),
    source: toMediaSource(raw.source),
    title: decodeHtml(raw.title || raw.song || raw.name || ''),
    artist: decodeHtml(raw.artist || raw.channelTitle || raw.author || ''),
    album: decodeHtml(raw.album || ''),
    albumArt: raw.albumArt || raw.image || raw.thumbnail || '',
    duration: Number(raw.duration) || 0,
  };
}

function parseNormalizedCount(rawCount: unknown, songsLength?: number): number | undefined {
  if (rawCount !== undefined && rawCount !== null && rawCount !== '') {
    const parsed = Number(rawCount);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (typeof songsLength === 'number' && songsLength >= 0) {
    return songsLength;
  }
  return undefined;
}

export function sanitizeAlbum(album: Album | RawAlbumInput): Album {
  if (!album) {
    return { id: '', name: '', artist: '', coverArt: '' };
  }
  const raw = album as RawAlbumInput;
  const cover = raw.coverArt || extractImageString(raw.image) || extractImageString(raw.thumbnail);
  const songs = raw.songs ? raw.songs.map(sanitizeSong) : undefined;
  return {
    ...(album as Album),
    id: String(raw.id ?? ''),
    name: decodeHtml(raw.name || raw.title || ''),
    title: raw.title ? decodeHtml(raw.title) : undefined,
    artist: decodeHtml(raw.artist || raw.subtitle || raw.artists?.primary?.[0]?.name || ''),
    coverArt: cover,
    image: cover || undefined,
    year: raw.year !== undefined ? String(raw.year) : undefined,
    songCount: parseNormalizedCount(raw.songCount, songs?.length),
    songs,
  };
}

export function sanitizePlaylist(playlist: Playlist | RawPlaylistInput): Playlist {
  if (!playlist) {
    return { id: '', name: '' };
  }
  const raw = playlist as RawPlaylistInput;
  const cover = raw.coverArt || extractImageString(raw.image) || extractImageString(raw.thumbnail);
  const songs = raw.songs ? raw.songs.map(sanitizeSong) : undefined;
  return {
    ...(playlist as Playlist),
    id: String(raw.id ?? ''),
    name: decodeHtml(raw.name || raw.title || ''),
    title: raw.title ? decodeHtml(raw.title) : undefined,
    subtitle: raw.subtitle ? decodeHtml(raw.subtitle) : undefined,
    description: raw.description ? decodeHtml(raw.description) : undefined,
    coverArt: cover,
    image: cover || undefined,
    songCount: parseNormalizedCount(raw.songCount, songs?.length),
    songs,
  };
}

export function sanitizeArtist(artist: Artist | RawArtistInput): Artist {
  if (!artist) {
    return { id: '', name: '', image: '' };
  }
  const raw = artist as RawArtistInput;
  const image = extractImageString(raw.image) || raw.image_url || extractImageString(raw.thumbnail);
  const topSongsRaw = raw.topSongs || raw.songs;
  const topAlbumsRaw = raw.topAlbums || raw.albums;
  return {
    ...(artist as Artist),
    id: String(raw.id ?? ''),
    name: decodeHtml(raw.name || raw.title || ''),
    image,
    bio: raw.bio ? decodeHtml(raw.bio) : undefined,
    topSongs: topSongsRaw ? topSongsRaw.map(sanitizeSong) : undefined,
    topAlbums: topAlbumsRaw ? topAlbumsRaw.map(sanitizeAlbum) : undefined,
  };
}

// Search across all types
export const searchAll = async (q: string, signal?: AbortSignal): Promise<SearchResults> => {
  const { data } = await apiClient.get<{
    songs?: RawSongInput[];
    albums?: RawAlbumInput[];
    artists?: RawArtistInput[];
    playlists?: RawPlaylistInput[];
  }>('/jiosaavn/search', { params: { q, type: 'all' }, signal });
  return {
    songs: (data.songs || []).map(sanitizeSong),
    albums: (data.albums || []).map(sanitizeAlbum),
    artists: (data.artists || []).map(sanitizeArtist),
    playlists: (data.playlists || []).map(sanitizePlaylist),
  };
};

export const searchSongs = async (
  q: string,
  page = 1,
  signal?: AbortSignal
): Promise<{ songs: Song[]; total: number }> => {
  const { data } = await apiClient.get<{ songs?: RawSongInput[]; total?: number }>(
    '/jiosaavn/search',
    { params: { q, type: 'songs', page }, signal }
  );
  return {
    songs: (data.songs || []).map(sanitizeSong),
    total: data.total ?? 0,
  };
};

export const searchAlbums = async (
  q: string,
  signal?: AbortSignal
): Promise<{ albums: Album[] }> => {
  const { data } = await apiClient.get<{ albums?: RawAlbumInput[] }>('/jiosaavn/search', {
    params: { q, type: 'albums' },
    signal,
  });
  return {
    albums: (data.albums || []).map(sanitizeAlbum),
  };
};

export const searchArtists = async (
  q: string,
  signal?: AbortSignal
): Promise<{ artists: Artist[] }> => {
  const { data } = await apiClient.get<{ artists?: RawArtistInput[] }>('/jiosaavn/search', {
    params: { q, type: 'artists' },
    signal,
  });
  return {
    artists: (data.artists || []).map(sanitizeArtist),
  };
};

// Song details
export const getSong = async (id: string): Promise<Song> => {
  const { data } = await apiClient.get<RawSongInput>(`/jiosaavn/song/${id}`);
  return sanitizeSong(data);
};

// Album details
export const getAlbum = async (id: string): Promise<Album> => {
  const { data } = await apiClient.get<RawAlbumInput>(`/jiosaavn/album/${id}`);
  return sanitizeAlbum(data);
};

// Artist details
export const getArtist = async (id: string): Promise<Artist> => {
  const { data } = await apiClient.get<RawArtistInput>(`/jiosaavn/artist/${id}`);
  return sanitizeArtist(data);
};

// Homepage data
function normalizeLanguageParams(languages?: unknown): { languages: string } | undefined {
  if (!Array.isArray(languages)) return undefined;
  const cleaned = languages
    .filter((l): l is string => typeof l === 'string')
    .map(l => l.trim().toLowerCase())
    .filter(Boolean);
  return cleaned.length ? { languages: cleaned.join(',') } : undefined;
}

export function getHomeData(languages?: string[]): Promise<HomeDataResponse>;
export function getHomeData(ctx: unknown): Promise<HomeDataResponse>;
export async function getHomeData(languages?: string[] | unknown): Promise<HomeDataResponse> {
  const { data } = await apiClient.get<{
    trending?: RawSongInput[];
    playlists?: RawPlaylistInput[];
    albums?: RawAlbumInput[];
    charts?: RawPlaylistInput[];
    modules?: HomeDataResponse['modules'];
  }>('/jiosaavn/home', {
    params: normalizeLanguageParams(languages),
  });
  return {
    trending: (data.trending || []).map(sanitizeSong),
    playlists: (data.playlists || []).map(sanitizePlaylist),
    albums: (data.albums || []).map(sanitizeAlbum),
    charts: (data.charts || []).map(sanitizePlaylist),
    modules: data.modules,
  };
}

// Trending
export function getTrending(languages?: string[]): Promise<Song[]>;
export function getTrending(ctx: unknown): Promise<Song[]>;
export async function getTrending(languages?: string[] | unknown): Promise<Song[]> {
  const { data } = await apiClient.get<RawSongInput[]>('/jiosaavn/trending', {
    params: normalizeLanguageParams(languages),
  });
  return (data || []).map(sanitizeSong);
}

// Playlist
export const getPlaylist = async (id: string): Promise<Playlist> => {
  const { data } = await apiClient.get<RawPlaylistInput>(`/jiosaavn/playlist/${id}`);
  return sanitizePlaylist(data);
};
