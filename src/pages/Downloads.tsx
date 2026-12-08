import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Download, Trash2, Play, HardDrive, RefreshCw, Search, Loader2, X, ArrowDownToLine } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLocalDownloads } from '@/hooks/useLocalDownloads';
import { useDownloadStore, type DownloadedSong } from '@/store/downloadStore';
import { useScrollRestoration } from '@/hooks/useScrollRestoration';
import { ArtworkImage } from '@/components/ArtworkImage';
import { clsx } from 'clsx';
import { decodeHtml } from '@/utils/text';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(s: number) {
  if (!s) return '';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

function formatDate(ts: number) {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function DownloadsPage() {
  const playSong = usePlayerStore(s => s.playSong);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const scrollRef = useScrollRestoration('/downloads');

  const { downloads, loading, refetch, removeDownload } = useLocalDownloads();
  const {
    queue,
    isDownloading,
    progress,
    bytesLoaded,
    totalBytes,
    downloadSpeed,
    currentSong,
    removeFromQueue,
    clearQueue,
  } = useDownloadStore();

  const stats = useMemo(() => {
    const totalSize = downloads.reduce((acc, curr) => acc + (curr.file_size || 0), 0);
    return {
      count: downloads.length,
      totalSizeMB: totalSize > 0 ? (totalSize / (1024 * 1024)).toFixed(2) : '?'
    };
  }, [downloads]);

  const handlePlay = (song: DownloadedSong) => {
    playSong(song, downloads);
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await removeDownload(id);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredDownloads = downloads.filter(d => 
    d.title?.toLowerCase().includes(searchQuery.toLowerCase()) || 
    d.artist?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalInDownloadPipeline = (isDownloading && currentSong ? 1 : 0) + queue.length;

  return (
    <motion.div ref={scrollRef} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto no-scrollbar">
      <div className="p-6 pb-8 max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2.5">
              <span>Downloads</span>
              {totalInDownloadPipeline > 0 && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300 border border-brand-500/30">
                  {totalInDownloadPipeline} active
                </span>
              )}
            </h1>
            <p className="text-white/60 text-sm mt-0.5">Your offline music collection</p>
          </div>
          <button
            type="button"
            aria-label="Refresh local downloads"
            onClick={refetch}
            className="btn-icon w-9 h-9 text-white/60 hover:text-white"
            title="Refresh local downloads"
          >
            <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* ─── REAL-TIME DOWNLOAD QUEUE SECTION ─── */}
        {(isDownloading || queue.length > 0) && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-card p-5 border border-brand-500/30 bg-gradient-to-br from-brand-500/10 via-surface-1 to-brand-500/5 relative overflow-hidden rounded-2xl shadow-xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ArrowDownToLine size={18} className="text-brand-400 animate-bounce" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-brand-300 tabular-nums">
                  Download Queue ({totalInDownloadPipeline})
                </h2>
              </div>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={clearQueue}
                  className="text-xs text-white/60 hover:text-red-400 flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white/5 transition-colors"
                  title="Clear upcoming download queue"
                >
                  <Trash2 size={13} />
                  <span>Clear queue</span>
                </button>
              )}
            </div>

            {/* Currently Downloading Song */}
            {isDownloading && currentSong && (
              <div className="p-3.5 rounded-xl bg-black/40 border border-brand-500/25 mb-3">
                <div className="flex items-center gap-3">
                  <div className="relative w-12 h-12 flex-shrink-0">
                    <ArtworkImage
                      src={currentSong.albumArt}
                      fallbackId={currentSong.id}
                      alt={decodeHtml(currentSong.title) || 'Album art'}
                      className="w-12 h-12 rounded-xl object-cover"
                    />
                    <div className="absolute inset-0 bg-black/50 rounded-xl flex items-center justify-center">
                      <Loader2 size={20} className="text-brand-400 animate-spin" />
                    </div>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-white truncate">
                        {decodeHtml(currentSong.title)}
                      </div>
                      <span className="text-xs font-mono font-bold text-brand-300 flex-shrink-0 tabular-nums">
                        {Math.round(progress)}%
                      </span>
                    </div>
                    <div className="text-xs text-white/60 truncate">{decodeHtml(currentSong.artist)}</div>

                    {/* Real-time Percentage Bar */}
                    <div className="mt-2.5 h-2 bg-white/10 rounded-full overflow-hidden relative">
                      <motion.div
                        className="h-full rounded-full relative"
                        style={{
                          width: `${Math.min(100, Math.max(0, progress))}%`,
                          background: 'linear-gradient(90deg, #3d5eff, #8b5cf6, #38bdf8)',
                          boxShadow: '0 0 12px rgba(61,94,255,0.6)',
                        }}
                        transition={{ ease: 'easeOut', duration: 0.2 }}
                      />
                    </div>

                    {/* Real-time details: bytes & speed */}
                    <div className="flex items-center justify-between text-[11px] text-white/60 mt-1.5 tabular-nums">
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
                </div>
              </div>
            )}

            {/* Upcoming Queued Songs */}
            {queue.length > 0 && (
              <div className="space-y-1.5 mt-2">
                <span className="text-[11px] font-semibold text-white/60 uppercase tracking-wider block mb-1 tabular-nums">
                  Up Next ({queue.length})
                </span>
                <div className="max-h-48 overflow-y-auto no-scrollbar space-y-1 pr-1">
                  {queue.map((song, idx) => (
                    <div
                      key={`queue-${song.id}-${idx}`}
                      className="flex items-center gap-3 p-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 transition-colors group"
                    >
                      <span className="text-[10px] font-mono text-white/55 w-4 text-center tabular-nums">
                        #{idx + 1}
                      </span>
                      <ArtworkImage
                        src={song.albumArt}
                        fallbackId={song.id}
                        alt={decodeHtml(song.title) || 'Album art'}
                        className="w-8 h-8 rounded-lg object-cover flex-shrink-0 opacity-70"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium text-white/80 truncate">{decodeHtml(song.title)}</div>
                        <div className="text-[11px] text-white/60 truncate">{decodeHtml(song.artist)}</div>
                      </div>
                      <span className="text-[10px] text-white/55 px-2 py-0.5 rounded bg-white/5">
                        Waiting
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${decodeHtml(song.title) || 'song'} from queue`}
                        onClick={() => removeFromQueue(song.id)}
                        className="btn-icon w-6 h-6 text-white/60 hover:text-red-400 opacity-75 group-hover:opacity-100 transition-all"
                        title="Remove from queue"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* Storage Stats */}
        {downloads.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-card p-5 flex items-center gap-6 rounded-2xl"
          >
            <div className="w-12 h-12 rounded-2xl bg-brand-500/20 flex items-center justify-center flex-shrink-0">
              <HardDrive size={22} className="text-brand-400" />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-2">
                <span className="text-white font-semibold tabular-nums">
                  {stats.count} {stats.count === 1 ? 'song' : 'songs'} downloaded
                </span>
                <span className="text-white/60 text-sm tabular-nums">
                  {stats.totalSizeMB !== '?' ? `${stats.totalSizeMB} MB used` : 'Local Files'}
                </span>
              </div>
              <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: stats.totalSizeMB !== '?' ? `${Math.min(100, (parseFloat(stats.totalSizeMB) / 1000) * 100)}%` : '100%' }}
                  className="h-full rounded-full"
                  style={{ background: 'linear-gradient(90deg, #3d5eff, #7c3aed)' }}
                />
              </div>
            </div>
          </motion.div>
        )}

        {/* Search Input */}
        {downloads.length > 0 && (
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/50" size={18} />
            <input
              type="text"
              aria-label="Search downloaded songs"
              placeholder="Search in downloaded songs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-11 pr-4 text-base sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500/50 transition-all"
            />
          </div>
        )}

        {/* Downloads List */}
        {loading && (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton h-16 rounded-xl" />
            ))}
          </div>
        )}

        {!loading && filteredDownloads.length === 0 && !isDownloading && queue.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-white/60 gap-4">
            <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center">
              <Download size={32} />
            </div>
            <div className="text-center">
              <p className="font-medium text-lg text-white/70">No downloads yet</p>
              <p className="text-sm mt-1">Download songs by pressing the <Download size={12} className="inline" /> button on any song</p>
            </div>
          </div>
        )}
        
        {!loading && filteredDownloads.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-white/60 uppercase tracking-wider px-1 tabular-nums">
              Downloaded Songs ({filteredDownloads.length})
            </div>
            <AnimatePresence>
              {filteredDownloads.map((song) => (
                <motion.div
                  key={song.id}
                  role="button"
                  tabIndex={0}
                  initial={{ opacity: 0, x: -15 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 15 }}
                  className="flex items-center gap-4 p-3 rounded-xl hover:bg-white/5 transition-all group cursor-pointer border border-white/0 hover:border-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
                  onClick={() => handlePlay(song)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handlePlay(song);
                    }
                  }}
                >
                  {/* Artwork */}
                  <div className="relative flex-shrink-0">
                    <ArtworkImage
                      src={song.albumArt}
                      fallbackId={song.id}
                      alt={decodeHtml(song.title) || 'Album art'}
                      className="w-12 h-12 rounded-xl object-cover"
                    />
                    <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Play size={18} className="text-white translate-x-0.5" />
                    </div>
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-white truncate">{decodeHtml(song.title)}</div>
                    <div className="text-xs text-white/60 truncate">
                      {decodeHtml(song.artist)} {song.album ? `· ${decodeHtml(song.album)}` : ''}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className={clsx(
                        'text-[10px] px-1.5 py-0.5 rounded-full font-medium',
                        song.source === 'ytmusic'
                          ? 'bg-rose-500/20 text-rose-400'
                          : song.source === 'youtube'
                          ? 'bg-red-500/20 text-red-400'
                          : 'bg-orange-500/20 text-orange-400'
                      )}>
                        {song.source === 'ytmusic' ? 'YT Music' : song.source === 'youtube' ? 'YouTube' : 'JioSaavn'}
                      </span>
                      {song.file_size ? (
                        <span className="text-[10px] text-white/55 tabular-nums">{formatBytes(song.file_size)}</span>
                      ) : null}
                    </div>
                  </div>

                  {/* Duration */}
                  <span className="text-white/55 text-xs hidden sm:block tabular-nums">{formatDuration(song.duration)}</span>

                  {/* Date */}
                  <span className="text-white/55 text-xs hidden md:block tabular-nums">{formatDate(song.downloaded_at)}</span>

                  {/* Delete */}
                  <button
                    type="button"
                    aria-label={`Delete ${decodeHtml(song.title) || 'downloaded song'}`}
                    onClick={e => { e.stopPropagation(); handleDelete(song.id); }}
                    disabled={deletingId === song.id}
                    className="btn-icon w-8 h-8 text-red-400/70 md:text-red-400/60 hover:text-red-400 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 transition-all"
                    title="Delete downloaded song"
                  >
                    {deletingId === song.id ? (
                      <div className="w-3.5 h-3.5 border border-red-400 border-t-transparent rounded-full animate-spin" />
                    ) : <Trash2 size={15} />}
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </motion.div>
  );
}
