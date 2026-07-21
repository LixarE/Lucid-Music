import { useState, useEffect, useCallback } from 'react';
import { readDir, readFile, getDownloadDir, deleteFile, getFileUrl } from '@/lib/localFS';
import type { Song } from '@/api/jiosaavn';

export interface DownloadedSong extends Song {
  downloaded_at: number;
  streamLocalUrl: string;
}

export function useLocalDownloads() {
  const [downloads, setDownloads] = useState<DownloadedSong[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDownloads = useCallback(async () => {
    try {
      const dirPath = await getDownloadDir();
      const files = await readDir(dirPath);
      
      const infoFiles = files.filter(f => f.endsWith('.info.json'));
      const parsedDownloads: DownloadedSong[] = [];

      for (const infoFile of infoFiles) {
        try {
          const raw = await readFile(infoFile, dirPath);
          if (raw) {
            const data = JSON.parse(raw as string);
            const audioFileName = infoFile.replace('.info.json', '.m4a');
            
            // Check if audio file actually exists in the directory
            if (files.includes(audioFileName)) {
              data.streamLocalUrl = await getFileUrl(audioFileName, dirPath);
              parsedDownloads.push(data as DownloadedSong);
            }
          }
        } catch (e) {
          console.error(`Failed to parse info file: ${infoFile}`, e);
        }
      }

      parsedDownloads.sort((a, b) => b.downloaded_at - a.downloaded_at);
      setDownloads(parsedDownloads);
    } catch (e) {
      console.error('Failed to fetch local downloads', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const removeDownload = async (songId: string) => {
    try {
      const dirPath = await getDownloadDir();
      const files = await readDir(dirPath);
      
      // Find files matching the song ID (e.g. Title_Artist_ID.m4a)
      const targetAudio = files.find(f => f.endsWith(`_${songId}.m4a`));
      const targetInfo = files.find(f => f.endsWith(`_${songId}.info.json`));
      
      if (targetAudio) await deleteFile(targetAudio, dirPath);
      if (targetInfo) await deleteFile(targetInfo, dirPath);
      
      // Update local state
      setDownloads(prev => prev.filter(d => d.id !== songId));
    } catch (e) {
      console.error(`Failed to delete download: ${songId}`, e);
    }
  };

  useEffect(() => {
    fetchDownloads();
  }, [fetchDownloads]);

  return { downloads, loading, refetch: fetchDownloads, removeDownload };
}
