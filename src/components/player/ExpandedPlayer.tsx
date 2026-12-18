import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Download,
  ListMusic,
  Mic2,
  ChevronDown,
  Plus,
  CheckCircle2,
  Info,
  Timer,
  Loader2,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { clsx } from 'clsx';
import { ArtworkImage } from '../ArtworkImage';
import { MarqueeText } from '../MarqueeText';
import { MobileCredits } from '../MobileCredits';
import { useScrubBar } from '@/hooks/useScrubBar';
import { usePlayerStore } from '@/store/playerStore';
import { formatTimerBadge, formatTimerDisplay, useTimerStore } from '@/store/timerStore';
import type { Song } from '@/types/media';
import { decodeHtml } from '@/utils/text';
import { MobileLyrics } from './MobileLyrics';
import { MobileQueue } from './MobileQueue';
import { formatTime } from './formatTime';
import type { PlayerDownloadState, PlayerTimerState } from './types';

function ExpandedSeekBar() {
  const { currentTime, duration, seek } = usePlayerStore(
    useShallow(s => ({
      currentTime: s.currentTime,
      duration: s.duration,
      seek: s.seek,
    }))
  );

  const hasDuration = duration > 0;
  const { trackRef, ratio, handlers } = useScrubBar({
    value: hasDuration ? currentTime / duration : 0,
    step: hasDuration ? Math.min(1, 5 / duration) : 0.05,
    largeStep: hasDuration ? Math.min(1, 15 / duration) : 0.1,
    disabled: !hasDuration,
    onCommit: nextRatio => {
      if (duration > 0) {
        seek(nextRatio * duration);
      }
    },
  });

  const displayProgress = ratio * 100;
  const displayTime = ratio * duration;

  return (
    <div className="px-8 pb-2">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Seek playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration) || 0}
        aria-valuenow={Math.round(displayTime)}
        aria-valuetext={`${formatTime(displayTime)} of ${formatTime(duration)}`}
        aria-disabled={!hasDuration}
        className="relative h-11 flex items-center cursor-pointer touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
        {...handlers}
      >
        <div ref={trackRef} className="w-full h-1.5 bg-white/15 rounded-full relative">
          <div
            className="absolute inset-y-0 left-0 rounded-full"
            style={{
              width: `${displayProgress}%`,
              background: 'linear-gradient(90deg, #3d5eff, #7c3aed)',
            }}
          />
          <div
            className="absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white shadow-lg"
            style={{ left: `calc(${displayProgress}% - 10px)` }}
          />
        </div>
      </div>
      <div className="flex justify-between mt-1">
        <span className="text-white/60 text-xs tabular-nums">{formatTime(displayTime)}</span>
        <span className="text-white/60 text-xs tabular-nums">{formatTime(duration)}</span>
      </div>
    </div>
  );
}

export interface ExpandedPlayerProps {
  currentSong: Song;
  liked: boolean;
  download: PlayerDownloadState;
  timer: PlayerTimerState;
  onClose: () => void;
  onAddToPlaylist: () => void;
  onToggleLike: () => void;
}

export function ExpandedPlayer({
  currentSong,
  liked,
  download,
  timer,
  onClose,
  onAddToPlaylist,
  onToggleLike,
}: ExpandedPlayerProps) {
  const {
    isPlaying,
    isLoading,
    isBuffering,
    shuffle,
    repeat,
    showLyrics,
    showQueue,
    showInlineCredits,
    togglePlay,
    playPrev,
    playNext,
    toggleShuffle,
    cycleRepeat,
    toggleLyrics,
    toggleQueue,
    toggleInlineCredits,
  } = usePlayerStore(
    useShallow(s => ({
      isPlaying: s.isPlaying,
      isLoading: s.isLoading,
      isBuffering: s.isBuffering,
      shuffle: s.shuffle,
      repeat: s.repeat,
      showLyrics: s.showLyrics,
      showQueue: s.showQueue,
      showInlineCredits: s.showInlineCredits,
      togglePlay: s.togglePlay,
      playPrev: s.playPrev,
      playNext: s.playNext,
      toggleShuffle: s.toggleShuffle,
      cycleRepeat: s.cycleRepeat,
      toggleLyrics: s.toggleLyrics,
      toggleQueue: s.toggleQueue,
      toggleInlineCredits: s.toggleInlineCredits,
    }))
  );

  const dialogRef = useRef<HTMLDivElement>(null);
  const decodedTitle = decodeHtml(currentSong.title);

  useEffect(() => {
    const dialogEl = dialogRef.current;
    if (dialogEl && !dialogEl.contains(document.activeElement)) {
      dialogEl.focus({ preventScroll: true });
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (
        useTimerStore.getState().showTimerModal ||
        usePlayerStore.getState().songToAdd ||
        usePlayerStore.getState().showFullscreenLyrics
      ) {
        return;
      }
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const downloadLabel = download.isDownloaded
    ? 'Downloaded'
    : download.isDownloading
    ? `Downloading (${Math.round(download.progress)}%)`
    : download.isQueued
    ? 'Queued for download'
    : 'Download song';

  const timerLabel = timer.isActive
    ? `Sleep timer: ${formatTimerDisplay(timer.remainingSeconds, timer.stopAtEndOfTrack)}`
    : 'Sleep timer';

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
      tabIndex={-1}
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'tween', ease: 'easeOut', duration: 0.3 }}
      className="fixed inset-0 z-[200] lg:hidden overflow-y-auto overscroll-contain bg-black scrollbar-none outline-none"
    >
      {/* Ambient glow from album art */}
      {currentSong.albumArt && (
        <div
          className="fixed inset-0 opacity-20 bg-cover bg-top pointer-events-none"
          style={{
            backgroundImage: `url(${currentSong.albumArt})`,
            filter: 'blur(80px)',
            transform: 'scale(1.1)',
          }}
        />
      )}

      <div className="relative z-10 flex flex-col min-h-[100dvh] safe-area-insets pb-12">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-4 pb-2">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 active:scale-[0.96] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
            aria-label="Close full player"
          >
            <ChevronDown size={22} />
          </button>
          <div className="flex flex-col items-center">
            <div className="w-10 h-1 rounded-full bg-white/20 mb-1" />
            <span className="text-white/60 text-xs font-medium uppercase tracking-widest">
              Now Playing
            </span>
          </div>
          <button
            type="button"
            onClick={onAddToPlaylist}
            className="w-10 h-10 flex items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 active:scale-[0.96] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
            aria-label="Add to playlist"
          >
            <Plus size={20} />
          </button>
        </div>

        {/* Album Art / Lyrics */}
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-6 min-h-[50vh]">
          <AnimatePresence mode="wait">
            {showLyrics ? (
              <motion.div
                key="lyrics"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-xs aspect-square"
              >
                <MobileLyrics currentSong={currentSong} />
              </motion.div>
            ) : (
              <motion.div
                key="art"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: isPlaying ? 1 : 0.9 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
                className="w-full max-w-xs aspect-square"
              >
                <ArtworkImage
                  src={currentSong.albumArt}
                  fallbackId={currentSong.id}
                  alt={decodedTitle}
                  loading="eager"
                  className="w-full h-full rounded-3xl object-cover shadow-[0_20px_80px_rgba(0,0,0,0.8),0_0_40px_rgba(61,94,255,0.2)]"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Song Info + Like */}
        <div className="px-8 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0 overflow-hidden">
              <MarqueeText
                text={currentSong.title}
                className="text-white font-bold text-2xl leading-tight"
                speed={32}
              />
              <MarqueeText
                text={currentSong.artist}
                className="text-white/60 text-base mt-1"
                speed={28}
              />
            </div>
            <button
              type="button"
              onClick={onToggleLike}
              className={clsx(
                'w-12 h-12 flex items-center justify-center rounded-full flex-shrink-0 mt-1 active:scale-[0.96] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                liked ? 'bg-red-500/20 text-red-400' : 'bg-white/10 text-white/60 hover:text-white'
              )}
              aria-label={liked ? 'Remove from liked songs' : 'Like song'}
              aria-pressed={liked}
            >
              <Heart size={22} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>

        <ExpandedSeekBar />

        {/* Main Controls */}
        <div className="px-8 pb-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={toggleShuffle}
              className={clsx(
                'w-12 h-12 flex items-center justify-center rounded-full active:scale-[0.96] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                shuffle ? 'text-brand-400 bg-brand-500/10' : 'text-white/60 hover:text-white'
              )}
              aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
              aria-pressed={shuffle}
            >
              <Shuffle size={22} />
            </button>

            <button
              type="button"
              onClick={playPrev}
              className="w-14 h-14 flex items-center justify-center rounded-full text-white active:scale-[0.96] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
              aria-label="Previous track"
            >
              <SkipBack size={28} />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              className="rounded-full flex items-center justify-center bg-white text-surface-0 active:scale-[0.96] transition-transform shadow-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
              style={{ width: 72, height: 72 }}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isLoading || isBuffering ? (
                <div className="w-6 h-6 border-2 border-surface-0 border-t-transparent rounded-full animate-spin" />
              ) : isPlaying ? (
                <Pause size={30} />
              ) : (
                <Play size={30} className="translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={playNext}
              className="w-14 h-14 flex items-center justify-center rounded-full text-white active:scale-[0.96] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
              aria-label="Next track"
            >
              <SkipForward size={28} />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              className={clsx(
                'w-12 h-12 flex items-center justify-center rounded-full active:scale-[0.96] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                repeat !== 'off' ? 'text-brand-400 bg-brand-500/10' : 'text-white/60 hover:text-white'
              )}
              aria-label={`Repeat mode: ${repeat}`}
            >
              {repeat === 'one' ? <Repeat1 size={22} /> : <Repeat size={22} />}
            </button>
          </div>
        </div>

        {/* Secondary Controls */}
        <div
          className="px-4 sm:px-8 pb-8"
          style={{ paddingBottom: 'max(2rem, calc(env(safe-area-inset-bottom, 0px) + 2rem))' }}
        >
          <div className="flex items-center justify-between bg-white/5 rounded-2xl border border-white/10 py-2.5 px-2 gap-1">
            {/* Lyrics */}
            <button
              type="button"
              onClick={toggleLyrics}
              className={clsx(
                'flex flex-col items-center gap-1 py-1.5 px-1 rounded-xl active:scale-[0.96] transition-all flex-1 min-w-0 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                showLyrics ? 'text-brand-400 bg-brand-500/10' : 'text-white/60 hover:bg-white/10'
              )}
              aria-label="Toggle lyrics"
              aria-pressed={showLyrics}
            >
              <Mic2 size={20} />
              <span className="text-[10px] font-medium truncate max-w-full">Lyrics</span>
            </button>

            {/* Queue */}
            <button
              type="button"
              onClick={toggleQueue}
              className={clsx(
                'flex flex-col items-center gap-1 py-1.5 px-1 rounded-xl active:scale-[0.96] transition-all flex-1 min-w-0 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                showQueue ? 'text-brand-400 bg-brand-500/10' : 'text-white/60 hover:bg-white/10'
              )}
              aria-label="Toggle queue"
              aria-pressed={showQueue}
            >
              <ListMusic size={20} />
              <span className="text-[10px] font-medium truncate max-w-full">Queue</span>
            </button>

            {/* Timer */}
            <button
              type="button"
              onClick={timer.onOpenModal}
              className={clsx(
                'flex flex-col items-center gap-1 py-1.5 px-1 rounded-xl active:scale-[0.96] transition-all flex-1 min-w-0 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                timer.isActive ? 'text-brand-400 bg-brand-500/10' : 'text-white/60 hover:bg-white/10'
              )}
              aria-label={timerLabel}
            >
              <div className="relative flex items-center justify-center">
                <Timer size={20} className={timer.isActive ? 'text-brand-400 animate-pulse' : ''} />
                {timer.isActive && (
                  <span className="absolute -top-1.5 -right-3.5 bg-brand-500 text-white font-extrabold tabular-nums text-[8px] px-1 py-0.5 rounded-full leading-none shadow min-w-[15px] text-center">
                    {formatTimerBadge(timer.remainingSeconds, timer.stopAtEndOfTrack)}
                  </span>
                )}
              </div>
              <span
                className={clsx(
                  'text-[10px] font-medium tabular-nums truncate max-w-full',
                  timer.isActive && 'text-brand-300 font-bold font-mono tracking-tight'
                )}
              >
                {timer.isActive
                  ? formatTimerDisplay(timer.remainingSeconds, timer.stopAtEndOfTrack)
                  : 'Timer'}
              </span>
            </button>

            {/* Download */}
            <button
              type="button"
              onClick={download.onDownload}
              disabled={download.isDownloaded || download.isDownloading || download.isQueued}
              className={clsx(
                'flex flex-col items-center gap-1 py-1.5 px-1 rounded-xl active:scale-[0.96] transition-all flex-1 min-w-0 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                download.isDownloaded
                  ? 'text-green-400'
                  : download.isDownloading
                  ? 'text-brand-400'
                  : download.isQueued
                  ? 'text-brand-300'
                  : 'text-white/60 hover:bg-white/10'
              )}
              aria-label={downloadLabel}
            >
              {download.isDownloaded ? (
                <CheckCircle2 size={20} />
              ) : download.isDownloading ? (
                <Loader2 size={20} className="animate-spin text-brand-400" />
              ) : (
                <Download size={20} />
              )}
              <span className="text-[10px] font-medium tabular-nums truncate max-w-full">
                {download.isDownloaded
                  ? 'Saved'
                  : download.isDownloading
                  ? `${Math.round(download.progress)}%`
                  : download.isQueued
                  ? 'Queued'
                  : 'Download'}
              </span>
            </button>

            {/* Credits */}
            <button
              type="button"
              onClick={toggleInlineCredits}
              className={clsx(
                'flex flex-col items-center gap-1 py-1.5 px-1 rounded-xl active:scale-[0.96] transition-all flex-1 min-w-0 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                showInlineCredits ? 'text-brand-400 bg-brand-500/10' : 'text-white/60 hover:bg-white/10'
              )}
              aria-label="Toggle song credits"
              aria-pressed={showInlineCredits}
            >
              <Info size={20} />
              <span className="text-[10px] font-medium truncate max-w-full">Credits</span>
            </button>
          </div>
        </div>

        {/* Queue List */}
        <AnimatePresence>
          {showQueue && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <MobileQueue />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Credits Section */}
        <AnimatePresence>
          {showInlineCredits && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <MobileCredits currentSong={currentSong} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
