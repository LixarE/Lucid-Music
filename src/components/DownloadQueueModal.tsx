import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ArrowDownToLine, Loader2, Trash2, HardDrive, CheckCircle2 } from 'lucide-react';
import { useDownloadStore } from '@/store/downloadStore';
import { useNavigate } from 'react-router-dom';
import { clsx } from 'clsx';
import { decodeHtml } from '@/utils/text';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DownloadQueueModal() {
  const navigate = useNavigate();
  const {
    queue,
    isDownloading,
    currentSong,
    progress,
    bytesLoaded,
    totalBytes,
    downloadSpeed,
    isQueueOpen,
    setQueueOpen,
    removeFromQueue,
    clearQueue,
    downloadedSongs,
  } = useDownloadStore();

  const totalActive = (isDownloading && currentSong ? 1 : 0) + queue.length;

  return (
    <>
      {/* ─── Floating Progress Chip (when downloading and modal is closed) ─── */}
      <AnimatePresence>
        {totalActive > 0 && !isQueueOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            onClick={() => setQueueOpen(true)}
            className="fixed bottom-[calc(var(--player-height)+16px)] right-4 lg:right-8 z-40 bg-surface-1/95 hover:bg-surface-2 border border-brand-500/40 backdrop-blur-xl rounded-full pl-3.5 pr-4 py-2 flex items-center gap-3 shadow-2xl shadow-brand-500/20 cursor-pointer group transition-all"
          >
            <div className="relative flex items-center justify-center">
              <div className="w-7 h-7 rounded-full bg-brand-500/20 flex items-center justify-center">
                <ArrowDownToLine size={14} className="text-brand-400 animate-pulse" />
              </div>
              <svg className="absolute -inset-0.5 w-8 h-8 -rotate-90 pointer-events-none">
                <circle
                  cx="16"
                  cy="16"
                  r="14"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="transparent"
                  className="text-white/10"
                />
                <circle
                  cx="16"
                  cy="16"
                  r="14"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="transparent"
                  strokeDasharray="88"
                  strokeDashoffset={88 - (88 * Math.min(100, progress)) / 100}
                  className="text-brand-400 transition-all duration-300"
                />
              </svg>
            </div>

            <div className="flex flex-col min-w-0 max-w-[140px] sm:max-w-[200px]">
              <span className="text-xs font-semibold text-white truncate">
                {currentSong ? decodeHtml(currentSong.title) : 'Downloading...'}
              </span>
              <span className="text-[10px] text-brand-300 font-mono font-medium">
                {Math.round(progress)}% {queue.length > 0 ? `· +${queue.length} in queue` : ''}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Download Queue Modal ─── */}
      <AnimatePresence>
        {isQueueOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/70 backdrop-blur-md"
              onClick={() => setQueueOpen(false)}
            />

            {/* Modal Dialog */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative w-full max-w-lg bg-surface-1 border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh] z-10"
            >
              {/* Header */}
              <div className="flex items-center justify-between p-4 px-5 border-b border-white/8 bg-surface-0/40">
                <div className="flex items-center gap-2.5">
                  <ArrowDownToLine size={19} className="text-brand-400" />
                  <h3 className="font-bold text-white text-base">Download Queue</h3>
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300 border border-brand-500/30">
                    {totalActive} {totalActive === 1 ? 'track' : 'tracks'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {queue.length > 0 && (
                    <button
                      onClick={clearQueue}
                      className="btn-icon w-8 h-8 text-white/40 hover:text-red-400 transition-colors"
                      title="Clear upcoming queue"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                  <button
                    onClick={() => setQueueOpen(false)}
                    className="btn-icon w-8 h-8 text-white/50 hover:text-white"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 no-scrollbar">
                {totalActive === 0 ? (
                  <div className="py-12 flex flex-col items-center justify-center text-center text-white/30 gap-3">
                    <CheckCircle2 size={40} className="text-brand-400/50" />
                    <div>
                      <p className="text-sm font-semibold text-white/70">All downloads complete</p>
                      <p className="text-xs text-white/40 mt-0.5">Your download queue is empty</p>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Active downloading card */}
                    {isDownloading && currentSong && (
                      <div className="p-4 rounded-xl bg-brand-500/10 border border-brand-500/25 space-y-3">
                        <div className="flex items-center gap-3">
                          <div className="relative w-12 h-12 flex-shrink-0">
                            <img
                              src={currentSong.albumArt || '/placeholder-art.svg'}
                              alt={currentSong.title}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-xl object-cover"
                            />
                            <div className="absolute inset-0 bg-black/50 rounded-xl flex items-center justify-center">
                              <Loader2 size={18} className="text-brand-400 animate-spin" />
                            </div>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-sm font-semibold text-white truncate">
                                {decodeHtml(currentSong.title)}
                              </div>
                              <span className="text-xs font-mono font-bold text-brand-300 flex-shrink-0">
                                {Math.round(progress)}%
                              </span>
                            </div>
                            <div className="text-xs text-white/60 truncate">{decodeHtml(currentSong.artist)}</div>
                          </div>
                        </div>

                        {/* Real-time Percentage Bar */}
                        <div className="h-2 bg-white/10 rounded-full overflow-hidden relative">
                          <motion.div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.max(0, progress))}%`,
                              background: 'linear-gradient(90deg, #3d5eff, #8b5cf6, #38bdf8)',
                              boxShadow: '0 0 10px rgba(61,94,255,0.5)',
                            }}
                            transition={{ ease: 'easeOut', duration: 0.2 }}
                          />
                        </div>

                        {/* Details */}
                        <div className="flex items-center justify-between text-[11px] text-white/40">
                          <span>
                            {formatBytes(bytesLoaded)}
                            {totalBytes > 0 ? ` / ${formatBytes(totalBytes)}` : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            {downloadSpeed && (
                              <span className="text-brand-300 font-mono font-medium">{downloadSpeed}</span>
                            )}
                            <span className={clsx(
                              'text-[9px] px-1.5 py-0.5 rounded font-medium uppercase',
                              currentSong.source === 'ytmusic'
                                ? 'bg-rose-500/20 text-rose-300'
                                : currentSong.source === 'youtube'
                                ? 'bg-red-500/20 text-red-300'
                                : 'bg-orange-500/20 text-orange-300'
                            )}>
                              {currentSong.source === 'ytmusic' ? 'YT Music' : currentSong.source === 'youtube' ? 'YouTube' : 'JioSaavn'}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Up Next in queue */}
                    {queue.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-white/40 block">
                          Up Next ({queue.length})
                        </span>
                        <div className="space-y-1.5 max-h-60 overflow-y-auto no-scrollbar">
                          {queue.map((song, idx) => (
                            <div
                              key={`modal-queue-${song.id}-${idx}`}
                              className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/5 border border-white/5 transition-colors group"
                            >
                              <span className="text-xs font-mono text-white/30 w-4 text-center">
                                #{idx + 1}
                              </span>
                              <img
                                src={song.albumArt || '/placeholder-art.svg'}
                                alt={song.title}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-lg object-cover flex-shrink-0 opacity-80"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="text-xs font-medium text-white truncate">{decodeHtml(song.title)}</div>
                                <div className="text-[11px] text-white/40 truncate">{decodeHtml(song.artist)}</div>
                              </div>
                              <span className="text-[10px] text-white/30 px-2 py-0.5 rounded bg-white/5">
                                Waiting
                              </span>
                              <button
                                onClick={() => removeFromQueue(song.id)}
                                className="btn-icon w-6 h-6 text-white/30 hover:text-red-400 opacity-60 group-hover:opacity-100 transition-all"
                                title="Remove from queue"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="p-3.5 px-5 border-t border-white/8 bg-surface-0/30 flex items-center justify-between">
                <span className="text-xs text-white/40">
                  {downloadedSongs.length} songs offline
                </span>
                <button
                  onClick={() => {
                    setQueueOpen(false);
                    navigate('/downloads');
                  }}
                  className="text-xs font-semibold text-brand-300 hover:text-brand-200 px-3 py-1.5 rounded-xl bg-brand-500/15 hover:bg-brand-500/25 border border-brand-500/20 transition-all"
                >
                  View Downloaded Songs →
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
