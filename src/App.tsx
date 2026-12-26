import React, { useEffect } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { Sidebar, BottomNav } from '@/components/Navigation';
import { Player } from '@/components/Player';
import { LyricsPanel } from '@/components/LyricsPanel';
import { QueuePanel } from '@/components/QueuePanel';
import { AudioEngine } from '@/components/AudioEngine';
import { ToastContainer } from '@/components/ToastContainer';
import { HomePage } from '@/pages/Home';
import { SearchPage } from '@/pages/Search';
import { LibraryPage } from '@/pages/Library';
import { DownloadsPage } from '@/pages/Downloads';
import { AlbumPage } from '@/pages/Album';
import { PlaylistPage } from '@/pages/Playlist';
import { LocalPlaylistPage } from '@/pages/LocalPlaylist';
import { ArtistPage } from '@/pages/Artist';
import { YouTubeChannelPage } from '@/pages/YouTubeChannel';
import { YouTubePlaylistPage } from '@/pages/YouTubePlaylist';
import { Tracker } from '@/pages/Tracker';
import { YTMusicAlbumPage } from '@/pages/YTMusicAlbum';
import { YTMusicArtistPage } from '@/pages/YTMusicArtist';
import { YTMusicPlaylistPage } from '@/pages/YTMusicPlaylist';
import { DiscoverChartPage } from '@/pages/DiscoverChart';
import { AddToPlaylistModal } from '@/components/AddToPlaylistModal';
import { SongCreditsModal } from '@/components/SongCreditsModal';
import { DownloadQueueModal } from '@/components/DownloadQueueModal';
import { useLibraryStore } from '@/store/libraryStore';
import { useTrackerStore } from '@/store/trackerStore';
import { useDownloadStore } from '@/store/downloadStore';
import { auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { queryClient } from '@/lib/queryClient';
import { useMobileBackButton } from '@/hooks/useMobileBackButton';

function AppContent() {
  const loadLibrary = useLibraryStore(s => s.loadLibrary);
  useMobileBackButton();

  useEffect(() => {
    loadLibrary();
    useTrackerStore.getState().loadEvents();
    useDownloadStore.getState().initDownloads();

    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (user) {
        useTrackerStore.getState().syncFromFirebase();

        const { syncNonRealtimeData, setupRealtimeSync } = await import('@/lib/librarySync');
        await syncNonRealtimeData();
        setupRealtimeSync(() => {
          useLibraryStore.getState().loadLibrary();
        });

        queryClient.invalidateQueries({
          predicate: q =>
            q.queryKey[0] !== 'discover-home' &&
            q.queryKey[0] !== 'discover-chart' &&
            q.queryKey[0] !== 'youtube-recommendations',
        });
      } else {
        const { cleanupRealtimeSync } = await import('@/lib/librarySync');
        cleanupRealtimeSync();
      }
    });

    return () => {
      unsubscribe();
      import('@/lib/librarySync')
        .then(m => m.cleanupRealtimeSync())
        .catch(() => {});
    };
  }, [loadLibrary]);

  return (
    <div className="relative h-dvh min-h-[100dvh] bg-surface-0 overflow-hidden flex flex-col lg:grid lg:grid-cols-[var(--sidebar-width)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)_auto]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[400] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-brand-500 focus:text-white focus:font-semibold focus:text-sm focus:shadow-glow"
      >
        Skip to main content
      </a>

      {/* Hidden audio engine & global modals */}
      <AudioEngine />
      <AddToPlaylistModal />
      <SongCreditsModal />
      <DownloadQueueModal />

      {/* Desktop sidebar (grid col 1, row 1) */}
      <div className="hidden lg:block lg:row-start-1 lg:col-start-1 relative z-10 h-full overflow-hidden">
        <Sidebar />
      </div>

      {/* Unified main content */}
      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 flex-1 min-h-0 overflow-hidden flex flex-col pt-[env(safe-area-inset-top,0px)] lg:pt-0 lg:row-start-1 lg:col-start-2 outline-none"
      >
        <div className="flex-1 min-h-0 overflow-hidden">
          <AnimatePresence mode="wait">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/library" element={<LibraryPage />} />
              <Route path="/downloads" element={<DownloadsPage />} />
              <Route path="/tracker" element={<Tracker />} />
              <Route path="/album/:id" element={<AlbumPage />} />
              <Route path="/playlist/:id" element={<PlaylistPage />} />
              <Route path="/local-playlist/:id" element={<LocalPlaylistPage />} />
              <Route path="/artist/:id" element={<ArtistPage />} />
              <Route path="/youtube/channel/:id" element={<YouTubeChannelPage />} />
              <Route path="/youtube/playlist/:id" element={<YouTubePlaylistPage />} />
              <Route path="/ytmusic/album/:id" element={<YTMusicAlbumPage />} />
              <Route path="/ytmusic/artist/:id" element={<YTMusicArtistPage />} />
              <Route path="/ytmusic/playlist/:id" element={<YTMusicPlaylistPage />} />
              <Route path="/discover/:id" element={<DiscoverChartPage />} />
            </Routes>
          </AnimatePresence>
        </div>
      </main>

      {/* Single Player mount: flex-stacked right above BottomNav on mobile, grid row 2 full-width on desktop */}
      <div className="shrink-0 relative z-40 lg:col-span-full lg:row-start-2 lg:z-10">
        <Player />
      </div>

      <BottomNav />

      {/* Sliding panels */}
      <div className="hidden lg:block">
        <LyricsPanel />
        <QueuePanel />
      </div>

      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <HashRouter>
          <AppContent />
        </HashRouter>
      </QueryClientProvider>
    </MotionConfig>
  );
}
