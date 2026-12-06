import axios from 'axios';
import { decodeHtml } from '@/utils/text';

const api = axios.create({ baseURL: 'http://localhost:3001/api' });

export interface Song {
  id: string;
  source: 'jiosaavn' | 'youtube' | 'ytmusic';
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  duration: number;
  streamUrl?: string;
  language?: string;
  year?: string;
  type?: string;
  albumId?: string;
}

export interface Album {
  id: string;
  name: string;
  artist: string;
  coverArt: string;
  year?: string;
  songCount?: number;
  songs?: Song[];
}

export interface Artist {
  id: string;
  name: string;
  image: string;
  followerCount?: number;
  bio?: string;
  topSongs?: Song[];
  topAlbums?: Album[];
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  coverArt?: string;
  songCount?: number;
  songs?: Song[];
}

export interface SearchResults {
  songs: Song[];
  albums: Album[];
  artists: Artist[];
  playlists?: Playlist[];
}

export function sanitizeSong(song: Song): Song {
  if (!song) return song;
  return {
    ...song,
    title: decodeHtml(song.title),
    artist: decodeHtml(song.artist),
    album: decodeHtml(song.album),
  };
}

export function sanitizeAlbum(album: any): Album {
  if (!album) return album;
  return {
    ...album,
    name: decodeHtml(album.name || album.title || ''),
    artist: decodeHtml(album.artist || album.subtitle || ''),
    coverArt: album.coverArt || album.image || '',
    songs: album.songs ? album.songs.map(sanitizeSong) : undefined,
  };
}

export function sanitizePlaylist(playlist: any): Playlist {
  if (!playlist) return playlist;
  return {
    ...playlist,
    name: decodeHtml(playlist.name || playlist.title || ''),
    description: playlist.description ? decodeHtml(playlist.description) : undefined,
    coverArt: playlist.coverArt || playlist.image || '',
    songs: playlist.songs ? playlist.songs.map(sanitizeSong) : undefined,
  };
}

export function sanitizeArtist(artist: any): Artist {
  if (!artist) return artist;
  return {
    ...artist,
    name: decodeHtml(artist.name || artist.title || ''),
    bio: artist.bio ? decodeHtml(artist.bio) : undefined,
    topSongs: artist.topSongs ? artist.topSongs.map(sanitizeSong) : undefined,
    topAlbums: artist.topAlbums ? artist.topAlbums.map(sanitizeAlbum) : undefined,
  };
}

// Search across all types
export const searchAll = async (q: string, signal?: AbortSignal): Promise<SearchResults> => {
  const { data } = await api.get('/jiosaavn/search', { params: { q, type: 'all' }, signal });
  return {
    songs: (data.songs || []).map(sanitizeSong),
    albums: (data.albums || []).map(sanitizeAlbum),
    artists: (data.artists || []).map(sanitizeArtist),
    playlists: (data.playlists || []).map(sanitizePlaylist),
  };
};

export const searchSongs = async (q: string, page = 1, signal?: AbortSignal): Promise<{ songs: Song[]; total: number }> => {
  const { data } = await api.get('/jiosaavn/search', { params: { q, type: 'songs', page }, signal });
  return {
    songs: (data.songs || []).map(sanitizeSong),
    total: data.total,
  };
};

export const searchAlbums = async (q: string, signal?: AbortSignal): Promise<{ albums: Album[] }> => {
  const { data } = await api.get('/jiosaavn/search', { params: { q, type: 'albums' }, signal });
  return {
    albums: (data.albums || []).map(sanitizeAlbum),
  };
};

export const searchArtists = async (q: string, signal?: AbortSignal): Promise<{ artists: Artist[] }> => {
  const { data } = await api.get('/jiosaavn/search', { params: { q, type: 'artists' }, signal });
  return {
    artists: (data.artists || []).map(sanitizeArtist),
  };
};

// Song details
export const getSong = async (id: string): Promise<Song> => {
  const { data } = await api.get(`/jiosaavn/song/${id}`);
  return sanitizeSong(data);
};

// Album details
export const getAlbum = async (id: string): Promise<Album> => {
  const { data } = await api.get(`/jiosaavn/album/${id}`);
  return sanitizeAlbum(data);
};

// Artist details
export const getArtist = async (id: string): Promise<Artist> => {
  const { data } = await api.get(`/jiosaavn/artist/${id}`);
  return sanitizeArtist(data);
};

// Homepage data
export const getHomeData = async () => {
  const { data } = await api.get('/jiosaavn/home');
  return {
    trending: (data.trending || []).map(sanitizeSong),
    playlists: (data.playlists || []).map(sanitizePlaylist),
    albums: (data.albums || []).map(sanitizeAlbum),
    charts: (data.charts || []).map(sanitizePlaylist),
  };
};

// Trending
export const getTrending = async () => {
  const { data } = await api.get('/jiosaavn/trending');
  return (data || []).map(sanitizeSong);
};

// Playlist
export const getPlaylist = async (id: string): Promise<Playlist> => {
  const { data } = await api.get(`/jiosaavn/playlist/${id}`);
  return sanitizePlaylist(data);
};
