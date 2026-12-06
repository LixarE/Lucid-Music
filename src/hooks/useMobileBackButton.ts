import { useDownloadStore } from '@/store/downloadStore';
import { useTimerStore } from '@/store/timerStore';
import { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { App } from '@capacitor/app';
import { usePlayerStore } from '@/store/playerStore';

export function useMobileBackButton() {
  const navigate = useNavigate();
  const location = useLocation();

  const locationRef = useRef(location);
  locationRef.current = location;

  useEffect(() => {
    let lastBackPress = 0;

    const handleBackAction = () => {
      // 0a. Close download queue modal if open
      if (useDownloadStore.getState().isQueueOpen) {
        useDownloadStore.getState().setQueueOpen(false);
        return;
      }

      // 0b. Close timer modal if open
      if (useTimerStore.getState().showTimerModal) {
        useTimerStore.getState().setShowTimerModal(false);
        return;
      }

      const state = usePlayerStore.getState();

      // 1. Close song credits modal if open
      if (state.showCredits) {
        state.closeCredits();
        return;
      }

      // 1b. Close inline song credits in mobile player if open
      if (state.showInlineCredits) {
        state.closeInlineCredits();
        return;
      }

      // 2. Close add-to-playlist modal if open
      if (state.songToAdd) {
        state.setSongToAdd(null);
        return;
      }

      // 3. Close mobile full-screen player if open
      if (state.showFullPlayer) {
        state.setShowFullPlayer(false);
        return;
      }

      // 4. Close queue if open
      if (state.showQueue) {
        state.toggleQueue();
        return;
      }

      // 5. Close lyrics if open
      if (state.showLyrics) {
        state.toggleLyrics();
        return;
      }

      // 6. Router navigation
      const currentPath = locationRef.current.pathname;
      const isRootTab = (
        currentPath === '/' ||
        currentPath === '/search' ||
        currentPath === '/library' ||
        currentPath === '/downloads' ||
        currentPath === '/tracker'
      );

      // If user is on a sub-page (e.g. an album, playlist, artist, channel):
      // Navigate back to the previous screen (the last place they were)
      if (!isRootTab) {
        navigate(-1);
        return;
      }

      // If user is on a non-home root tab, navigate to Home
      if (currentPath !== '/') {
        navigate('/');
        return;
      }

      // If user is at Home root, double-tap back exits app cleanly
      const now = Date.now();
      if (now - lastBackPress < 2000) {
        App.exitApp().catch(() => {});
      } else {
        lastBackPress = now;
        const toast = document.createElement('div');
        toast.className = 'fixed bottom-24 left-1/2 -translate-x-1/2 bg-black/80 text-white text-xs px-4 py-2 rounded-full border border-white/10 z-[300] shadow-xl pointer-events-none transition-opacity duration-300';
        toast.innerText = 'Press back again to exit';
        document.body.appendChild(toast);
        setTimeout(() => {
          toast.style.opacity = '0';
          setTimeout(() => toast.remove(), 300);
        }, 1500);
      }
    };

    // Register Capacitor native Android back button listener
    const listenerPromise = App.addListener('backButton', () => {
      handleBackAction();
    });

    // Handle browser popstate
    const handlePopState = () => {
      const state = usePlayerStore.getState();
      if (state.showFullPlayer || state.showCredits || state.showInlineCredits || state.songToAdd) {
        if (state.showCredits) state.closeCredits();
        else if (state.showInlineCredits) state.closeInlineCredits();
        else if (state.songToAdd) state.setSongToAdd(null);
        else if (state.showFullPlayer) state.setShowFullPlayer(false);
      }
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      listenerPromise.then(h => h.remove()).catch(() => {});
      window.removeEventListener('popstate', handlePopState);
    };
  }, [navigate]);
}
