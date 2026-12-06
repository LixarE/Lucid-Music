import React, { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ListMusic, Trash2, ChevronDown, History } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { clsx } from 'clsx';
import { decodeHtml } from '@/utils/text';

export function QueuePanel() {
  const { queue, queueIndex, shuffle, shuffledQueue, currentSong, showQueue, toggleQueue, playAtIndex, removeFromQueue, clearQueue } = usePlayerStore(useShallow(s => ({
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
  })));
  const displayQueue = shuffle ? shuffledQueue : queue;
  const [showPrevious, setShowPrevious] = useState(false);

  const currentIdx = Math.max(0, queueIndex);
  const currentItem = displayQueue[currentIdx] || currentSong;
  const previousSongs = currentIdx > 0 ? displayQueue.slice(0, currentIdx) : [];
  const upcomingSongs = displayQueue.slice(currentIdx + 1);

  return (
    <AnimatePresence>
      {showQueue && (
        <motion.div
          initial={{ x: '100%', opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          className="fixed right-0 top-0 bottom-[var(--player-height)] w-full max-w-sm glass-sidebar border-l border-white/8 flex flex-col z-40"
        >
          <div className="flex items-center justify-between p-5 border-b border-white/8">
            <div className="flex items-center gap-2">
              <ListMusic size={18} className="text-brand-400" />
              <h3 className="font-bold text-white">Queue</h3>
              <span className="text-white/30 text-xs">({upcomingSongs.length} upcoming)</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={clearQueue}
                className="btn-icon w-8 h-8 text-white/40 hover:text-white"
                title="Clear queue (keeps currently playing song)"
              >
                <Trash2 size={15} />
              </button>
              <button onClick={toggleQueue} className="btn-icon w-8 h-8 text-white/50 hover:text-white">
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 no-scrollbar space-y-4">
            {!currentItem && displayQueue.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-white/25 gap-3 py-16">
                <ListMusic size={36} />
                <p className="text-sm">Queue is empty</p>
              </div>
            ) : (
              <>
                {/* Previous songs (collapsible) */}
                {previousSongs.length > 0 && (
                  <div>
                    <button
                      onClick={() => setShowPrevious(!showPrevious)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/5 hover:bg-white/8 text-xs text-white/60 font-medium transition-all"
                    >
                      <div className="flex items-center gap-2">
                        <History size={13} className="text-white/40" />
                        <span>Previous Songs ({previousSongs.length})</span>
                      </div>
                      <ChevronDown size={15} className={clsx('transition-transform duration-200', showPrevious && 'rotate-180')} />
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
                            <div
                              key={`prev-${song.id}-${i}`}
                              className="flex items-center gap-3 p-2 rounded-xl bg-white/[0.03] hover:bg-white/8 text-white/50 hover:text-white cursor-pointer transition-colors group"
                              onClick={() => playAtIndex(i)}
                              title="Play previous song"
                            >
                              <img
                                src={song.albumArt || '/placeholder-art.svg'}
                                alt={song.title}
                                className="w-8 h-8 rounded-lg object-cover opacity-60 flex-shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="text-xs font-medium truncate">{decodeHtml(song.title)}</div>
                                <div className="text-[11px] text-white/40 truncate">{decodeHtml(song.artist)}</div>
                              </div>
                            </div>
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
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-brand-500/15 border border-brand-500/20">
                      <div className="relative flex-shrink-0">
                        <img
                          src={currentItem.albumArt || '/placeholder-art.svg'}
                          alt={currentItem.title}
                          className="w-10 h-10 rounded-lg object-cover"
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
                        <div className="text-xs text-white/50 truncate">{decodeHtml(currentItem.artist)}</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Next in Queue */}
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/40 mb-2 block">
                    Next in Queue
                  </span>
                  {upcomingSongs.length === 0 ? (
                    <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 text-center text-xs text-white/40">
                      No upcoming songs in queue
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {upcomingSongs.map((song, i) => {
                        const actualIdx = currentIdx + 1 + i;
                        return (
                          <div
                            key={`${song.id}-${actualIdx}`}
                            className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/5 cursor-pointer group transition-all"
                            onClick={() => playAtIndex(actualIdx)}
                          >
                            <img
                              src={song.albumArt || '/placeholder-art.svg'}
                              alt={song.title}
                              className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium text-white truncate">
                                {decodeHtml(song.title)}
                              </div>
                              <div className="text-xs text-white/40 truncate">{decodeHtml(song.artist)}</div>
                            </div>
                            <button
                              onClick={e => {
                                e.stopPropagation();
                                removeFromQueue(actualIdx);
                              }}
                              className="btn-icon w-7 h-7 opacity-0 group-hover:opacity-100 text-white/30 hover:text-red-400 transition-all"
                              title="Remove from queue"
                            >
                              <X size={14} />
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
