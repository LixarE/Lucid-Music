import { useState, useRef } from 'react';
import { downloadJioSaavn, downloadYouTube, getDownloadStatus } from '@/api/downloads';
import type { Song } from '@/api/jiosaavn';

export function useDownloadQueue() {
  const [isDownloading, setIsDownloading] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [progress, setProgress] = useState(0); // 0 to 1
  const cancelRef = useRef(false);

  const startDownload = async (songs: Song[]) => {
    if (!songs.length || isDownloading) return;
    setIsDownloading(true);
    setIsComplete(false);
    cancelRef.current = false;
    
    let downloadedCount = 0;

    for (let i = 0; i < songs.length; i++) {
      if (cancelRef.current) break;
      const song = songs[i];
      
      // Check if already downloaded
      try {
        const status = await getDownloadStatus(song.id);
        if (status?.downloaded) {
          downloadedCount++;
          setProgress(downloadedCount / songs.length);
          continue;
        }
      } catch (e) {
        // ignore
      }

      // Start download
      if (song.source === 'jiosaavn') {
        await downloadJioSaavn(song).catch(() => {});
      } else {
        await downloadYouTube(song).catch(() => {});
      }

      // Poll until downloaded (or max wait time 30s per song to avoid hanging forever)
      let attempts = 0;
      while (attempts < 30) {
        if (cancelRef.current) break;
        await new Promise(r => setTimeout(r, 1000));
        try {
          const status = await getDownloadStatus(song.id);
          if (status?.downloaded) {
            break;
          }
        } catch (e) {
          // ignore
        }
        attempts++;
      }
      
      downloadedCount++;
      setProgress(downloadedCount / songs.length);
    }

    if (!cancelRef.current) {
      setIsComplete(true);
      setIsDownloading(false);
    }
  };

  const cancelDownload = () => {
    cancelRef.current = true;
    setIsDownloading(false);
  };

  return { isDownloading, isComplete, progress, startDownload, cancelDownload };
}
