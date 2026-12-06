import axios from 'axios';
import { decodeHtml } from '@/utils/text';

const api = axios.create({ baseURL: 'http://localhost:3001/api' });

function normalizeUrl(url: any): string {
  if (!url || typeof url !== 'string') return '';
  url = url.trim();
  if (url.startsWith('//')) return `https:${url}`;
  return url;
}

function normalizeSong(s: any): any {
  return {
    ...s,
    source: 'ytmusic' as const,
    albumArt: normalizeUrl(s.albumArt || s.thumbnail),
    title: decodeHtml(s.title || ''),
    artist: decodeHtml(s.artist || ''),
    album: decodeHtml(s.album || ''),
  };
}

function normalizeAlbum(a: any): any {
  const art = normalizeUrl(a.coverArt || a.image || a.thumbnail || a.albumArt);
  return {
    ...a,
    source: 'ytmusic',
    image: art,
    coverArt: art,
    title: decodeHtml(a.title || a.name || ''),
    name: decodeHtml(a.name || a.title || ''),
    artist: decodeHtml(a.artist || a.artistName || ''),
  };
}

function normalizeArtist(a: any): any {
  return {
    ...a,
    source: 'ytmusic',
    image: normalizeUrl(a.image || a.thumbnail || a.avatar),
    name: decodeHtml(a.name || a.title || ''),
    title: decodeHtml(a.title || a.name || ''),
  };
}

function normalizePlaylist(p: any): any {
  return {
    ...p,
    source: 'ytmusic',
    image: normalizeUrl(p.image || p.thumbnail),
    title: decodeHtml(p.title || p.name || ''),
    name: decodeHtml(p.name || p.title || ''),
  };
}

export interface YTMusicSearchResult {
  songs: any[];
  albums: any[];
  artists: any[];
  playlists: any[];
}

export const searchYTMusic = async (
  q: string,
  type: 'songs' | 'albums' | 'artists' | 'playlists' | 'all' = 'all',
  signal?: AbortSignal
): Promise<YTMusicSearchResult> => {
  try {
    const { data } = await api.get('/ytmusic/search', { params: { q, type }, signal });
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

export const getYTMusicAlbum = async (id: string): Promise<any> => {
  const { data } = await api.get(`/ytmusic/album/${encodeURIComponent(id)}`);
  return {
    ...normalizeAlbum(data),
    songs: (data.songs || []).map(normalizeSong),
  };
};

export const getYTMusicArtist = async (id: string): Promise<any> => {
  const { data } = await api.get(`/ytmusic/artist/${encodeURIComponent(id)}`);
  const albums = (data.albums || data.topAlbums || []).map(normalizeAlbum);
  return {
    ...normalizeArtist(data),
    topSongs: (data.topSongs || data.songs || []).map(normalizeSong),
    albums,
    topAlbums: albums,
  };
};

export const getYTMusicPlaylist = async (id: string): Promise<any> => {
  const { data } = await api.get(`/ytmusic/playlist/${encodeURIComponent(id)}`);
  return {
    ...normalizePlaylist(data),
    songs: (data.songs || []).map(normalizeSong),
  };
};

export const getYTMusicSuggestions = async (q: string): Promise<string[]> => {
  try {
    const { data } = await api.get('/ytmusic/suggestions', { params: { q } });
    return data.suggestions || [];
  } catch {
    return [];
  }
};

export const getYTMusicHome = async (): Promise<{ songs: any[] }> => {
  try {
    const { data } = await api.get('/ytmusic/home');
    return { songs: (data.songs || []).map(normalizeSong) };
  } catch {
    return { songs: [] };
  }
};
