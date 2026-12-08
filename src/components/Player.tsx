import { useCallback, useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Mic2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useDownloadStore } from '@/store/downloadStore';
import { useTimerStore } from '@/store/timerStore';
import { SleepTimerModal } from './SleepTimerModal';
import { PlayerBar } from './player/PlayerBar';
import { MiniPlayer } from './player/MiniPlayer';
import { ExpandedPlayer } from './player/ExpandedPlayer';

export function Player() {
  const { currentSong, showFullPlayer, setShowFullPlayer, setSongToAdd } = usePlayerStore(
    useShallow(s => ({
      currentSong: s.currentSong,
      showFullPlayer: s.showFullPlayer,
      setShowFullPlayer: s.setShowFullPlayer,
      setSongToAdd: s.setSongToAdd,
    }))
  );

  const { toggleLike, isLiked, likedIds } = useLibraryStore(
    useShallow(s => ({ toggleLike: s.toggleLike, isLiked: s.isLiked, likedIds: s.likedIds }))
  );

  const { downloadedIds, isStoreDownloading, downloadingSong, downloadQueue, downloadProgress, addToQueue } =
    useDownloadStore(
      useShallow(s => ({
        downloadedIds: s.downloadedIds,
        isStoreDownloading: s.isDownloading,
        downloadingSong: s.currentSong,
        downloadQueue: s.queue,
        downloadProgress: s.progress,
        addToQueue: s.addToQueue,
      }))
    );

  const { isTimerActive, timerRemaining, stopAtEndOfTrack, setShowTimerModal } = useTimerStore(
    useShallow(s => ({
      isTimerActive: s.isActive,
      timerRemaining: s.remainingSeconds,
      stopAtEndOfTrack: s.stopAtEndOfTrack,
      setShowTimerModal: s.setShowTimerModal,
    }))
  );

  useEffect(() => {
    if (!showFullPlayer) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [showFullPlayer]);

  const isDownloaded = currentSong ? downloadedIds.has(currentSong.id) : false;
  const isDownloading = currentSong ? isStoreDownloading && downloadingSong?.id === currentSong.id : false;
  const isQueued = currentSong ? downloadQueue.some(s => s.id === currentSong.id) : false;

  const handleDownload = useCallback(() => {
    if (!currentSong || isDownloaded || isDownloading || isQueued) return;
    addToQueue(currentSong);
  }, [addToQueue, currentSong, isDownloaded, isDownloading, isQueued]);

  const handleCloseFullPlayer = useCallback(() => setShowFullPlayer(false), [setShowFullPlayer]);

  if (!currentSong) {
    return (
      <div className="glass-player flex items-center justify-center h-[var(--player-height)] text-white/50 text-sm">
        <Mic2 size={16} className="mr-2" />
        No song playing
      </div>
    );
  }

  const liked = likedIds.has(currentSong.id) || isLiked(currentSong.id);
  const downloadState = { isDownloaded, isDownloading, isQueued, progress: downloadProgress, onDownload: handleDownload };
  const timerState = { isActive: isTimerActive, remainingSeconds: timerRemaining, stopAtEndOfTrack, onOpenModal: () => setShowTimerModal(true) };
  const handleToggleLike = () => toggleLike(currentSong);
  const handleAddToPlaylist = () => setSongToAdd(currentSong);

  return (
    <>
      <PlayerBar
        currentSong={currentSong}
        liked={liked}
        download={downloadState}
        timer={timerState}
        onToggleLike={handleToggleLike}
        onAddToPlaylist={handleAddToPlaylist}
      />
      <MiniPlayer
        currentSong={currentSong}
        liked={liked}
        onOpenFullPlayer={() => setShowFullPlayer(true)}
        onToggleLike={handleToggleLike}
      />
      <AnimatePresence>
        {showFullPlayer && (
          <ExpandedPlayer
            currentSong={currentSong}
            liked={liked}
            download={downloadState}
            timer={timerState}
            onClose={handleCloseFullPlayer}
            onAddToPlaylist={handleAddToPlaylist}
            onToggleLike={handleToggleLike}
          />
        )}
      </AnimatePresence>
      <SleepTimerModal />
    </>
  );
}
