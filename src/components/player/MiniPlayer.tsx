import { motion } from 'framer-motion';
import { Play, Pause, SkipBack, SkipForward, Heart } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { clsx } from 'clsx';
import { ArtworkImage } from '../ArtworkImage';
import { MarqueeText } from '../MarqueeText';
import { usePlayerStore } from '@/store/playerStore';
import type { Song } from '@/types/media';
import { decodeHtml } from '@/utils/text';

function MiniProgressBar() {
  const { currentTime, duration } = usePlayerStore(
    useShallow(s => ({
      currentTime: s.currentTime,
      duration: s.duration,
    }))
  );

  const progress = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  return (
    <div className="absolute top-0 left-0 right-0 h-0.5 bg-white/10 z-10" aria-hidden="true">
      <div
        className="h-full bg-gradient-to-r from-brand-400 to-purple-500 transition-all duration-300"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}

export interface MiniPlayerProps {
  currentSong: Song;
  liked: boolean;
  onOpenFullPlayer: () => void;
  onToggleLike: () => void;
}

export function MiniPlayer({
  currentSong,
  liked,
  onOpenFullPlayer,
  onToggleLike,
}: MiniPlayerProps) {
  const { isPlaying, isLoading, isBuffering, togglePlay, playPrev, playNext } = usePlayerStore(
    useShallow(s => ({
      isPlaying: s.isPlaying,
      isLoading: s.isLoading,
      isBuffering: s.isBuffering,
      togglePlay: s.togglePlay,
      playPrev: s.playPrev,
      playNext: s.playNext,
    }))
  );

  const decodedTitle = decodeHtml(currentSong.title);

  return (
    <motion.div
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="glass-player relative lg:hidden"
      style={{ height: 'var(--player-height)' }}
    >
      {/* Ambient album art background */}
      {currentSong.albumArt && (
        <div
          className="absolute inset-0 opacity-15 bg-cover bg-center pointer-events-none"
          style={{ backgroundImage: `url(${currentSong.albumArt})`, filter: 'blur(40px)' }}
        />
      )}

      <MiniProgressBar />

      {/* Mini player content */}
      <div className="relative z-10 flex items-center gap-2 px-3 h-full">
        {/* LEFT: Album Art + Title — opens full player */}
        <button
          type="button"
          className="flex items-center gap-2.5 flex-1 min-w-0 text-left rounded-xl active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          onClick={onOpenFullPlayer}
          aria-label="Open full player"
        >
          <div className="relative flex-shrink-0">
            <ArtworkImage
              src={currentSong.albumArt}
              fallbackId={currentSong.id}
              alt={decodedTitle}
              loading="eager"
              className={clsx(
                'w-11 h-11 rounded-xl object-cover shadow-lg',
                isPlaying ? 'art-spinning' : 'art-spinning paused'
              )}
            />
            {(isLoading || isBuffering) && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/50">
                <div className="w-4 h-4 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0 overflow-hidden">
            <MarqueeText text={currentSong.title} className="text-white font-semibold text-sm leading-tight" />
            <MarqueeText text={currentSong.artist} className="text-white/60 text-xs mt-0.5" />
          </div>
        </button>

        {/* RIGHT: Action buttons — do NOT open full player */}
        <div className="flex items-center gap-0.5 flex-shrink-0">
          <button
            type="button"
            onClick={playPrev}
            className="inline-flex items-center justify-center w-9 h-11 rounded-full text-white/70 active:scale-[0.96] transition-transform touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
            aria-label="Previous track"
          >
            <SkipBack size={19} />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            className="w-10 h-10 rounded-full flex items-center justify-center bg-white text-surface-0 active:scale-[0.96] transition-transform shadow-glow-sm flex-shrink-0 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={19} /> : <Play size={19} className="translate-x-0.5" />}
          </button>

          <button
            type="button"
            onClick={playNext}
            className="inline-flex items-center justify-center w-9 h-11 rounded-full text-white/70 active:scale-[0.96] transition-transform touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
            aria-label="Next track"
          >
            <SkipForward size={19} />
          </button>

          <button
            type="button"
            onClick={onToggleLike}
            className={clsx(
              'inline-flex items-center justify-center w-9 h-11 rounded-full active:scale-[0.96] transition-transform touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              liked ? 'text-red-400' : 'text-white/60'
            )}
            aria-label={liked ? 'Remove from liked songs' : 'Like song'}
            aria-pressed={liked}
          >
            <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>
    </motion.div>
  );
}
