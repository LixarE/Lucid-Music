import { apiClient } from '@/lib/apiConfig';
import { decodeHtml } from '@/utils/text';
import type {
  Song,
  Album,
  Artist,
  Playlist,
  YTMusicSearchResult,
  RawImageValue,
  RawSongInput,
  RawAlbumInput,
  RawArtistInput,
  RawPlaylistInput,
} from '@/types/media';

export type { YTMusicSearchResult };

function normalizeUrl(url?: RawImageValue | null): string {
  if (!url) return '';
  let resolved = '';
  if (typeof url === 'string') {
    resolved = url;
  } else if (Array.isArray(url)) {
    resolved = url[url.length - 1]?.url || url[0]?.url || '';
  } else {
    resolved = url.url || url.link || '';
  }
  resolved = resolved.trim();
  if (resolved.startsWith('//')) return `https:${resolved}`;
  return resolved;
}

function normalizeSong(s: RawSongInput): Song {
  return {
    ...(s as Partial<Song>),
    id: String(s.id ?? ''),
    source: 'ytmusic',
    albumArt: normalizeUrl(s.albumArt || s.thumbnail || s.image),
    title: decodeHtml(s.title || s.name || ''),
    artist: decodeHtml(s.artist || s.channelTitle || ''),
    album: decodeHtml(s.album || ''),
    duration: Number(s.duration) || 0,
  };
}

function normalizeAlbum(a: RawAlbumInput): Album {
  const art = normalizeUrl(a.coverArt || a.image || a.thumbnail || a.albumArt);
  const title = decodeHtml(a.title || a.name || '');
  return {
    ...(a as Partial<Album>),
    id: String(a.id ?? ''),
    source: 'ytmusic',
    image: art,
    coverArt: art,
    title,
    name: decodeHtml(a.name || a.title || ''),
    artist: decodeHtml(a.artist || a.artistName || ''),
    year: a.year !== undefined ? String(a.year) : undefined,
    songs: a.songs ? a.songs.map(normalizeSong) : undefined,
  };
}

function normalizeArtist(a: RawArtistInput): Artist {
  const image = normalizeUrl(a.image || a.thumbnail || a.avatar);
  const albums = (a.albums || a.topAlbums || []).map(normalizeAlbum);
  const topSongsRaw = a.topSongs || a.songs;
  return {
    ...(a as Partial<Artist>),
    id: String(a.id ?? ''),
    source: 'ytmusic',
    image,
    name: decodeHtml(a.name || a.title || ''),
    title: decodeHtml(a.title || a.name || ''),
    topSongs: topSongsRaw ? topSongsRaw.map(normalizeSong) : undefined,
    albums,
    topAlbums: albums,
  };
}

function normalizePlaylist(p: RawPlaylistInput): Playlist {
  const image = normalizeUrl(p.image || p.thumbnail || p.coverArt);
  const title = decodeHtml(p.title || p.name || '');
  return {
    ...(p as Partial<Playlist>),
    id: String(p.id ?? ''),
    source: 'ytmusic',
    image,
    coverArt: p.coverArt || image,
    title,
    name: decodeHtml(p.name || p.title || ''),
    songs: p.songs ? p.songs.map(normalizeSong) : undefined,
  };
}

export const searchYTMusic = async (
  q: string,
  type: 'songs' | 'albums' | 'artists' | 'playlists' | 'all' = 'all',
  signal?: AbortSignal
): Promise<YTMusicSearchResult> => {
  try {
    const { data } = await apiClient.get<{
      songs?: RawSongInput[];
      albums?: RawAlbumInput[];
      artists?: RawArtistInput[];
      playlists?: RawPlaylistInput[];
    }>('/ytmusic/search', { params: { q, type }, signal });
    return {
      songs: (data.songs || []).map(normalizeSong),
      albums: (data.albums || []).map(normalizeAlbum),
      artists: (data.artists || []).map(normalizeArtist),
      playlists: (data.playlists || []).map(normalizePlaylist),
    };
  } catch {
    return { songs: [], albums: [], artists: [], playlists: [] };
  }
};

export const getYTMusicAlbum = async (id: string): Promise<Album> => {
  const { data } = await apiClient.get<RawAlbumInput>(`/ytmusic/album/${encodeURIComponent(id)}`);
  return {
    ...normalizeAlbum(data),
    songs: (data.songs || []).map(normalizeSong),
  };
};

export const getYTMusicArtist = async (id: string): Promise<Artist> => {
  const { data } = await apiClient.get<RawArtistInput>(`/ytmusic/artist/${encodeURIComponent(id)}`);
  const normalized = normalizeArtist(data);
  const albums = (data.albums || data.topAlbums || []).map(normalizeAlbum);
  return {
    ...normalized,
    topSongs: (data.topSongs || data.songs || []).map(normalizeSong),
    albums,
    topAlbums: albums,
  };
};

export const getYTMusicPlaylist = async (id: string): Promise<Playlist> => {
  const { data } = await apiClient.get<RawPlaylistInput>(`/ytmusic/playlist/${encodeURIComponent(id)}`);
  return {
    ...normalizePlaylist(data),
    songs: (data.songs || []).map(normalizeSong),
  };
};

export const getYTMusicSuggestions = async (q: string): Promise<string[]> => {
  try {
    const { data } = await apiClient.get<{ suggestions?: string[] }>('/ytmusic/suggestions', {
      params: { q },
    });
    return data.suggestions || [];
  } catch {
    return [];
  }
};

export const getYTMusicHome = async (): Promise<{ songs: Song[] }> => {
  try {
    const { data } = await apiClient.get<{ songs?: RawSongInput[] }>('/ytmusic/home');
    return { songs: (data.songs || []).map(normalizeSong) };
  } catch {
    return { songs: [] };
  }
};
