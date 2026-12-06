import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Music } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePlayerStore } from '@/store/playerStore';
import { getLyrics, type Lyrics } from '@/api/lyrics';
import { decodeHtml } from '@/utils/text';

export function LyricsPanel() {
  const { currentSong, currentTime, showLyrics, toggleLyrics } = usePlayerStore(useShallow(s => ({
    currentSong: s.currentSong,
    currentTime: s.currentTime,
    showLyrics: s.showLyrics,
    toggleLyrics: s.toggleLyrics,
  })));
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeLine, setActiveLine] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Fetch lyrics when song changes
  useEffect(() => {
    if (!currentSong || !showLyrics) return;
    setLyrics(null);
    setLoading(true);

    getLyrics(currentSong.title, currentSong.artist, currentSong.album, currentSong.duration)
      .then(data => { setLyrics(data); setLoading(false); })
      .catch(() => setLoading(false));
  }, [currentSong?.id, showLyrics]);

  // Update active lyric line based on currentTime
  useEffect(() => {
    if (!lyrics?.lines?.length) return;
    const idx = lyrics.lines.reduce((best, line, i) => {
      return line.time <= currentTime ? i : best;
    }, -1);

    if (idx !== activeLine) {
      setActiveLine(idx);
      // Auto-scroll to active line
      setTimeout(() => {
        const el = lineRefs.current[idx];
        if (el && containerRef.current) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 100);
    }
  }, [currentTime, lyrics?.lines]);

  return (
    <AnimatePresence>
      {showLyrics && (
        <motion.div
          initial={{ x: '100%', opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          className="fixed right-0 top-0 bottom-[var(--player-height)] w-full max-w-md glass-sidebar border-l border-white/8 flex flex-col z-40"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-white/8">
            <div>
              <h3 className="font-bold text-white">Lyrics</h3>
              {currentSong && (
                <p className="text-white/40 text-sm">{decodeHtml(currentSong.title)} — {decodeHtml(currentSong.artist)}</p>
              )}
            </div>
            <button onClick={toggleLyrics} className="btn-icon w-8 h-8 text-white/50">
              <X size={18} />
            </button>
          </div>

          {/* Content */}
          <div ref={containerRef} className="flex-1 overflow-y-auto p-6 space-y-1 no-scrollbar">
            {loading && (
              <div className="flex flex-col items-center justify-center h-full gap-4">
                <div className="w-8 h-8 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
                <p className="text-white/30 text-sm">Loading lyrics...</p>
              </div>
            )}

            {!loading && !lyrics && (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-white/30">
                <Music size={40} />
                <p>No lyrics found</p>
              </div>
            )}

            {!loading && lyrics?.instrumental && (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-white/40">
                <Music size={40} />
                <p>🎵 Instrumental</p>
              </div>
            )}

            {!loading && lyrics && lyrics.lines.length > 0 && (
              <div className="py-16 space-y-1">
                {lyrics.lines.map((line, idx) => (
                  <div
                    key={idx}
                    ref={el => { lineRefs.current[idx] = el; }}
                    className={`lyric-line ${idx === activeLine ? 'active' : ''}`}
                    onClick={() => usePlayerStore.getState().seek(line.time)}
                  >
                    {line.text}
                  </div>
                ))}
              </div>
            )}

            {!loading && lyrics && !lyrics.lines.length && lyrics.plainLyrics && (
              <pre className="text-white/60 text-sm text-center whitespace-pre-wrap font-sans leading-relaxed">
                {lyrics.plainLyrics}
              </pre>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
