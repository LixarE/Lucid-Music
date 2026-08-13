import axios from 'axios';

const api = axios.create({ baseURL: 'http://localhost:3001/api' });

export const searchYouTube = async (q: string): Promise<{ videos: any[], channels: any[], playlists: any[] }> => {
  const { data } = await api.get('/youtube/search', { params: { q } });
  // Backend returns { results: { videos, channels, playlists } }
  if (data.results) return data.results;
  if (data.videos) return data;
  return { videos: [], channels: [], playlists: [] };
};

export const getYouTubeChannel = async (channelId: string) => {
  const { data } = await api.get(`/youtube/channel/${channelId}`);
  return data;
};

export const getYouTubePlaylist = async (playlistId: string) => {
  const { data } = await api.get(`/youtube/playlist/${playlistId}`);
  return data;
};

export const getYouTubeStream = async (videoId: string, forceRefresh = false): Promise<{
  streamUrl: string;
  title: string;
  artist: string;
  duration: number;
  thumbnail: string;
  ext: string;
}> => {
  // forceRefresh bypasses backend TTL cache by adding a timestamp param
  const params: Record<string, string> = { videoId };
  if (forceRefresh) params._bust = String(Date.now());
  const { data } = await api.get('/youtube/stream', { params });
  return data;
};

export const getYouTubeInfo = async (videoId: string) => {
  const { data } = await api.get('/youtube/info', { params: { videoId } });
  return data;
};
