import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ListMusic, Trash2, History, ChevronDown, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { clsx } from 'clsx';
import { ArtworkImage } from '../ArtworkImage';
import { usePlayerStore } from '@/store/playerStore';
import { decodeHtml } from '@/utils/text';

export function MobileQueue() {
  const {
    queue,
    queueIndex,
    shuffle,
    shuffledQueue,
    playAtIndex,
    removeFromQueue,
    clearQueue,
    currentSong,
  } = usePlayerStore(
    useShallow(s => ({
      queue: s.queue,
      queueIndex: s.queueIndex,
      shuffle: s.shuffle,
      shuffledQueue: s.shuffledQueue,
      playAtIndex: s.playAtIndex,
      removeFromQueue: s.removeFromQueue,
      clearQueue: s.clearQueue,
      currentSong: s.currentSong,
    }))
  );

  const displayQueue = shuffle ? shuffledQueue : queue;
  const [showPrevious, setShowPrevious] = useState(false);

  if (displayQueue.length === 0 && !currentSong) return null;

  const currentIdx = Math.max(0, queueIndex);
  const currentItem = displayQueue[currentIdx] || currentSong;
  const previousSongs = currentIdx > 0 ? displayQueue.slice(0, currentIdx) : [];
  const upcomingSongs = displayQueue.slice(currentIdx + 1);

  return (
    <div className="px-6 pb-12 pt-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <ListMusic size={20} className="text-brand-400" />
          <h3 className="font-bold text-white text-lg">Queue</h3>
          <span className="text-xs text-white/60 font-normal">
            ({upcomingSongs.length} upcoming)
          </span>
        </div>
        <button
          type="button"
          onClick={clearQueue}
          aria-label="Clear queue"
          title="Clear queue (keeps currently playing song)"
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-lg text-xs text-white/60 hover:text-white hover:bg-white/10 active:scale-[0.96] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
        >
          <Trash2 size={15} />
          <span>Clear</span>
        </button>
      </div>

      {/* Previous songs (collapsible) */}
      {previousSongs.length > 0 && (
        <div className="mb-4">
          <button
            type="button"
            onClick={() => setShowPrevious(prev => !prev)}
            aria-expanded={showPrevious}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 active:scale-[0.96] text-xs text-white/60 font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            <div className="flex items-center gap-2">
              <History size={14} className="text-white/50" />
              <span>Previous Songs ({previousSongs.length})</span>
            </div>
            <ChevronDown
              size={16}
              className={clsx('transition-transform duration-200', showPrevious && 'rotate-180')}
            />
          </button>
          <AnimatePresence>
            {showPrevious && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden space-y-1.5 pt-2"
              >
                {previousSongs.map((song, i) => (
                  <button
                    type="button"
                    key={`prev-${song.id}-${i}`}
                    onClick={() => playAtIndex(i)}
                    className="w-full text-left flex items-center gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 active:scale-[0.96] text-white/60 hover:text-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                  >
                    <ArtworkImage
                      src={song.albumArt}
                      fallbackId={song.id}
                      alt={decodeHtml(song.title)}
                      className="w-9 h-9 rounded-lg object-cover opacity-75 flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium truncate">{decodeHtml(song.title)}</div>
                      <div className="text-[11px] text-white/50 truncate">{decodeHtml(song.artist)}</div>
                    </div>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Currently Playing song */}
      {currentItem && (
        <div className="mb-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-brand-400 mb-2 block">
            Now Playing
          </span>
          <div className="flex items-center gap-3 p-3 rounded-xl bg-brand-500/15 border border-brand-500/30">
            <div className="relative flex-shrink-0">
              <ArtworkImage
                src={currentItem.albumArt}
                fallbackId={currentItem.id}
                alt={decodeHtml(currentItem.title)}
                className="w-12 h-12 rounded-lg object-cover"
              />
              <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/40">
                <div className="flex gap-0.5 items-end">
                  {[1, 2, 3].map(i => (
                    <div
                      key={i}
                      className="w-0.5 bg-brand-400 animate-bounce rounded-full"
                      style={{ height: `${6 + i * 3}px`, animationDelay: `${i * 0.15}s` }}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-brand-300 truncate">
                {decodeHtml(currentItem.title)}
              </div>
              <div className="text-xs text-white/60 truncate">{decodeHtml(currentItem.artist)}</div>
            </div>
          </div>
        </div>
      )}

      {/* Next in Queue */}
      <div>
        <span className="text-[11px] font-bold uppercase tracking-wider text-white/60 mb-2 block">
          Next in Queue
        </span>
        {upcomingSongs.length === 0 ? (
          <div className="p-4 rounded-xl bg-white/5 border border-white/10 text-center text-xs text-white/60">
            No upcoming songs in queue
          </div>
        ) : (
          <div className="space-y-1.5">
            {upcomingSongs.map((song, i) => {
              const actualIdx = currentIdx + 1 + i;
              const decodedTitle = decodeHtml(song.title);
              return (
                <div
                  key={`${song.id}-${actualIdx}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Play ${decodedTitle} by ${decodeHtml(song.artist)}`}
                  onClick={() => playAtIndex(actualIdx)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      playAtIndex(actualIdx);
                    }
                  }}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 active:scale-[0.96] cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                >
                  <ArtworkImage
                    src={song.albumArt}
                    fallbackId={song.id}
                    alt={decodedTitle}
                    className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-white truncate">{decodedTitle}</div>
                    <div className="text-xs text-white/50 truncate">{decodeHtml(song.artist)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      removeFromQueue(actualIdx);
                    }}
                    onKeyDown={e => e.stopPropagation()}
                    className="p-2.5 rounded-lg text-white/50 hover:text-red-400 hover:bg-white/10 active:scale-[0.96] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                    aria-label={`Remove ${decodedTitle} from queue`}
                  >
                    <X size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
