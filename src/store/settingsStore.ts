import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  streamingQuality: '320kbps' | '160kbps' | '96kbps';
  downloadQuality: '320kbps' | '160kbps' | '96kbps';
  autoplay: boolean;

  setStreamingQuality: (quality: '320kbps' | '160kbps' | '96kbps') => void;
  setDownloadQuality: (quality: '320kbps' | '160kbps' | '96kbps') => void;
  setAutoplay: (autoplay: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      streamingQuality: '320kbps',
      downloadQuality: '320kbps',
      autoplay: true,

      setStreamingQuality: (streamingQuality) => set({ streamingQuality }),
      setDownloadQuality: (downloadQuality) => set({ downloadQuality }),
      setAutoplay: (autoplay) => set({ autoplay }),
    }),
    {
      name: 'luids-settings',
    }
  )
);
