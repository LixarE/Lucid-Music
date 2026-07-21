import React, { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ListMusic, Trash2 } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { clsx } from 'clsx';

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

  // Ref for the currently active queue item
  const activeItemRef = useRef<HTMLDivElement | null>(null);

  // Scroll to the active song whenever the panel opens or the current song changes
  useEffect(() => {
    if (!showQueue) return;
    activeItemRef.current?.scrollIntoView({ behavior: 'instant', block: 'center' });
  }, [showQueue, queueIndex]);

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
              <span className="text-white/30 text-sm">({displayQueue.length})</span>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={clearQueue} className="btn-icon w-8 h-8 text-white/40" title="Clear queue">
                <Trash2 size={15} />
              </button>
              <button onClick={toggleQueue} className="btn-icon w-8 h-8 text-white/50">
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 no-scrollbar">
            {displayQueue.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-white/25 gap-3">
                <ListMusic size={36} />
                <p className="text-sm">Queue is empty</p>
              </div>
            ) : (
              <div className="space-y-1">
                {displayQueue.map((song, idx) => (
                  <div
                    key={`${song.id}-${idx}`}
                    ref={idx === queueIndex ? activeItemRef : null}
                    style={{ animationDelay: `${idx * 0.03}s` }}
                    className={clsx(
                      'queue-item-enter flex items-center gap-3 p-2.5 rounded-xl cursor-pointer group transition-all',
                      idx === queueIndex ? 'bg-brand-500/15 border border-brand-500/20' : 'hover:bg-white/5'
                    )}
                    onClick={() => playAtIndex(idx)}
                  >
                    <div className="relative flex-shrink-0">
                      <img
                        src={song.albumArt || './placeholder-art.svg'}
                        alt={song.title}
                        className="w-10 h-10 rounded-lg object-cover"
                      />
                      {idx === queueIndex && (
                        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/50">
                          <div className="flex gap-0.5 items-end">
                            {[1, 2, 3].map(i => (
                              <div key={i} className="w-0.5 bg-brand-400 animate-bounce rounded-full" style={{ height: `${6 + i * 3}px`, animationDelay: `${i * 0.15}s` }} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className={clsx('text-sm font-medium truncate', idx === queueIndex ? 'text-brand-300' : 'text-white')}>
                        {song.title}
                      </div>
                      <div className="text-xs text-white/40 truncate">{song.artist}</div>
                    </div>
                    <button
                      onClick={e => { e.stopPropagation(); removeFromQueue(idx); }}
                      className="btn-icon w-7 h-7 opacity-0 group-hover:opacity-100 text-white/30"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
