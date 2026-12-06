import { create } from 'zustand';
import type { Song } from '@/api/jiosaavn';
import { saveFile, getDownloadDir, readFile, readDir, deleteFile, getFileUrl } from '@/lib/localFS';
import { decodeHtml } from '@/utils/text';

export interface DownloadedSong extends Song {
  downloaded_at: number;
  streamLocalUrl: string;
  file_size?: number;
}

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

function formatSpeed(bytesPerSec: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return '';
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

interface DownloadStore {
  // Queue state
  queue: Song[];
  isDownloading: boolean;
  currentSong: Song | null;
  progress: number; // 0 - 100
  bytesLoaded: number;
  totalBytes: number;
  downloadSpeed: string;

  // Real-time downloaded items
  downloadedSongs: DownloadedSong[];
  downloadedIds: Set<string>;
  loadingDownloads: boolean;

  // Global UI modal/drawer
  isQueueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  toggleQueue: () => void;

  // Actions
  addToQueue: (songs: Song | Song[]) => void;
  removeFromQueue: (songId: string) => void;
  clearQueue: () => void;
  initDownloads: () => Promise<void>;
  removeDownloadedSong: (songId: string) => Promise<void>;
  markDownloaded: (id: string) => void;
  removeDownloaded: (id: string) => void;
  startQueue: () => Promise<void>;
}

export const useDownloadStore = create<DownloadStore>((set, get) => ({
  queue: [],
  isDownloading: false,
  currentSong: null,
  progress: 0,
  bytesLoaded: 0,
  totalBytes: 0,
  downloadSpeed: '',

  downloadedSongs: [],
  downloadedIds: new Set<string>(),
  loadingDownloads: true,

  isQueueOpen: false,
  setQueueOpen: (open) => set({ isQueueOpen: open }),
  toggleQueue: () => set(state => ({ isQueueOpen: !state.isQueueOpen })),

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
      return {
        downloadedIds: next,
        downloadedSongs: state.downloadedSongs.filter(s => s.id !== id),
      };
    });
  },

  initDownloads: async () => {
    try {
      const dirPath = await getDownloadDir();
      const files = await readDir(dirPath);
      const fileSet = new Set(files.map(f => f.toLowerCase()));
      const infoFiles = files.filter(f => f.endsWith('.info.json'));
      const parsedDownloads: DownloadedSong[] = [];
      const ids = new Set<string>();

      await Promise.all(infoFiles.map(async (infoFile) => {
        try {
          const raw = await readFile(infoFile, dirPath);
          if (raw) {
            const data = JSON.parse(raw as string);
            const audioFileName = infoFile.replace('.info.json', '.m4a').toLowerCase();
            const hasAudio = fileSet.has(audioFileName) || (data.id && files.some(f => f.endsWith('.m4a') && f.includes(data.id)));
            if (hasAudio) {
              data.streamLocalUrl = '';
              parsedDownloads.push(data as DownloadedSong);
              if (data.id) ids.add(data.id);
            }
          }
        } catch (e) {
          console.error(`Failed to parse info file: ${infoFile}`, e);
        }
      }));

      parsedDownloads.sort((a, b) => b.downloaded_at - a.downloaded_at);
      set({ downloadedSongs: parsedDownloads, downloadedIds: ids, loadingDownloads: false });
    } catch (err) {
      console.error('Failed to init downloads:', err);
      set({ loadingDownloads: false });
    }
  },

  removeDownloadedSong: async (songId: string) => {
    try {
      const dirPath = await getDownloadDir();
      const files = await readDir(dirPath);
      const targetAudio = files.find(f => f.endsWith(`_${songId}.m4a`));
      const targetInfo = files.find(f => f.endsWith(`_${songId}.info.json`));

      if (targetAudio) await deleteFile(targetAudio, dirPath);
      if (targetInfo) await deleteFile(targetInfo, dirPath);

      set(state => {
        const nextIds = new Set(state.downloadedIds);
        nextIds.delete(songId);
        return {
          downloadedIds: nextIds,
          downloadedSongs: state.downloadedSongs.filter(s => s.id !== songId),
        };
      });
    } catch (e) {
      console.error(`Failed to delete download: ${songId}`, e);
    }
  },

  addToQueue: (songs) => {
    const list = Array.isArray(songs) ? songs : [songs];
    const cleaned = list.map(song => ({
      ...song,
      title: decodeHtml(song.title),
      artist: decodeHtml(song.artist),
      album: decodeHtml(song.album),
    }));

    set(state => {
      const currentId = state.currentSong?.id;
      const queueIds = new Set(state.queue.map(s => s.id));
      if (currentId) queueIds.add(currentId);

      const toAdd = cleaned.filter(s => !queueIds.has(s.id) && !state.downloadedIds.has(s.id));
      if (toAdd.length === 0) return state;

      return { queue: [...state.queue, ...toAdd] };
    });

    if (!get().isDownloading) {
      get().startQueue();
    }
  },

  removeFromQueue: (songId: string) => {
    set(state => ({
      queue: state.queue.filter(s => s.id !== songId),
    }));
  },

  clearQueue: () => {
    set({ queue: [] });
  },

  startQueue: async () => {
    if (get().isDownloading || get().queue.length === 0) return;

    set({ isDownloading: true, progress: 0, bytesLoaded: 0, totalBytes: 0, downloadSpeed: '' });

    while (get().queue.length > 0) {
      const song = get().queue[0];
      set({ currentSong: song, progress: 0, bytesLoaded: 0, totalBytes: 0, downloadSpeed: '' });

      const dirPath = await getDownloadDir();
      const safeTitle = sanitizeFilename(song.title);
      const safeArtist = sanitizeFilename(song.artist);
      const safeId = sanitizeFilename(song.id);
      const baseFilename = `${safeTitle}_${safeArtist}_${safeId}`;
      const audioFileName = `${baseFilename}.m4a`;
      const infoFileName = `${baseFilename}.info.json`;

      try {
        const backendUrl = 'http://localhost:3001/api';
        let streamEndpoint = '';
        if (song.source === 'jiosaavn') {
          streamEndpoint = `${backendUrl}/downloads/stream/jiosaavn?streamUrl=${encodeURIComponent(song.streamUrl || '')}`;
        } else {
          const durationParam = song.duration ? `&duration=${encodeURIComponent(song.duration)}` : '';
          streamEndpoint = `${backendUrl}/downloads/stream/youtube?id=${encodeURIComponent(song.id)}${durationParam}`;
        }

        const res = await fetch(streamEndpoint);
        if (!res.ok) throw new Error(`Failed to fetch stream: ${res.statusText}`);

        // Try getting exact or estimated content-length
        const cl = res.headers.get('content-length');
        const ecl = res.headers.get('x-estimated-content-length');
        let totalSize = cl ? parseInt(cl, 10) : 0;
        if (isNaN(totalSize) || totalSize <= 0) {
          totalSize = ecl ? parseInt(ecl, 10) : 0;
        }

        const fallbackEstimated = song.duration && Number(song.duration) > 0
          ? Math.max(1024 * 1024, Math.round(Number(song.duration) * 16500))
          : 4.5 * 1024 * 1024;

        const targetTotal = totalSize > 0 ? totalSize : fallbackEstimated;

        let loaded = 0;
        let lastTime = performance.now();
        let lastLoaded = 0;
        let speed = '';
        const chunks: Uint8Array[] = [];

        if (res.body) {
          const reader = res.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            chunks.push(value);
            loaded += value.length;

            const now = performance.now();
            const timeDiff = (now - lastTime) / 1000;
            if (timeDiff >= 0.2) {
              const bytesDiff = loaded - lastLoaded;
              speed = formatSpeed(bytesDiff / timeDiff);
              lastTime = now;
              lastLoaded = loaded;
            }

            const rawPct = totalSize > 0
              ? (loaded / totalSize) * 100
              : (loaded / targetTotal) * 100;

            const progress = totalSize > 0
              ? Math.min(99, Math.round(rawPct))
              : Math.min(98, Math.round(rawPct));

            set({
              progress,
              bytesLoaded: loaded,
              totalBytes: totalSize > 0 ? totalSize : Math.max(loaded, targetTotal),
              downloadSpeed: speed,
            });
          }
        } else {
          const blob = await res.blob();
          const arrayBuffer = await blob.arrayBuffer();
          chunks.push(new Uint8Array(arrayBuffer));
          loaded = blob.size;
        }

        if (loaded < 1024) {
          throw new Error(`Downloaded audio file is empty or incomplete (${loaded} bytes)`);
        }

        set({
          progress: 100,
          bytesLoaded: loaded,
          totalBytes: loaded,
          downloadSpeed: '',
        });

        const contentType = res.headers.get('content-type')?.split(';')[0] || 'audio/mp4';
        const blob = new Blob(chunks, { type: contentType });
        const base64Data = await blobToBase64(blob);
        await saveFile(audioFileName, base64Data, dirPath, true);

        const infoData = JSON.stringify({ ...song, downloaded_at: Date.now(), file_size: loaded }, null, 2);
        await saveFile(infoFileName, infoData, dirPath, false);

        const streamLocalUrl = await getFileUrl(audioFileName, dirPath);
        const newDownloadedSong: DownloadedSong = {
          ...song,
          downloaded_at: Date.now(),
          streamLocalUrl,
          file_size: loaded,
        };

        // Real-time immediate update to downloaded songs & ids
        set(state => ({
          downloadedIds: new Set([...state.downloadedIds, song.id]),
          downloadedSongs: [newDownloadedSong, ...state.downloadedSongs.filter(s => s.id !== song.id)],
        }));
      } catch (err) {
        console.error('Failed to download song:', song.title, err);
      }

      // Pop finished song from queue
      set(state => ({ queue: state.queue.slice(1) }));
    }

    set({
      isDownloading: false,
      currentSong: null,
      progress: 0,
      bytesLoaded: 0,
      totalBytes: 0,
      downloadSpeed: '',
    });
  },
}));
