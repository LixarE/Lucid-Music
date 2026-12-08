import { apiClient, getFileServeUrl } from '@/lib/apiConfig';
import type { Song } from '@/types/media';

export interface DownloadedSong extends Song {
  file_path: string;
  file_size: number;
  quality: string;
  format: string;
  downloaded_at: number;
  play_count: number;
  last_played: number | null;
  streamLocalUrl: string;
}

export interface DownloadStats {
  count: number;
  totalSize: number;
  totalSizeMB: string;
}

type RawDownloadedRecord = Omit<DownloadedSong, 'streamLocalUrl'> & {
  streamLocalUrl?: string;
};

export const getDownloads = async (): Promise<DownloadedSong[]> => {
  const { data } = await apiClient.get<RawDownloadedRecord[]>('/downloads');
  return data.map(d => {
    const filename = d.file_path ? d.file_path.split(/[\\/]/).pop() || `${d.id}.m4a` : `${d.id}.m4a`;
    return { ...d, streamLocalUrl: `/files/${filename}` };
  });
};

export const getDownloadStatus = async (
  id: string
): Promise<{ downloaded: boolean; download: DownloadedSong | null }> => {
  const { data } = await apiClient.get<{ downloaded: boolean; download: DownloadedSong | null }>(
    `/downloads/status/${id}`
  );
  return data;
};

export const getDownloadStats = async (): Promise<DownloadStats> => {
  const { data } = await apiClient.get<DownloadStats>('/downloads/stats');
  return data;
};

/** @deprecated Legacy backend trigger; retained for Cards.tsx compatibility until component cleanup pass. */
export const downloadJioSaavn = async (song: Song): Promise<void> => {
  await apiClient.post('/downloads/jiosaavn', song);
};

/** @deprecated Legacy backend trigger; retained for Cards.tsx compatibility until component cleanup pass. */
export const downloadYouTube = async (song: Song): Promise<void> => {
  await apiClient.post('/downloads/youtube', song);
};

export const deleteDownload = async (id: string): Promise<void> => {
  await apiClient.delete(`/downloads/${id}`);
};

export const getStreamUrl = (id: string): string => getFileServeUrl(`${id}.m4a`);
