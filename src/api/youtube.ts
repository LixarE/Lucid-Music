import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });

export const searchYouTube = async (q: string): Promise<{ videos: any[], channels: any[], playlists: any[] }> => {
  const { data } = await api.get('/youtube/search', { params: { q } });
  return data.videos ? data : { videos: [], channels: [], playlists: [] };
};

export const getYouTubeChannel = async (channelId: string) => {
  const { data } = await api.get(`/youtube/channel/${channelId}`);
  return data;
};

export const getYouTubePlaylist = async (playlistId: string) => {
  const { data } = await api.get(`/youtube/playlist/${playlistId}`);
  return data;
};

export const getYouTubeStream = async (videoId: string): Promise<{
  streamUrl: string;
  title: string;
  artist: string;
  duration: number;
  thumbnail: string;
  ext: string;
}> => {
  const { data } = await api.get('/youtube/stream', { params: { videoId } });
  return data;
};

export const getYouTubeInfo = async (videoId: string) => {
  const { data } = await api.get('/youtube/info', { params: { videoId } });
  return data;
};
