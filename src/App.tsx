import React, { useEffect } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Sidebar, BottomNav } from '@/components/Navigation';
import { Player } from '@/components/Player';
import { LyricsPanel } from '@/components/LyricsPanel';
import { QueuePanel } from '@/components/QueuePanel';
import { AudioEngine } from '@/components/AudioEngine';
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
import { AddToPlaylistModal } from '@/components/AddToPlaylistModal';
import { useLibraryStore } from '@/store/libraryStore';
import { useTrackerStore } from '@/store/trackerStore';
import { auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';

import { queryClient } from '@/lib/queryClient';

function AppContent() {
  const queryClient = useQueryClient();
  const { loadLibrary } = useLibraryStore();

  useEffect(() => {
    loadLibrary();
    useTrackerStore.getState().loadEvents();

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        useTrackerStore.getState().syncFromFirebase();
        
        // Sync cloud library to local indexedDB, then update Zustand state
        const { syncNonRealtimeData, setupRealtimeSync } = await import('@/lib/librarySync');
        await syncNonRealtimeData();
        setupRealtimeSync(() => {
          useLibraryStore.getState().loadLibrary();
        });
        
        // Invalidate react-query cache to refresh recent/history
        queryClient.invalidateQueries();
      } else {
        const { cleanupRealtimeSync } = await import('@/lib/librarySync');
        cleanupRealtimeSync();
      }
    });

    return () => {
      unsubscribe();
      import('@/lib/librarySync').then(m => m.cleanupRealtimeSync()).catch(() => {});
    };
  }, []);

  return (
    <div className="relative h-dvh bg-surface-0 flex flex-col overflow-hidden">
      {/* Hidden audio engine */}
      <AudioEngine />
      <AddToPlaylistModal />

      {/* Desktop layout */}
      <div className="hidden lg:grid relative z-10" style={{ gridTemplateColumns: 'var(--sidebar-width) 1fr', gridTemplateRows: '1fr var(--player-height)', height: '100dvh' }}>
        <Sidebar />
        <main className="overflow-hidden flex flex-col" style={{ gridRow: '1', gridColumn: '2' }}>
          <div className="flex-1 overflow-hidden">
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
              </Routes>
            </AnimatePresence>
          </div>
        </main>
        {/* Player spans full width on bottom */}
        <div style={{ gridColumn: '1 / -1' }}>
          <Player />
        </div>
      </div>

      {/* Mobile layout */}
      <div
        className="lg:hidden relative z-10 flex flex-col"
        style={{ height: '100dvh', paddingBottom: 'calc(var(--player-height) + var(--nav-height) + env(safe-area-inset-bottom, 0px))' }}
      >
        <main className="flex-1 overflow-hidden">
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
          </Routes>
        </main>
      </div>

      {/* Fixed bottom: Player sits ABOVE the bottom nav */}
      <div className="lg:hidden fixed left-0 right-0 z-40" style={{ bottom: 'var(--nav-height)' }}>
        <Player />
      </div>
      <BottomNav />

      {/* Sliding panels */}
      <div className="hidden lg:block">
        <LyricsPanel />
        <QueuePanel />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <AppContent />
      </HashRouter>
    </QueryClientProvider>
  );
}
