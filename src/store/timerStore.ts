import { create } from 'zustand';
import { usePlayerStore } from './playerStore';

export interface TimerState {
  isActive: boolean;
  targetTime: number | null;
  remainingSeconds: number;
  durationMinutes: number | null;
  stopAtEndOfTrack: boolean;
  showTimerModal: boolean;

  setShowTimerModal: (show: boolean) => void;
  setTimer: (minutes: number) => void;
  setEndOfTrackTimer: () => void;
  addMinutes: (minutes: number) => void;
  clearTimer: () => void;
}

let timerInterval: ReturnType<typeof setInterval> | null = null;

function stopInterval() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

export function formatTimerBadge(seconds: number, stopAtEndOfTrack: boolean): string {
  if (stopAtEndOfTrack) return 'End';
  if (seconds >= 3600) {
    const h = Math.ceil(seconds / 3600);
    return `${h}h`;
  }
  if (seconds >= 60) {
    const m = Math.ceil(seconds / 60);
    return `${m}m`;
  }
  return `${Math.max(0, seconds)}s`;
}

export function formatTimerDisplay(seconds: number, stopAtEndOfTrack: boolean): string {
  if (stopAtEndOfTrack) return 'End of song';
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const remM = m % 60;
    return `${h}:${remM.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const useTimerStore = create<TimerState>((set, get) => ({
  isActive: false,
  targetTime: null,
  remainingSeconds: 0,
  durationMinutes: null,
  stopAtEndOfTrack: false,
  showTimerModal: false,

  setShowTimerModal: (show) => set({ showTimerModal: show }),

  setTimer: (minutes: number) => {
    stopInterval();
    const durationMs = minutes * 60 * 1000;
    const target = Date.now() + durationMs;
    const initialSeconds = minutes * 60;

    set({
      isActive: true,
      targetTime: target,
      remainingSeconds: initialSeconds,
      durationMinutes: minutes,
      stopAtEndOfTrack: false,
      showTimerModal: false,
    });

    timerInterval = setInterval(() => {
      const now = Date.now();
      const currentTarget = get().targetTime;
      if (!currentTarget) {
        stopInterval();
        return;
      }
      const left = Math.max(0, Math.ceil((currentTarget - now) / 1000));
      if (left <= 0) {
        stopInterval();
        usePlayerStore.getState().setIsPlaying(false);
        set({
          isActive: false,
          targetTime: null,
          remainingSeconds: 0,
          durationMinutes: null,
          stopAtEndOfTrack: false,
        });
      } else {
        set({ remainingSeconds: left });
      }
    }, 1000);
  },

  setEndOfTrackTimer: () => {
    stopInterval();
    const { duration, currentTime } = usePlayerStore.getState();
    const left = Math.max(0, Math.floor(duration - currentTime));

    set({
      isActive: true,
      targetTime: null,
      remainingSeconds: left,
      durationMinutes: null,
      stopAtEndOfTrack: true,
      showTimerModal: false,
    });

    timerInterval = setInterval(() => {
      if (!get().stopAtEndOfTrack) {
        stopInterval();
        return;
      }
      const p = usePlayerStore.getState();
      const remaining = Math.max(0, Math.floor(p.duration - p.currentTime));
      set({ remainingSeconds: remaining });
    }, 1000);
  },

  addMinutes: (minutes: number) => {
    const state = get();
    if (!state.isActive || state.stopAtEndOfTrack) {
      get().setTimer(minutes);
      return;
    }

    const currentTarget = state.targetTime || Date.now();
    const newTarget = currentTarget + minutes * 60 * 1000;
    const newDuration = (state.durationMinutes || 0) + minutes;
    const left = Math.max(0, Math.ceil((newTarget - Date.now()) / 1000));

    set({
      targetTime: newTarget,
      durationMinutes: newDuration,
      remainingSeconds: left,
    });
  },

  clearTimer: () => {
    stopInterval();
    set({
      isActive: false,
      targetTime: null,
      remainingSeconds: 0,
      durationMinutes: null,
      stopAtEndOfTrack: false,
    });
  },
}));


if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const state = useTimerStore.getState();
      if (state.isActive && state.targetTime) {
        const now = Date.now();
        if (now >= state.targetTime) {
          stopInterval();
          usePlayerStore.getState().setIsPlaying(false);
          state.clearTimer();
        } else {
          useTimerStore.setState({ remainingSeconds: Math.max(0, Math.ceil((state.targetTime - now) / 1000)) });
        }
      }
    }
  });
}