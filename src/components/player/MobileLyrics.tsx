import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Maximize2, Minimize2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { clsx } from 'clsx';
import { ArtworkImage, FALLBACK_ART } from '../ArtworkImage';
import { getLyrics, type LyricLine, type Lyrics } from '@/api/lyrics';
import { usePlayerStore } from '@/store/playerStore';
import { useScrubBar } from '@/hooks/useScrubBar';
import type { Song } from '@/types/media';
import { decodeHtml } from '@/utils/text';
import { formatTime } from './formatTime';

const LYRICS_FADE_MASK_STYLE = {
  maskImage: 'linear-gradient(to bottom, transparent 0%, black 14%, black 84%, transparent 100%)',
  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 14%, black 84%, transparent 100%)',
};

interface SyncedLyricsListProps {
  lines: LyricLine[];
  fullscreen?: boolean;
}

function SyncedLyricsList({ lines, fullscreen = false }: SyncedLyricsListProps) {
  const currentTime = usePlayerStore(s => s.currentTime);
  const seek = usePlayerStore(s => s.seek);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeLine = useMemo(() => {
    if (!lines.length) return -1;
    return lines.reduce((best, line, i) => (line.time <= currentTime ? i : best), -1);
  }, [lines, currentTime]);

  useEffect(() => {
    if (activeLine < 0) return;
    const el = lineRefs.current[activeLine];
    const container = containerRef.current;
    if (el && container && container.clientHeight > 0) {
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const targetScrollTop =
        container.scrollTop +
        (elRect.top - containerRect.top) -
        container.clientHeight / 2 +
        el.clientHeight / 2;
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      container.scrollTo({
        top: targetScrollTop,
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    }
  }, [activeLine]);

  return (
    <div
      ref={containerRef}
      style={fullscreen ? LYRICS_FADE_MASK_STYLE : undefined}
      className={clsx(
        'relative z-10 flex-1 overflow-y-auto overscroll-contain scrollbar-none',
        fullscreen ? '-mt-4 -mb-6 px-6 py-8' : 'p-6'
      )}
    >
      <div className={clsx(fullscreen ? 'py-[36vh] space-y-6 max-w-xl mx-auto' : 'py-[50%] space-y-5')}>
        {lines.map((line, idx) => (
          <button
            type="button"
            key={`${line.time}-${idx}`}
            ref={el => {
              lineRefs.current[idx] = el;
            }}
            onClick={() => seek(line.time)}
            aria-current={idx === activeLine ? 'true' : undefined}
            className={clsx(
              'w-full block text-center transition-all duration-300 font-bold cursor-pointer rounded-xl px-2 py-1 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
              idx === activeLine
                ? clsx(
                    'text-white drop-shadow-lg',
                    fullscreen ? 'text-3xl leading-tight scale-[1.03]' : 'text-2xl scale-105'
                  )
                : clsx(
                    'text-white/60 hover:text-white/80',
                    fullscreen ? 'text-xl' : 'text-lg'
                  )
            )}
          >
            {line.text}
          </button>
        ))}
      </div>
    </div>
  );
}

function FullscreenSeekBar() {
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
    <div className="mb-2">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Seek playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration) || 0}
        aria-valuenow={Math.round(displayTime)}
        aria-valuetext={`${formatTime(displayTime)} of ${formatTime(duration)}`}
        aria-disabled={!hasDuration}
        className="relative h-8 flex items-center cursor-pointer touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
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
            className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white shadow-lg"
            style={{ left: `calc(${displayProgress}% - 8px)` }}
          />
        </div>
      </div>
      <div className="flex items-center justify-between text-xs text-white/60 tabular-nums px-0.5">
        <span>{formatTime(displayTime)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
}

function FullscreenTransport() {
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

  return (
    <div
      className="relative z-20 bg-gradient-to-t from-black/75 via-black/45 to-transparent px-6 pt-8 pb-4"
      style={{ paddingBottom: 'max(1rem, calc(env(safe-area-inset-bottom, 0px) + 1rem))' }}
    >
      <FullscreenSeekBar />
      <div className="flex items-center justify-center gap-6">
        <button
          type="button"
          onClick={playPrev}
          className="w-11 h-11 flex items-center justify-center rounded-full text-white/85 hover:text-white active:scale-[0.96] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          aria-label="Previous track"
        >
          <SkipBack size={22} />
        </button>

        <button
          type="button"
          onClick={togglePlay}
          className="w-12 h-12 rounded-full flex items-center justify-center bg-white text-surface-0 active:scale-[0.96] transition-transform shadow-glow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isLoading || isBuffering ? (
            <div className="w-5 h-5 border-2 border-surface-0 border-t-transparent rounded-full animate-spin" />
          ) : isPlaying ? (
            <Pause size={22} />
          ) : (
            <Play size={22} className="translate-x-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={playNext}
          className="w-11 h-11 flex items-center justify-center rounded-full text-white/85 hover:text-white active:scale-[0.96] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          aria-label="Next track"
        >
          <SkipForward size={22} />
        </button>
      </div>
    </div>
  );
}

export function MobileLyrics({ currentSong }: { currentSong: Song }) {
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [loading, setLoading] = useState(false);
  const showFullscreenLyrics = usePlayerStore(s => s.showFullscreenLyrics);
  const setShowFullscreenLyrics = usePlayerStore(s => s.setShowFullscreenLyrics);

  useEffect(() => {
    let cancelled = false;
    setLyrics(null);
    setLoading(true);

    getLyrics(currentSong.title, currentSong.artist, currentSong.album, currentSong.duration)
      .then(data => {
        if (!cancelled) {
          setLyrics(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentSong.id, currentSong.title, currentSong.artist, currentSong.album, currentSong.duration]);

  useEffect(() => {
    if (!showFullscreenLyrics) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowFullscreenLyrics(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showFullscreenLyrics, setShowFullscreenLyrics]);

  const isEmpty = !loading && (!lyrics || (!lyrics.lines.length && !lyrics.plainLyrics && !lyrics.instrumental));
  const hasExpandableLyrics = !loading && Boolean(lyrics && (lyrics.lines.length > 0 || lyrics.plainLyrics));
  const decodedTitle = decodeHtml(currentSong.title);
  const decodedArtist = decodeHtml(currentSong.artist);

  return (
    <>
      <div className="relative w-full h-full flex flex-col rounded-3xl overflow-hidden shadow-2xl bg-surface-0/50">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-70 blur-md scale-110"
          style={{ backgroundImage: `url("${currentSong.albumArt || FALLBACK_ART}")` }}
        />
        <div className="absolute inset-0 bg-black/40" />

        {hasExpandableLyrics && (
          <button
            type="button"
            onClick={() => setShowFullscreenLyrics(true)}
            aria-label="Expand lyrics to fullscreen"
            title="Fullscreen lyrics"
            className="absolute top-2.5 right-2.5 z-30 w-8 h-8 rounded-full flex items-center justify-center bg-transparent hover:bg-black/25 text-white/65 hover:text-white active:scale-[0.96] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            <Maximize2 size={15} aria-hidden="true" />
          </button>
        )}

        {/* Loading / Empty / Instrumental States */}
        {(loading || isEmpty || (!loading && lyrics?.instrumental)) && (
          <div className="relative z-20 flex-1 flex flex-col items-center justify-center p-6 text-center">
            {loading && <div className="text-white/90 text-sm font-medium drop-shadow-md">Loading lyrics...</div>}
            {isEmpty && (
              <div className="text-white/90 text-sm font-medium drop-shadow-md">
                No lyrics found for this track.
              </div>
            )}
            {!loading && lyrics?.instrumental && (
              <div className="text-white/90 text-sm font-medium drop-shadow-md">Instrumental</div>
            )}
          </div>
        )}

        {/* Synced Lyrics */}
        {!loading && lyrics && lyrics.lines.length > 0 && <SyncedLyricsList lines={lyrics.lines} />}

        {/* Plain Lyrics */}
        {!loading && lyrics && !lyrics.lines.length && lyrics.plainLyrics && (
          <div className="relative z-10 flex-1 overflow-y-auto overscroll-contain scrollbar-none p-6">
            <div className="py-6 min-h-full flex items-center">
              <pre className="text-white/80 text-base text-center whitespace-pre-wrap font-sans leading-relaxed font-semibold drop-shadow-md w-full">
                {lyrics.plainLyrics}
              </pre>
            </div>
          </div>
        )}
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showFullscreenLyrics && hasExpandableLyrics && lyrics && (
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Fullscreen lyrics"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="fixed inset-0 z-[260] lg:hidden flex flex-col bg-surface-0 text-white overflow-hidden"
                style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
              >
                <div
                  className="absolute inset-0 bg-cover bg-center opacity-45 blur-3xl scale-110 pointer-events-none"
                  style={{ backgroundImage: `url("${currentSong.albumArt || FALLBACK_ART}")` }}
                />
                <div className="absolute inset-0 bg-black/55 pointer-events-none" />

                {/* Header */}
                <div className="relative z-20 flex items-center justify-between gap-3 px-4 pt-3 pb-5 bg-gradient-to-b from-black/65 via-black/35 to-transparent">
                  <div className="flex items-center gap-3 min-w-0">
                    <ArtworkImage
                      src={currentSong.albumArt}
                      fallbackId={currentSong.id}
                      alt={decodedTitle}
                      className="w-10 h-10 rounded-xl object-cover shadow-md flex-shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{decodedTitle}</div>
                      <div className="text-xs text-white/60 truncate">{decodedArtist}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFullscreenLyrics(false)}
                    aria-label="Exit fullscreen lyrics"
                    title="Exit fullscreen"
                    className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 bg-transparent hover:bg-white/10 text-white/75 hover:text-white active:scale-[0.96] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                  >
                    <Minimize2 size={17} aria-hidden="true" />
                  </button>
                </div>

                {/* Fullscreen Lyrics Content */}
                {lyrics.lines.length > 0 ? (
                  <SyncedLyricsList lines={lyrics.lines} fullscreen />
                ) : (
                  <div
                    style={LYRICS_FADE_MASK_STYLE}
                    className="relative z-10 -mt-4 -mb-6 flex-1 overflow-y-auto overscroll-contain scrollbar-none px-6 py-10"
                  >
                    <div className="min-h-full flex items-center max-w-xl mx-auto">
                      <pre className="text-white/90 text-lg text-center whitespace-pre-wrap font-sans leading-relaxed font-semibold drop-shadow-md w-full">
                        {lyrics.plainLyrics}
                      </pre>
                    </div>
                  </div>
                )}

                <FullscreenTransport />
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
