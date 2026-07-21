import { create } from 'zustand';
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

interface DownloadStore {
  queue: Song[];
  isDownloading: boolean;
  progress: number;
  currentSong: Song | null;
  downloadedIds: Set<string>;
  addToQueue: (song: Song) => void;
  startQueue: () => Promise<void>;
  markDownloaded: (id: string) => void;
  removeDownloaded: (id: string) => void;
}

export const useDownloadStore = create<DownloadStore>((set, get) => ({
  queue: [],
  isDownloading: false,
  progress: 0,
  currentSong: null,
  downloadedIds: new Set(),

  markDownloaded: (id) => {
    set(state => {
      const next = new Set(state.downloadedIds);
      next.add(id);
      return { downloadedIds: next };
    });
  },

  removeDownloaded: (id) => {
    set(state => {
      const next = new Set(state.downloadedIds);
      next.delete(id);
      return { downloadedIds: next };
    });
  },

  addToQueue: (song) => {
    set(state => {
      if (state.queue.find(s => s.id === song.id) || state.downloadedIds.has(song.id)) {
        return state;
      }
      return { queue: [...state.queue, song] };
    });
    
    // Automatically start queue if not downloading
    if (!get().isDownloading) {
      get().startQueue();
    }
  },

  startQueue: async () => {
    if (get().isDownloading || get().queue.length === 0) return;
    
    set({ isDownloading: true, progress: 0 });

    while (get().queue.length > 0) {
      const song = get().queue[0];
      set({ currentSong: song, progress: 0 });

      const dirPath = await getDownloadDir();
      const safeTitle = sanitizeFilename(song.title);
      const safeArtist = sanitizeFilename(song.artist);
      const baseFilename = `${safeTitle}_${safeArtist}_${song.id}`;
      const audioFileName = `${baseFilename}.m4a`;
      const infoFileName = `${baseFilename}.info.json`;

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
        
        // Let's read it as a stream to update progress if content-length is available
        const totalSize = parseInt(res.headers.get('content-length') || '0', 10);
        let loaded = 0;
        
        if (res.body && totalSize > 0) {
          const reader = res.body.getReader();
          const chunks = [];
          
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            chunks.push(value);
            loaded += value.length;
            set({ progress: (loaded / totalSize) * 100 });
          }
          
          const blob = new Blob(chunks, { type: 'audio/mp4' });
          const base64Data = await blobToBase64(blob);
          await saveFile(audioFileName, base64Data, dirPath, true);
        } else {
          // Fallback if no content-length
          const blob = await res.blob();
          const base64Data = await blobToBase64(blob);
          await saveFile(audioFileName, base64Data, dirPath, true);
        }

        const infoData = JSON.stringify({ ...song, downloaded_at: Date.now() }, null, 2);
        await saveFile(infoFileName, infoData, dirPath, false);
        
        get().markDownloaded(song.id);
      } catch (err) {
        console.error('Failed to download song:', song.title, err);
      }

      // Remove from queue
      set(state => ({ queue: state.queue.slice(1) }));
    }

    set({ isDownloading: false, currentSong: null, progress: 0 });
  }
}));
