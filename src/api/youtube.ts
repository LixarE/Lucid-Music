import axios from 'axios';
import { decodeHtml } from '@/utils/text';
import { Capacitor } from '@capacitor/core';

const api = axios.create({ baseURL: 'http://localhost:3001/api' });
const isAndroid = Capacitor.getPlatform() === 'android';

function normalizeUrl(url: any): string {
  if (!url || typeof url !== 'string') return '';
  url = url.trim();
  if (url.startsWith('//')) return `https:${url}`;
  return url;
}

export const searchYouTube = async (q: string, signal?: AbortSignal): Promise<{ videos: any[], channels: any[], playlists: any[] }> => {
  const { data } = await api.get('/youtube/search', { params: { q }, signal });
  const res = data.results || (data.videos ? data : { videos: [], channels: [], playlists: [] });
  return {
    videos: (res.videos || []).map((v: any) => ({
      ...v,
      albumArt: normalizeUrl(v.albumArt || v.thumbnail),
      title: decodeHtml(v.title),
      artist: decodeHtml(v.artist || v.channelTitle || v.author),
    })),
    channels: (res.channels || []).map((c: any) => {
      const img = normalizeUrl(c.image || c.thumbnail || c.avatar || (Array.isArray(c.thumbnails) ? c.thumbnails[0]?.url : ''));
      return {
        ...c,
        image: img,
        thumbnail: img,
        avatar: img,
        name: decodeHtml(c.name || c.title),
        title: decodeHtml(c.title || c.name),
      };
    }),
    playlists: (res.playlists || []).map((p: any) => ({
      ...p,
      image: normalizeUrl(p.image || p.thumbnail),
      title: decodeHtml(p.title || p.name),
      name: decodeHtml(p.name || p.title),
    })),
  };
};

export const searchYouTubeMusic = async (q: string, signal?: AbortSignal): Promise<{ songs: any[] }> => {
  try {
    const { data } = await api.get('/youtube/music/search', { params: { q, limit: 20 }, signal });
    return {
      songs: (data.songs || []).map((s: any) => ({
        ...s,
        albumArt: normalizeUrl(s.albumArt || s.thumbnail),
        title: decodeHtml(s.title),
        artist: decodeHtml(s.artist || s.channelTitle || ''),
      })),
    };
  } catch {
    return { songs: [] };
  }
};

export const getYouTubeTrending = async (): Promise<{ videos: any[] }> => {
  try {
    const { data } = await api.get('/youtube/trending');
    return {
      videos: (data.videos || []).map((v: any) => ({
        ...v,
        albumArt: normalizeUrl(v.albumArt || v.thumbnail),
        title: decodeHtml(v.title),
        artist: decodeHtml(v.artist || ''),
      })),
    };
  } catch {
    return { videos: [] };
  }
};

export const getYouTubeChannel = async (channelId: string) => {
  const { data } = await api.get(`/youtube/channel/${channelId}`);
  const image = normalizeUrl(data.image || data.thumbnail || data.avatar);
  return {
    ...data,
    image,
    thumbnail: image,
    avatar: image,
    videos: (data.videos || []).map((v: any) => ({
      ...v,
      albumArt: normalizeUrl(v.albumArt || v.thumbnail),
      title: decodeHtml(v.title),
      artist: decodeHtml(v.artist || data.name || ''),
    })),
  };
};

export const getYouTubePlaylist = async (playlistId: string) => {
  const { data } = await api.get(`/youtube/playlist/${playlistId}`);
  return {
    ...data,
    title: decodeHtml(data.title || ''),
    songs: (data.songs || []).map((v: any) => ({
      ...v,
      title: decodeHtml(v.title),
      artist: decodeHtml(v.artist || ''),
    })),
  };
};

export const getYouTubeStream = async (videoId: string, forceRefresh = false, title?: string, artist?: string): Promise<{
  streamUrl: string;
  title: string;
  artist: string;
  duration: number;
  thumbnail: string;
  method?: string;
}> => {
  const params: Record<string, string> = { videoId };
  if (forceRefresh) params._bust = String(Date.now());
  if (title) params.title = title;
  if (artist) params.artist = artist;
  const { data } = await api.get('/youtube/stream', { params });
  let streamUrl = data.streamUrl;
  // Convert relative proxy path to full localhost URL on all platforms (Android & Desktop)
  if (streamUrl && streamUrl.startsWith('/')) {
    streamUrl = `http://localhost:3001${streamUrl}`;
  }
  return {
    ...data,
    streamUrl,
    title: decodeHtml(data.title),
    artist: decodeHtml(data.artist),
  };
};

export const getYouTubeInfo = async (videoId: string) => {
  const { data } = await api.get('/youtube/info', { params: { videoId } });
  return data;
};

// Flush stream cache for a video (or all)
export const clearYouTubeCache = async (videoId?: string) => {
  await api.delete('/youtube/cache', { params: videoId ? { videoId } : undefined });
};
