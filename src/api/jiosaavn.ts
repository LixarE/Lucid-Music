import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });

export interface Song {
  id: string;
  source: 'jiosaavn' | 'youtube';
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

// Search across all types
export const searchAll = async (q: string): Promise<SearchResults> => {
  const { data } = await api.get('/jiosaavn/search', { params: { q, type: 'all' } });
  return data;
};

export const searchSongs = async (q: string, page = 1): Promise<{ songs: Song[]; total: number }> => {
  const { data } = await api.get('/jiosaavn/search', { params: { q, type: 'songs', page } });
  return data;
};

export const searchAlbums = async (q: string): Promise<{ albums: Album[] }> => {
  const { data } = await api.get('/jiosaavn/search', { params: { q, type: 'albums' } });
  return data;
};

export const searchArtists = async (q: string): Promise<{ artists: Artist[] }> => {
  const { data } = await api.get('/jiosaavn/search', { params: { q, type: 'artists' } });
  return data;
};

// Song details
export const getSong = async (id: string): Promise<Song> => {
  const { data } = await api.get(`/jiosaavn/song/${id}`);
  return data;
};

// Album details
export const getAlbum = async (id: string): Promise<Album> => {
  const { data } = await api.get(`/jiosaavn/album/${id}`);
  // Backend returns { id, title, artist, image, songs }
  return {
    ...data,
    name: data.name || data.title,
    coverArt: data.coverArt || data.image,
  };
};

// Artist details
export const getArtist = async (id: string): Promise<Artist> => {
  const { data } = await api.get(`/jiosaavn/artist/${id}`);
  // Backend returns topAlbums with title and image
  if (data.topAlbums) {
    data.topAlbums = data.topAlbums.map((a: any) => ({
      ...a,
      name: a.name || a.title,
      coverArt: a.coverArt || a.image,
    }));
  }
  return data;
};

// Homepage data
export const getHomeData = async () => {
  const { data } = await api.get('/jiosaavn/home');
  return data;
};

// Trending
export const getTrending = async () => {
  const { data } = await api.get('/jiosaavn/trending');
  return data;
};

// Playlist
export const getPlaylist = async (id: string): Promise<Playlist> => {
  const { data } = await api.get(`/jiosaavn/playlist/${id}`);
  return data;
};
