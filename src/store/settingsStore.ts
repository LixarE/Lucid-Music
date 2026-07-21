import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  streamingQuality: '320kbps' | '160kbps' | '96kbps';
  downloadQuality: '320kbps' | '160kbps' | '96kbps';
  autoplay: boolean;
  downloadLocation: string;

  setStreamingQuality: (quality: '320kbps' | '160kbps' | '96kbps') => void;
  setDownloadQuality: (quality: '320kbps' | '160kbps' | '96kbps') => void;
  setAutoplay: (autoplay: boolean) => void;
  setDownloadLocation: (location: string) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      streamingQuality: '320kbps',
      downloadQuality: '320kbps',
      autoplay: true,
      downloadLocation: '',

      setStreamingQuality: (streamingQuality) => set({ streamingQuality }),
      setDownloadQuality: (downloadQuality) => set({ downloadQuality }),
      setAutoplay: (autoplay) => set({ autoplay }),
      setDownloadLocation: (downloadLocation) => set({ downloadLocation }),
    }),
    {
      name: 'luids-settings',
    }
  )
);
