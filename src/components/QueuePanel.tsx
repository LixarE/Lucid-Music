import React, { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ListMusic, Trash2, ChevronDown, History } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { clsx } from 'clsx';
import { decodeHtml } from '@/utils/text';
import { ArtworkImage } from './ArtworkImage';

export function QueuePanel() {
  const {
    queue,
    queueIndex,
    shuffle,
    shuffledQueue,
    currentSong,
    showQueue,
    toggleQueue,
    playAtIndex,
    removeFromQueue,
    clearQueue,
  } = usePlayerStore(
    useShallow(s => ({
      queue: s.queue,
      queueIndex: s.queueIndex,
      shuffle: s.shuffle,
      shuffledQueue: s.shuffledQueue,
      currentSong: s.currentSong,
      showQueue: s.showQueue,
      toggleQueue: s.toggleQueue,
      playAtIndex: s.playAtIndex,
      removeFromQueue: s.removeFromQueue,
      clearQueue: s.clearQueue,
    }))
  );
  const displayQueue = shuffle ? shuffledQueue : queue;
  const [showPrevious, setShowPrevious] = useState(false);

  const currentIdx = Math.max(0, queueIndex);
  const currentItem = displayQueue[currentIdx] || currentSong;
  const previousSongs = currentIdx > 0 ? displayQueue.slice(0, currentIdx) : [];
  const upcomingSongs = displayQueue.slice(currentIdx + 1);

  // Close panel on Escape
  useEffect(() => {
    if (!showQueue) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        toggleQueue();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showQueue, toggleQueue]);

  return (
    <AnimatePresence>
      {showQueue && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Queue"
          initial={{ x: '100%', opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          className="fixed right-0 top-0 bottom-[var(--player-height)] w-full max-w-sm glass-sidebar border-l border-white/10 flex flex-col z-40 overscroll-contain"
        >
          <div className="flex items-center justify-between p-5 border-b border-white/10">
            <div className="flex items-center gap-2">
              <ListMusic size={18} className="text-brand-400" aria-hidden="true" />
              <h3 className="font-bold text-white">Queue</h3>
              <span className="text-white/50 text-xs tabular-nums">({upcomingSongs.length} upcoming)</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={clearQueue}
                className="btn-icon w-9 h-9 text-white/55 hover:text-white"
                title="Clear queue (keeps currently playing song)"
                aria-label="Clear upcoming queue"
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={toggleQueue}
                aria-label="Close queue"
                className="btn-icon w-9 h-9 text-white/60 hover:text-white"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-4 no-scrollbar space-y-4">
            {!currentItem && displayQueue.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-white/50 gap-3 py-16">
                <ListMusic size={36} aria-hidden="true" />
                <p className="text-sm">Queue is empty</p>
              </div>
            ) : (
              <>
                {/* Previous songs (collapsible) */}
                {previousSongs.length > 0 && (
                  <div>
                    <button
                      type="button"
                      aria-expanded={showPrevious}
                      onClick={() => setShowPrevious(!showPrevious)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-white/70 font-medium transition-all"
                    >
                      <div className="flex items-center gap-2">
                        <History size={13} className="text-white/50" aria-hidden="true" />
                        <span className="tabular-nums">Previous Songs ({previousSongs.length})</span>
                      </div>
                      <ChevronDown
                        size={15}
                        className={clsx('transition-transform duration-200', showPrevious && 'rotate-180')}
                        aria-hidden="true"
                      />
                    </button>
                    <AnimatePresence>
                      {showPrevious && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden space-y-1 pt-2"
                        >
                          {previousSongs.map((song, i) => (
                            <button
                              key={`prev-${song.id}-${i}`}
                              type="button"
                              onClick={() => playAtIndex(i)}
                              title="Play previous song"
                              className="w-full text-left flex items-center gap-3 p-2 rounded-xl bg-white/[0.03] hover:bg-white/10 text-white/60 hover:text-white cursor-pointer transition-colors group"
                            >
                              <ArtworkImage
                                src={song.albumArt}
                                fallbackId={song.id}
                                alt={decodeHtml(song.title)}
                                className="w-8 h-8 rounded-lg object-cover opacity-75 flex-shrink-0"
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

                {/* Currently playing song */}
                {currentItem && (
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-brand-400 mb-2 block">
                      Now Playing
                    </span>
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-brand-500/15 border border-brand-500/25">
                      <div className="relative flex-shrink-0">
                        <ArtworkImage
                          src={currentItem.albumArt}
                          fallbackId={currentItem.id}
                          alt={decodeHtml(currentItem.title)}
                          className="w-10 h-10 rounded-lg object-cover"
                        />
                        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/40" aria-hidden="true">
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
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/55 mb-2 block">
                    Next in Queue
                  </span>
                  {upcomingSongs.length === 0 ? (
                    <div className="p-4 rounded-xl bg-white/[0.02] border border-white/10 text-center text-xs text-white/50">
                      No upcoming songs in queue
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {upcomingSongs.map((song, i) => {
                        const actualIdx = currentIdx + 1 + i;
                        const songTitle = decodeHtml(song.title);
                        return (
                          <div
                            key={`${song.id}-${actualIdx}`}
                            role="button"
                            tabIndex={0}
                            aria-label={`Play ${songTitle}`}
                            className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/5 cursor-pointer group transition-all focus-visible:ring-2 focus-visible:ring-brand-500/70"
                            onClick={() => playAtIndex(actualIdx)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                playAtIndex(actualIdx);
                              }
                            }}
                          >
                            <ArtworkImage
                              src={song.albumArt}
                              fallbackId={song.id}
                              alt={songTitle}
                              className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium text-white truncate">
                                {songTitle}
                              </div>
                              <div className="text-xs text-white/55 truncate">{decodeHtml(song.artist)}</div>
                            </div>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                removeFromQueue(actualIdx);
                              }}
                              className="btn-icon w-8 h-8 min-w-[32px] min-h-[32px] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 always-visible-touch text-white/45 hover:text-red-400 transition-all"
                              title="Remove from queue"
                              aria-label={`Remove ${songTitle} from queue`}
                            >
                              <X size={14} aria-hidden="true" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
