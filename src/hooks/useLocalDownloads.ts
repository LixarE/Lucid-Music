import { useEffect } from 'react';
import { useDownloadStore, type DownloadedSong } from '@/store/downloadStore';

export type { DownloadedSong };

export function useLocalDownloads() {
  const downloadedSongs = useDownloadStore(s => s.downloadedSongs);
  const loading = useDownloadStore(s => s.loadingDownloads);
  const initDownloads = useDownloadStore(s => s.initDownloads);
  const removeDownloadedSong = useDownloadStore(s => s.removeDownloadedSong);

  useEffect(() => {
    // If not loaded yet, initialize
    if (loading) {
      initDownloads();
    }
  }, [loading, initDownloads]);

  return {
    downloads: downloadedSongs,
    loading,
    refetch: initDownloads,
    removeDownload: removeDownloadedSong,
  };
}
