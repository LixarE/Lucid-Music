import { create } from 'zustand';
import type { Song } from '@/api/jiosaavn';
import { addToRecent } from '@/api/library';

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerState {
  // Current track
  currentSong: Song | null;
  isPlaying: boolean;
  duration: number;
  currentTime: number;
  volume: number;
  isMuted: boolean;

  // Queue
  queue: Song[];
  queueIndex: number;
  history: Song[];

  // Modes
  shuffle: boolean;
  repeat: RepeatMode;
  shuffledQueue: Song[];

  // UI state
  showLyrics: boolean;
  showQueue: boolean;
  isLoading: boolean;
  isBuffering: boolean;
  songToAdd: Song | null;

  // Actions
  playSong: (song: Song, queue?: Song[]) => void;
  playNext: () => void;
  playPrev: () => void;
  togglePlay: () => void;
  setIsPlaying: (v: boolean) => void;
  seek: (time: number) => void;
  setCurrentTime: (t: number) => void;
  setDuration: (d: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (song: Song) => void;
  addNextToQueue: (song: Song) => void;
  removeFromQueue: (index: number) => void;
  playAtIndex: (index: number) => void;
  clearQueue: () => void;
  toggleLyrics: () => void;
  toggleQueue: () => void;
  setIsLoading: (v: boolean) => void;
  setIsBuffering: (v: boolean) => void;
  setSongToAdd: (song: Song | null) => void;
}

function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
    currentSong: null,
    isPlaying: false,
    duration: 0,
    currentTime: 0,
    volume: 0.8,
    isMuted: false,
    queue: [],
    queueIndex: -1,
    history: [],
    shuffle: false,
    repeat: 'off',
    shuffledQueue: [],
    showLyrics: false,
    showQueue: false,
    isLoading: false,
    isBuffering: false,
    songToAdd: null,

    playSong: (song, queue) => {
      const { shuffle } = get();
      const newQueue = queue || [song];
      const idx = newQueue.findIndex(s => s.id === song.id);

      let shuffledQueue: Song[] = [];
      let queueIndex = idx >= 0 ? idx : 0;

      if (shuffle) {
        // Pin the clicked song at index 0 of the shuffled queue,
        // shuffle the rest — keeps the queue panel consistent.
        const rest = newQueue.filter(s => s.id !== song.id);
        shuffledQueue = [song, ...shuffleArray(rest)];
        queueIndex = 0;
      }

      set({
        currentSong: song,
        queue: newQueue,
        queueIndex,
        shuffledQueue,
        isPlaying: true,
        isLoading: true,
        currentTime: 0,
      });

      // Track recently played
      addToRecent(song).catch(() => {});
    },

    playNext: () => {
      const { queue, queueIndex, shuffle, shuffledQueue, repeat, currentSong, history } = get();
      if (!queue.length) return;

      const effectiveQueue = shuffle ? shuffledQueue : queue;
      const len = effectiveQueue.length;

      if (currentSong) {
        set(s => ({ history: [...s.history.slice(-49), s.currentSong!] }));
      }

      if (repeat === 'one') {
        // Replay same song — signal audio element to seek to 0
        set({ currentTime: 0, isPlaying: true });
        return;
      }

      const nextIdx = queueIndex + 1;
      if (nextIdx >= len) {
        if (repeat === 'all') {
          const song = effectiveQueue[0];
          set({ currentSong: song, queueIndex: 0, isPlaying: true, isLoading: true, currentTime: 0 });
        } else {
          set({ isPlaying: false });
        }
        return;
      }

      const song = effectiveQueue[nextIdx];
      set({ currentSong: song, queueIndex: nextIdx, isPlaying: true, isLoading: true, currentTime: 0 });
      addToRecent(song).catch(() => {});
    },

    playPrev: () => {
      const { currentTime, queue, queueIndex, shuffle, shuffledQueue, history } = get();

      // If >3 seconds in, restart
      if (currentTime > 3) {
        set({ currentTime: 0 });
        return;
      }

      // Go to history
      if (history.length > 0) {
        const prev = history[history.length - 1];
        set(s => ({ currentSong: prev, history: s.history.slice(0, -1), isPlaying: true, isLoading: true, currentTime: 0 }));
        addToRecent(prev).catch(() => {});
        return;
      }

      const effectiveQueue = shuffle ? shuffledQueue : queue;
      const prevIdx = Math.max(0, queueIndex - 1);
      const song = effectiveQueue[prevIdx];
      set({ currentSong: song, queueIndex: prevIdx, isPlaying: true, isLoading: true, currentTime: 0 });
      addToRecent(song).catch(() => {});
    },

    togglePlay: () => set(s => ({ isPlaying: !s.isPlaying })),
    setIsPlaying: (v) => set({ isPlaying: v }),
    seek: (time) => set({ currentTime: time }),
    setCurrentTime: (t) => set({ currentTime: t }),
    setDuration: (d) => set({ duration: d }),
    setVolume: (v) => set({ volume: v, isMuted: v === 0 }),
    toggleMute: () => set(s => ({ isMuted: !s.isMuted })),

    toggleShuffle: () => {
      const { queue, shuffle, currentSong, queueIndex } = get();
      if (!shuffle && queue.length > 0) {
        // Keep the current song at index 0 of the shuffled queue.
        // Shuffle only the songs that come AFTER the current one.
        const rest = queue.filter((_, i) => i !== queueIndex);
        const shuffledRest = shuffleArray(rest);
        const newShuffled = currentSong
          ? [currentSong, ...shuffledRest]
          : shuffleArray(queue);

        set({
          shuffle: true,
          shuffledQueue: newShuffled,
          // Keep queueIndex at 0 since current song is pinned first
          queueIndex: 0,
          // DO NOT change currentSong or isPlaying — song keeps playing
        });
      } else {
        // Turning shuffle off: restore position in original queue
        const { currentSong: cs, queue: q } = get();
        const originalIdx = cs ? q.findIndex(s => s.id === cs.id) : 0;
        set({ shuffle: false, shuffledQueue: [], queueIndex: originalIdx >= 0 ? originalIdx : 0 });
      }
    },

    cycleRepeat: () => {
      const { repeat } = get();
      const next: RepeatMode = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
      set({ repeat: next });
    },

    addToQueue: (song) => {
      set(s => {
        const newQueue = [...s.queue, song];
        const newShuffled = s.shuffle ? [...s.shuffledQueue, song] : [];
        return { queue: newQueue, shuffledQueue: s.shuffle ? newShuffled : s.shuffledQueue };
      });
    },

    addNextToQueue: (song) => {
      set(s => {
        const insertIdx = s.queueIndex + 1;
        const newQueue = [...s.queue];
        newQueue.splice(insertIdx, 0, song);

        let newShuffled = s.shuffledQueue;
        if (s.shuffle) {
          newShuffled = [...s.shuffledQueue];
          newShuffled.splice(insertIdx, 0, song);
        }

        return { queue: newQueue, shuffledQueue: newShuffled };
      });
    },

    removeFromQueue: (index) => {
      set(s => {
        const effectiveQueue = s.shuffle ? s.shuffledQueue : s.queue;
        const songToRemove = effectiveQueue[index];
        if (!songToRemove) return {};

        // Remove from original queue by song id
        const newQueue = s.queue.filter(song => song.id !== songToRemove.id);
        // Remove from shuffled queue by index
        const newShuffled = s.shuffledQueue.filter((_, i) => i !== index);
        // Adjust queueIndex if needed
        const newIdx = s.queueIndex > index ? s.queueIndex - 1 : s.queueIndex;

        return { queue: newQueue, shuffledQueue: newShuffled, queueIndex: newIdx };
      });
    },

    playAtIndex: (index) => {
      const { queue, shuffle, shuffledQueue } = get();
      const effectiveQueue = shuffle ? shuffledQueue : queue;
      const song = effectiveQueue[index];
      if (song) {
        set({ currentSong: song, queueIndex: index, isPlaying: true, isLoading: true, currentTime: 0 });
        addToRecent(song).catch(() => {});
      }
    },

    clearQueue: () => set({ queue: [], shuffledQueue: [], queueIndex: -1 }),
    toggleLyrics: () => set(s => ({ showLyrics: !s.showLyrics, showQueue: false })),
    toggleQueue: () => set(s => ({ showQueue: !s.showQueue, showLyrics: false })),
    setIsLoading: (v) => set({ isLoading: v }),
    setIsBuffering: (v) => set({ isBuffering: v }),
    setSongToAdd: (v) => set({ songToAdd: v }),
}));
