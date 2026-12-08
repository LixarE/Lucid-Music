import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Download,
  ListMusic,
  Mic2,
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
import { useScrubBar } from '@/hooks/useScrubBar';
import { usePlayerStore } from '@/store/playerStore';
import { formatTimerBadge, formatTimerDisplay } from '@/store/timerStore';
import type { Song } from '@/types/media';
import { decodeHtml } from '@/utils/text';
import { formatTime } from './formatTime';
import type { PlayerDownloadState, PlayerTimerState } from './types';

function DesktopSeekBar() {
  const { currentTime, duration, seek } = usePlayerStore(
    useShallow(s => ({
      currentTime: s.currentTime,
      duration: s.duration,
      seek: s.seek,
    }))
  );

  const hasDuration = duration > 0;
  const { trackRef, isDragging, ratio, handlers } = useScrubBar({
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
    <div
      role="slider"
      tabIndex={0}
      aria-label="Seek playback position"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration) || 0}
      aria-valuenow={Math.round(displayTime)}
      aria-valuetext={`${formatTime(displayTime)} of ${formatTime(duration)}`}
      aria-disabled={!hasDuration}
      className="absolute -top-2 left-0 right-0 h-5 cursor-pointer group z-20 flex items-center touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      {...handlers}
    >
      <div ref={trackRef} className="w-full bg-white/20 h-1 relative overflow-visible">
        <div
          className="absolute top-0 left-0 bottom-0 bg-brand-400"
          style={{ width: `${displayProgress}%` }}
        />
        <div
          className={clsx(
            'absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-glow-sm transition-opacity',
            isDragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
          )}
          style={{ left: `calc(${displayProgress}% - 6px)` }}
        />
      </div>
    </div>
  );
}

function PlaybackTime() {
  const { currentTime, duration } = usePlayerStore(
    useShallow(s => ({
      currentTime: s.currentTime,
      duration: s.duration,
    }))
  );

  return (
    <span className="text-white/60 text-xs tabular-nums hidden lg:block">
      {formatTime(currentTime)} / {formatTime(duration)}
    </span>
  );
}

function VolumeControl() {
  const { volume, isMuted, setVolume, toggleMute } = usePlayerStore(
    useShallow(s => ({
      volume: s.volume,
      isMuted: s.isMuted,
      setVolume: s.setVolume,
      toggleMute: s.toggleMute,
    }))
  );

  const [isHovering, setIsHovering] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const effectiveVolume = isMuted ? 0 : volume;
  const { trackRef, isDragging, ratio, handlers } = useScrubBar({
    value: effectiveVolume,
    step: 0.05,
    largeStep: 0.1,
    onChange: setVolume,
    onCommit: setVolume,
  });

  const showSlider = isHovering || isFocused || isDragging;
  const volumePercent = Math.round(ratio * 100);

  return (
    <div
      className="relative hidden md:flex items-center gap-2"
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocused(false);
        }
      }}
    >
      <button
        type="button"
        onClick={toggleMute}
        aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
        aria-pressed={isMuted || volume === 0}
        className="btn-icon w-8 h-8 text-white/60 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      >
        {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
      </button>
      <AnimatePresence>
        {showSlider && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 80, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div
              role="slider"
              tabIndex={0}
              aria-label="Volume"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={volumePercent}
              aria-valuetext={`${volumePercent}%`}
              className="h-6 flex items-center cursor-pointer group touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
              {...handlers}
            >
              <div
                ref={trackRef}
                className="w-20 bg-white/20 h-1.5 rounded-full relative overflow-visible"
              >
                <div
                  className="absolute top-0 left-0 bottom-0 bg-brand-400 group-hover:bg-brand-300 transition-colors rounded-full"
                  style={{ width: `${volumePercent}%` }}
                />
                <div
                  className={clsx(
                    'absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-sm transition-opacity',
                    isDragging
                      ? 'opacity-100'
                      : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
                  )}
                  style={{ left: `calc(${volumePercent}% - 5px)` }}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export interface PlayerBarProps {
  currentSong: Song;
  liked: boolean;
  download: PlayerDownloadState;
  timer: PlayerTimerState;
  onToggleLike: () => void;
  onAddToPlaylist: () => void;
}

export function PlayerBar({
  currentSong,
  liked,
  download,
  timer,
  onToggleLike,
  onAddToPlaylist,
}: PlayerBarProps) {
  const {
    isPlaying,
    isLoading,
    isBuffering,
    shuffle,
    repeat,
    showLyrics,
    showQueue,
    showCredits,
    togglePlay,
    playPrev,
    playNext,
    toggleShuffle,
    cycleRepeat,
    toggleLyrics,
    toggleQueue,
    toggleCredits,
  } = usePlayerStore(
    useShallow(s => ({
      isPlaying: s.isPlaying,
      isLoading: s.isLoading,
      isBuffering: s.isBuffering,
      shuffle: s.shuffle,
      repeat: s.repeat,
      showLyrics: s.showLyrics,
      showQueue: s.showQueue,
      showCredits: s.showCredits,
      togglePlay: s.togglePlay,
      playPrev: s.playPrev,
      playNext: s.playNext,
      toggleShuffle: s.toggleShuffle,
      cycleRepeat: s.cycleRepeat,
      toggleLyrics: s.toggleLyrics,
      toggleQueue: s.toggleQueue,
      toggleCredits: s.toggleCredits,
    }))
  );

  const decodedTitle = decodeHtml(currentSong.title);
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
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="glass-player relative hidden lg:block"
    >
      {/* Blurred background from album art */}
      {currentSong.albumArt && (
        <div
          className="absolute inset-0 opacity-10 bg-cover bg-center pointer-events-none"
          style={{ backgroundImage: `url(${currentSong.albumArt})`, filter: 'blur(60px)' }}
        />
      )}

      <DesktopSeekBar />

      <div className="relative px-4 h-[var(--player-height)] flex items-center gap-4">
        {/* Album Art + Info */}
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="relative flex-shrink-0">
            <ArtworkImage
              src={currentSong.albumArt}
              fallbackId={currentSong.id}
              alt={decodedTitle}
              loading="eager"
              className={clsx(
                'w-14 h-14 rounded-xl object-cover shadow-card',
                isPlaying ? 'art-spinning' : 'art-spinning paused'
              )}
            />
            {(isLoading || isBuffering) && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/40">
                <div className="w-4 h-4 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
          </div>
          <div className="min-w-0 max-w-[200px] xl:max-w-[280px]">
            <MarqueeText text={currentSong.title} className="text-white font-semibold text-sm" />
            <MarqueeText text={currentSong.artist} className="text-white/60 text-xs mt-0.5" />
          </div>
          <button
            type="button"
            onClick={onToggleLike}
            aria-label={liked ? 'Remove from liked songs' : 'Like song'}
            aria-pressed={liked}
            className={clsx(
              'btn-icon w-8 h-8 flex-shrink-0 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              liked ? 'text-red-400' : 'text-white/60'
            )}
          >
            <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            onClick={onAddToPlaylist}
            aria-label="Add to playlist"
            className="btn-icon w-8 h-8 flex-shrink-0 text-white/60 hover:text-white active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            <Plus size={16} />
          </button>
        </div>

        {/* Main Controls */}
        <div className="flex items-center gap-3 flex-shrink-0">
          <button
            type="button"
            onClick={toggleShuffle}
            aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            aria-pressed={shuffle}
            title="Shuffle"
            className={clsx(
              'btn-icon w-8 h-8 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              shuffle ? 'text-brand-400' : 'text-white/60'
            )}
          >
            <Shuffle size={16} />
          </button>
          <button
            type="button"
            onClick={playPrev}
            aria-label="Previous track"
            className="btn-icon w-9 h-9 text-white/70 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            <SkipBack size={20} />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-12 h-12 rounded-full flex items-center justify-center bg-white text-surface-0 hover:scale-105 active:scale-[0.96] transition-all shadow-glow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            {isPlaying ? <Pause size={22} /> : <Play size={22} className="translate-x-0.5" />}
          </button>
          <button
            type="button"
            onClick={playNext}
            aria-label="Next track"
            className="btn-icon w-9 h-9 text-white/70 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            <SkipForward size={20} />
          </button>
          <button
            type="button"
            onClick={cycleRepeat}
            aria-label={`Repeat mode: ${repeat}`}
            title={`Repeat: ${repeat}`}
            className={clsx(
              'btn-icon w-8 h-8 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              repeat !== 'off' ? 'text-brand-400' : 'text-white/60'
            )}
          >
            {repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 flex-1 justify-end min-w-0">
          <PlaybackTime />
          <VolumeControl />

          {/* Download */}
          <button
            type="button"
            onClick={download.onDownload}
            disabled={download.isDownloaded || download.isDownloading || download.isQueued}
            aria-label={downloadLabel}
            title={downloadLabel}
            className={clsx(
              'btn-icon w-8 h-8 relative active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              download.isDownloaded
                ? 'text-green-400 cursor-default'
                : download.isDownloading
                ? 'text-brand-400'
                : download.isQueued
                ? 'text-brand-300'
                : 'text-white/60 hover:text-white'
            )}
          >
            {download.isDownloaded ? (
              <CheckCircle2 size={16} />
            ) : download.isDownloading ? (
              <Loader2 size={16} className="animate-spin text-brand-400" />
            ) : (
              <Download size={16} />
            )}
          </button>

          {/* Lyrics */}
          <button
            type="button"
            onClick={() => {
              toggleLyrics();
              if (!showLyrics && showQueue) toggleQueue();
            }}
            aria-label="Toggle lyrics"
            aria-pressed={showLyrics}
            title="Lyrics"
            className={clsx(
              'btn-icon w-8 h-8 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              showLyrics ? 'text-brand-400' : 'text-white/60'
            )}
          >
            <Mic2 size={16} />
          </button>

          {/* Queue */}
          <button
            type="button"
            onClick={() => {
              toggleQueue();
              if (!showQueue && showLyrics) toggleLyrics();
            }}
            aria-label="Toggle queue"
            aria-pressed={showQueue}
            title="Queue"
            className={clsx(
              'btn-icon w-8 h-8 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              showQueue ? 'text-brand-400' : 'text-white/60'
            )}
          >
            <ListMusic size={16} />
          </button>

          {/* Sleep Timer */}
          <button
            type="button"
            onClick={timer.onOpenModal}
            aria-label={timerLabel}
            title={timerLabel}
            className={clsx(
              'btn-icon w-8 h-8 relative active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              timer.isActive ? 'text-brand-400' : 'text-white/60'
            )}
          >
            <Timer size={16} />
            {timer.isActive && (
              <span className="absolute -top-1 -right-1 bg-brand-500 text-white text-[8px] font-black tabular-nums px-1 py-0.5 rounded-full leading-none shadow">
                {formatTimerBadge(timer.remainingSeconds, timer.stopAtEndOfTrack)}
              </span>
            )}
          </button>

          {/* Credits */}
          <button
            type="button"
            onClick={() => toggleCredits()}
            aria-label="Toggle song credits"
            aria-pressed={showCredits}
            title="Song Credits"
            className={clsx(
              'btn-icon w-8 h-8 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              showCredits ? 'text-brand-400' : 'text-white/60'
            )}
          >
            <Info size={16} />
          </button>
        </div>
      </div>
    </motion.div>
  );
}
