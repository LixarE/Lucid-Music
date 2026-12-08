import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { FALLBACK_ART } from '../ArtworkImage';
import { getLyrics, type LyricLine, type Lyrics } from '@/api/lyrics';
import { usePlayerStore } from '@/store/playerStore';
import type { Song } from '@/types/media';

interface SyncedLyricsListProps {
  lines: LyricLine[];
}

function SyncedLyricsList({ lines }: SyncedLyricsListProps) {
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
      container.scrollTo({
        top: targetScrollTop,
        behavior: 'smooth',
      });
    }
  }, [activeLine]);

  return (
    <div
      ref={containerRef}
      className="relative z-10 flex-1 overflow-y-auto overscroll-contain scrollbar-none p-6"
    >
      <div className="py-[50%] space-y-5">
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
                ? 'text-white text-2xl scale-105 drop-shadow-lg'
                : 'text-white/60 text-lg hover:text-white/80'
            )}
          >
            {line.text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function MobileLyrics({ currentSong }: { currentSong: Song }) {
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [loading, setLoading] = useState(false);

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

  const isEmpty = !loading && (!lyrics || (!lyrics.lines.length && !lyrics.plainLyrics && !lyrics.instrumental));

  return (
    <div className="relative w-full h-full flex flex-col rounded-3xl overflow-hidden shadow-2xl bg-surface-0/50">
      <div
        className="absolute inset-0 bg-cover bg-center opacity-70 blur-md scale-110"
        style={{ backgroundImage: `url("${currentSong.albumArt || FALLBACK_ART}")` }}
      />
      <div className="absolute inset-0 bg-black/40" />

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
  );
}
