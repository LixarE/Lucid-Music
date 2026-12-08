import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Music } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePlayerStore } from '@/store/playerStore';
import { getLyrics, type Lyrics } from '@/api/lyrics';
import { decodeHtml } from '@/utils/text';

export function LyricsPanel() {
  const { currentSong, currentTime, showLyrics, toggleLyrics } = usePlayerStore(
    useShallow(s => ({
      currentSong: s.currentSong,
      currentTime: s.currentTime,
      showLyrics: s.showLyrics,
      toggleLyrics: s.toggleLyrics,
    }))
  );
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeLine, setActiveLine] = useState(-1);
  const activeLineRef = useRef(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const currentSongRef = useRef(currentSong);
  currentSongRef.current = currentSong;

  // Close panel on Escape
  useEffect(() => {
    if (!showLyrics) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        toggleLyrics();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showLyrics, toggleLyrics]);

  // Fetch lyrics when song changes
  useEffect(() => {
    const song = currentSongRef.current;
    if (!song || !showLyrics) return;
    let isCancelled = false;
    setLyrics(null);
    setActiveLine(-1);
    activeLineRef.current = -1;
    setLoading(true);

    getLyrics(song.title, song.artist, song.album, song.duration)
      .then(data => {
        if (!isCancelled) {
          setLyrics(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!isCancelled) setLoading(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [currentSong?.id, currentSong?.title, currentSong?.artist, showLyrics]);

  // Update active lyric line based on currentTime
  useEffect(() => {
    if (!lyrics?.lines?.length) return;
    const idx = lyrics.lines.reduce((best, line, i) => {
      return line.time <= currentTime ? i : best;
    }, -1);

    if (idx !== activeLineRef.current) {
      activeLineRef.current = idx;
      setActiveLine(idx);
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const timer = window.setTimeout(() => {
        const el = lineRefs.current[idx];
        if (el && containerRef.current) {
          el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'center' });
        }
      }, 100);
      return () => window.clearTimeout(timer);
    }
  }, [currentTime, lyrics?.lines]);

  return (
    <AnimatePresence>
      {showLyrics && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Lyrics"
          initial={{ x: '100%', opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          className="fixed right-0 top-0 bottom-[var(--player-height)] w-full max-w-md glass-sidebar border-l border-white/10 flex flex-col z-40 overscroll-contain"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 p-5 border-b border-white/10">
            <div className="min-w-0">
              <h3 className="font-bold text-white">Lyrics</h3>
              {currentSong && (
                <p className="text-white/55 text-sm truncate">
                  {decodeHtml(currentSong.title)} — {decodeHtml(currentSong.artist)}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={toggleLyrics}
              aria-label="Close lyrics"
              className="btn-icon w-9 h-9 text-white/60 hover:text-white flex-shrink-0"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          {/* Content */}
          <div ref={containerRef} className="flex-1 overflow-y-auto overscroll-contain p-6 space-y-1 no-scrollbar">
            {loading && (
              <div className="flex flex-col items-center justify-center h-full gap-4">
                <div className="w-8 h-8 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
                <p className="text-white/50 text-sm">Loading lyrics...</p>
              </div>
            )}

            {!loading && !lyrics && (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-white/50">
                <Music size={40} aria-hidden="true" />
                <p>No lyrics found</p>
              </div>
            )}

            {!loading && lyrics?.instrumental && (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-white/55">
                <Music size={40} aria-hidden="true" />
                <p>Instrumental</p>
              </div>
            )}

            {!loading && lyrics && lyrics.lines.length > 0 && (
              <div className="py-16 space-y-1">
                {lyrics.lines.map((line, idx) => (
                  <button
                    key={idx}
                    type="button"
                    ref={el => {
                      lineRefs.current[idx] = el;
                    }}
                    className={`lyric-line w-full block rounded-lg px-2 ${idx === activeLine ? 'active' : ''}`}
                    onClick={() => usePlayerStore.getState().seek(line.time)}
                  >
                    {line.text}
                  </button>
                ))}
              </div>
            )}

            {!loading && lyrics && !lyrics.lines.length && lyrics.plainLyrics && (
              <pre className="text-white/70 text-sm text-center whitespace-pre-wrap font-sans leading-relaxed">
                {lyrics.plainLyrics}
              </pre>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
