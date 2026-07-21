import { useState, useRef } from 'react';
import type { Song } from '@/api/jiosaavn';
import { saveFile, getDownloadDir, readFile } from '@/lib/localFS';

const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.split(',')[1]);
    };
    reader.readAsDataURL(blob);
  });
};

function sanitizeFilename(name: string) {
  return (name || 'unknown').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').substring(0, 80);
}

export function useDownloadQueue() {
  const [isDownloading, setIsDownloading] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [progress, setProgress] = useState(0); 
  const cancelRef = useRef(false);

  const startDownload = async (songs: Song[]) => {
    if (!songs.length || isDownloading) return;
    setIsDownloading(true);
    setIsComplete(false);
    cancelRef.current = false;
    
    let downloadedCount = 0;
    const dirPath = await getDownloadDir();

    for (let i = 0; i < songs.length; i++) {
      if (cancelRef.current) break;
      const song = songs[i];
      
      const safeTitle = sanitizeFilename(song.title);
      const safeArtist = sanitizeFilename(song.artist);
      const baseFilename = `${safeTitle}_${safeArtist}_${song.id}`;
      const audioFileName = `${baseFilename}.m4a`;
      const infoFileName = `${baseFilename}.info.json`;

      // Check if already downloaded
      try {
        const existingInfo = await readFile(infoFileName, dirPath);
        if (existingInfo) {
          downloadedCount++;
          setProgress(downloadedCount / songs.length);
          continue;
        }
      } catch (e) {
        // ignore error if file doesn't exist
      }

      // Fetch the stream
      try {
        const backendUrl = import.meta.env.VITE_API_URL || '/api';
        let streamEndpoint = '';
        if (song.source === 'jiosaavn') {
          streamEndpoint = `${backendUrl}/downloads/stream/jiosaavn?streamUrl=${encodeURIComponent(song.streamUrl || '')}`;
        } else {
          streamEndpoint = `${backendUrl}/downloads/stream/youtube?id=${song.id}`;
        }

        const res = await fetch(streamEndpoint);
        if (!res.ok) throw new Error('Failed to fetch stream');
        
        const blob = await res.blob();
        if (cancelRef.current) break;

        const base64Data = await blobToBase64(blob);
        
        // Save Audio File (Binary / Base64)
        await saveFile(audioFileName, base64Data, dirPath, true);
        
        // Save Metadata File (Text / UTF-8)
        const infoData = JSON.stringify({ ...song, downloaded_at: Date.now() }, null, 2);
        await saveFile(infoFileName, infoData, dirPath, false);

      } catch (err) {
        console.error('Failed to download song:', song.title, err);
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
