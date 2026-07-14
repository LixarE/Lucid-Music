import axios from 'axios';
import type { Song } from './jiosaavn';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });

export interface DownloadedSong extends Song {
  file_path: string;
  file_size: number;
  quality: string;
  format: string;
  downloaded_at: number;
  play_count: number;
  last_played: number | null;
  streamLocalUrl: string; // /api/downloads/stream/:id
}

export interface DownloadStats {
  count: number;
  totalSize: number;
  totalSizeMB: string;
}

export const getDownloads = async (): Promise<DownloadedSong[]> => {
  const { data } = await api.get('/downloads');
  return data.map((d: any) => {
    // Extract filename from file_path string
    const filename = d.file_path ? d.file_path.split(/[\\/]/).pop() : `${d.id}.m4a`;
    return { ...d, streamLocalUrl: `/files/${filename}` };
  });
};

export const getDownloadStatus = async (id: string): Promise<{ downloaded: boolean; download: DownloadedSong | null }> => {
  const { data } = await api.get(`/downloads/status/${id}`);
  return data;
};

export const getDownloadStats = async (): Promise<DownloadStats> => {
  const { data } = await api.get('/downloads/stats');
  return data;
};

export const downloadJioSaavn = async (song: Song): Promise<void> => {
  await api.post('/downloads/jiosaavn', song);
};

export const downloadYouTube = async (song: Song): Promise<void> => {
  await api.post('/downloads/youtube', song);
};

export const deleteDownload = async (id: string): Promise<void> => {
  await api.delete(`/downloads/${id}`);
};

export const getStreamUrl = (id: string): string => `/files/${id}.m4a`;
