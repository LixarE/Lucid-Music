import { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { App } from '@capacitor/app';
import { useDownloadStore } from '@/store/downloadStore';
import { useTimerStore } from '@/store/timerStore';
import { usePlayerStore } from '@/store/playerStore';
import { useToastStore } from '@/store/toastStore';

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

      // 2b. Close fullscreen lyrics in mobile player if open
      if (state.showFullscreenLyrics) {
        state.setShowFullscreenLyrics(false);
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
      const isRootTab =
        currentPath === '/' ||
        currentPath === '/search' ||
        currentPath === '/library' ||
        currentPath === '/downloads' ||
        currentPath === '/tracker';

      if (!isRootTab) {
        navigate(-1);
        return;
      }

      if (currentPath !== '/') {
        navigate('/');
        return;
      }

      // Double-tap back at Home root exits cleanly
      const now = Date.now();
      if (now - lastBackPress < 2000) {
        App.exitApp().catch(() => {});
      } else {
        lastBackPress = now;
        useToastStore.getState().showToast('Press back again to exit', 'info');
      }
    };

    const listenerPromise = App.addListener('backButton', () => {
      handleBackAction();
    });

    const handlePopState = () => {
      const state = usePlayerStore.getState();
      if (state.showFullPlayer || state.showCredits || state.showInlineCredits || state.showFullscreenLyrics || state.songToAdd) {
        if (state.showCredits) state.closeCredits();
        else if (state.showInlineCredits) state.closeInlineCredits();
        else if (state.showFullscreenLyrics) state.setShowFullscreenLyrics(false);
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
