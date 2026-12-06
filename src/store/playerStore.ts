import { create } from 'zustand';
import type { Song } from '@/api/jiosaavn';
import { addToRecent } from '@/api/library';
import { decodeHtml } from '@/utils/text';

function cleanSong(s: Song): Song {
  if (!s) return s;
  return {
    ...s,
    title: decodeHtml(s.title),
    artist: decodeHtml(s.artist),
    album: decodeHtml(s.album),
  };
}

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerState {
  // Current track
  currentSong: Song | null;
  isPlaying: boolean;
  duration: number;
  currentTime: number;
  seekTarget: { time: number; timestamp: number } | null;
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
  showCredits: boolean;
  showInlineCredits: boolean;
  songForCredits: Song | null;
  showFullPlayer: boolean;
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
  toggleInlineCredits: () => void;
  closeInlineCredits: () => void;
  toggleCredits: (song?: Song) => void;
  openCredits: (song: Song) => void;
  closeCredits: () => void;
  setShowFullPlayer: (v: boolean) => void;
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
    seekTarget: null,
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
    showCredits: false,
    showInlineCredits: false,
    songForCredits: null,
    showFullPlayer: false,
    isLoading: false,
    isBuffering: false,
    songToAdd: null,

    playSong: (song, queue) => {
      const { shuffle } = get();
      const cleanedSong = cleanSong(song);
      const newQueue = (queue || [song]).map(cleanSong);
      const idx = newQueue.findIndex(s => s.id === cleanedSong.id);

      let shuffledQueue: Song[] = [];
      let queueIndex = idx >= 0 ? idx : 0;

      if (shuffle) {
        // Pin the clicked song at index 0 of the shuffled queue,
        // shuffle the rest — keeps the queue panel consistent.
        const rest = newQueue.filter(s => s.id !== cleanedSong.id);
        shuffledQueue = [cleanedSong, ...shuffleArray(rest)];
        queueIndex = 0;
      }

      set({
        currentSong: cleanedSong,
        queue: newQueue,
        queueIndex,
        shuffledQueue,
        isPlaying: true,
        isLoading: true,
        currentTime: 0,
        duration: cleanedSong.duration || 0,
        seekTarget: null,
      });

      // Track recently played
      addToRecent(cleanedSong).catch(() => {});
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

      const effectiveQueue = shuffle ? shuffledQueue : queue;

      // 1. If there's a previous song in the current queue, go to it
      if (queueIndex > 0 && effectiveQueue[queueIndex - 1]) {
        const prevIdx = queueIndex - 1;
        const song = effectiveQueue[prevIdx];
        set({ currentSong: song, queueIndex: prevIdx, isPlaying: true, isLoading: true, currentTime: 0 });
        addToRecent(song).catch(() => {});
        return;
      }

      // 2. Fallback to play history if available
      if (history.length > 0) {
        const prev = history[history.length - 1];
        const prevIdx = effectiveQueue.findIndex(s => s.id === prev.id);
        set(s => ({
          currentSong: prev,
          queueIndex: prevIdx >= 0 ? prevIdx : 0,
          history: s.history.slice(0, -1),
          isPlaying: true,
          isLoading: true,
          currentTime: 0,
    seekTarget: null,
        }));
        addToRecent(prev).catch(() => {});
        return;
      }

      // Otherwise restart
      set({ currentTime: 0 });
    },

    togglePlay: () => set(s => ({ isPlaying: !s.isPlaying })),
    setIsPlaying: (v) => set({ isPlaying: v }),
    seek: (time) => set({ seekTarget: { time, timestamp: Date.now() }, currentTime: time }),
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
      const cleaned = cleanSong(song);
      set(s => {
        const newQueue = [...s.queue, cleaned];
        const newShuffled = s.shuffle ? [...s.shuffledQueue, cleaned] : [];
        return { queue: newQueue, shuffledQueue: s.shuffle ? newShuffled : s.shuffledQueue };
      });
    },

    addNextToQueue: (song) => {
      const cleaned = cleanSong(song);
      set(s => {
        const insertIdx = s.queueIndex + 1;
        const newQueue = [...s.queue];
        newQueue.splice(insertIdx, 0, cleaned);

        let newShuffled = s.shuffledQueue;
        if (s.shuffle) {
          newShuffled = [...s.shuffledQueue];
          newShuffled.splice(insertIdx, 0, cleaned);
        }

        return { queue: newQueue, shuffledQueue: newShuffled };
      });
    },

    removeFromQueue: (index) => {
      set(s => {
        const effectiveQueue = s.shuffle ? s.shuffledQueue : s.queue;
        const songToRemove = effectiveQueue[index];
        if (!songToRemove) return {};

        let newQueue = s.queue;
        let newShuffled = s.shuffledQueue;

        if (s.shuffle) {
          newShuffled = s.shuffledQueue.filter((_, i) => i !== index);
          const qIdx = s.queue.findIndex(song => song.id === songToRemove.id);
          if (qIdx >= 0) {
            newQueue = s.queue.filter((_, i) => i !== qIdx);
          }
        } else {
          newQueue = s.queue.filter((_, i) => i !== index);
        }

        // Adjust queueIndex if needed
        const newIdx = s.queueIndex > index ? s.queueIndex - 1 : s.queueIndex;

        return { queue: newQueue, shuffledQueue: newShuffled, queueIndex: newIdx };
      });
    },

    playAtIndex: (index) => {
      const { queue, shuffle, shuffledQueue, currentSong } = get();
      const effectiveQueue = shuffle ? shuffledQueue : queue;
      const song = effectiveQueue[index];
      if (song) {
        if (currentSong && currentSong.id !== song.id) {
          set(s => ({ history: [...s.history.slice(-49), currentSong] }));
        }
        set({ currentSong: song, queueIndex: index, isPlaying: true, isLoading: true, currentTime: 0 });
        addToRecent(song).catch(() => {});
      }
    },

    clearQueue: () => {
      const { currentSong } = get();
      if (currentSong) {
        set({ queue: [currentSong], shuffledQueue: [currentSong], queueIndex: 0 });
      } else {
        set({ queue: [], shuffledQueue: [], queueIndex: -1 });
      }
    },
    toggleLyrics: () => set(s => ({ showLyrics: !s.showLyrics })),
    toggleQueue: () => set(s => ({ showQueue: !s.showQueue, showInlineCredits: false })),
    toggleInlineCredits: () => set(s => ({ showInlineCredits: !s.showInlineCredits, showQueue: false })),
    closeInlineCredits: () => set({ showInlineCredits: false }),
    toggleCredits: (song) => set(s => {
      if (song) {
        if (s.showCredits && s.songForCredits?.id === song.id) {
          return { showCredits: false, songForCredits: null };
        }
        return {
          showCredits: true,
          songForCredits: cleanSong(song),
        };
      }
      const willOpen = !s.showCredits;
      return {
        showCredits: willOpen,
        songForCredits: willOpen ? s.currentSong : null,
      };
    }),
    openCredits: (song) => set({
      showCredits: true,
      songForCredits: cleanSong(song),
    }),
    closeCredits: () => set({ showCredits: false, songForCredits: null }),
    setShowFullPlayer: (v) => set({ showFullPlayer: v }),
    setIsLoading: (v) => set({ isLoading: v }),
    setIsBuffering: (v) => set({ isBuffering: v }),
    setSongToAdd: (v) => set({ songToAdd: v }),
}));
