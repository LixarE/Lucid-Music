import { create } from 'zustand';

export type ToastVariant = 'info' | 'success' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ToastState {
  toasts: ToastItem[];
  showToast: (message: string, variant?: ToastVariant) => void;
  dismissToast: (id: string) => void;
}

const TOAST_DURATION_MS = 2400;
const activeTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearToastTimer(id: string) {
  const existing = activeTimers.get(id);
  if (existing) {
    clearTimeout(existing);
    activeTimers.delete(id);
  }
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],

  showToast: (message, variant = 'info') => {
    const trimmed = message.trim();
    if (!trimmed) return;

    const existing = get().toasts.find(t => t.message === trimmed);
    const id = existing ? existing.id : crypto.randomUUID();

    clearToastTimer(id);

    set(state => {
      const filtered = state.toasts.filter(t => t.id !== id);
      return {
        toasts: [...filtered.slice(-2), { id, message: trimmed, variant }],
      };
    });

    const timer = setTimeout(() => {
      activeTimers.delete(id);
      set(state => ({
        toasts: state.toasts.filter(t => t.id !== id),
      }));
    }, TOAST_DURATION_MS);

    activeTimers.set(id, timer);
  },

  dismissToast: (id) => {
    clearToastTimer(id);
    set(state => ({
      toasts: state.toasts.filter(t => t.id !== id),
    }));
  },
}));
