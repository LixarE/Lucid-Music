import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Download, Trash2, Play, HardDrive, RefreshCw, Search, Loader2 } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLocalDownloads } from '@/hooks/useLocalDownloads';
import { useDownloadStore } from '@/store/downloadStore';
import type { DownloadedSong } from '@/hooks/useLocalDownloads';
import { clsx } from 'clsx';

function formatBytes(bytes: number): string {
  if (!bytes) return 'Unknown size';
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

  const { downloads, loading, refetch, removeDownload } = useLocalDownloads();
  const { isDownloading, progress, currentSong, downloadedIds } = useDownloadStore();

  // Auto-refresh downloads list when a download completes
  useEffect(() => {
    if (!isDownloading) {
      refetch();
    }
  }, [isDownloading, refetch]);

  const stats = useMemo(() => {
    const totalSize = downloads.reduce((acc, curr) => acc + ((curr as any).file_size || 0), 0);
    return {
      count: downloads.length,
      totalSizeMB: totalSize > 0 ? (totalSize / (1024 * 1024)).toFixed(2) : '?'
    };
  }, [downloads]);

  const handlePlay = (song: DownloadedSong) => {
    const localSong = {
      ...song,
      streamUrl: song.streamLocalUrl,
    };
    playSong(localSong as any, downloads.map(d => ({ ...d, streamUrl: d.streamLocalUrl })) as any);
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

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto no-scrollbar">
      <div className="p-6 pb-8 max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-display font-bold text-white">Downloads</h1>
            <p className="text-white/40 text-sm mt-0.5">Your offline music collection</p>
          </div>
          <button onClick={refetch} className="btn-icon w-9 h-9 text-white/50" title="Refresh">
            <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Active Download Progress */}
        {isDownloading && currentSong && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-card p-4 mb-6 border border-brand-500/30 bg-brand-500/5 relative overflow-hidden"
          >
            {/* Progress bar background */}
            <div 
              className="absolute top-0 left-0 bottom-0 bg-brand-500/10 transition-all duration-300 ease-out" 
              style={{ width: `${progress}%` }} 
            />
            
            <div className="relative flex items-center gap-4 z-10">
              <div className="relative w-12 h-12 flex-shrink-0">
                <img
                  src={currentSong.albumArt || './placeholder-art.svg'}
                  alt={currentSong.title}
                  className="w-12 h-12 rounded-xl object-cover"
                />
                <div className="absolute inset-0 bg-black/40 rounded-xl flex items-center justify-center">
                  <Loader2 size={20} className="text-white animate-spin" />
                </div>
              </div>
              
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-white truncate">Downloading: {currentSong.title}</div>
                <div className="text-xs text-white/60 truncate">{currentSong.artist}</div>
                
                <div className="mt-2 h-1.5 bg-black/20 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-brand-500 rounded-full transition-all duration-300 ease-out"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="text-[10px] text-white/40 mt-1 text-right">{Math.round(progress)}%</div>
              </div>
            </div>
          </motion.div>
        )}

        {/* Storage Stats */}
        {downloads.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-card p-5 mb-6 flex items-center gap-6"
          >
            <div className="w-12 h-12 rounded-2xl bg-brand-500/20 flex items-center justify-center">
              <HardDrive size={22} className="text-brand-400" />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-2">
                <span className="text-white font-semibold">{stats.count} songs downloaded</span>
                <span className="text-white/40 text-sm">{stats.totalSizeMB !== '?' ? `${stats.totalSizeMB} MB used` : 'Local Files'}</span>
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
          <div className="relative mb-6">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40" size={18} />
            <input
              type="text"
              placeholder="Search in downloads..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-11 pr-4 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500/50 transition-all"
            />
          </div>
        )}

        {/* Downloads List */}
        {loading && (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="skeleton h-16 rounded-xl" />
            ))}
          </div>
        )}

        {!loading && filteredDownloads.length === 0 && !isDownloading && (
          <div className="flex flex-col items-center justify-center py-20 text-white/30 gap-4">
            <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center">
              <Download size={32} />
            </div>
            <div className="text-center">
              <p className="font-medium text-lg text-white/50">No downloads yet</p>
              <p className="text-sm mt-1">Download songs by pressing the <Download size={12} className="inline" /> button on any song</p>
            </div>
          </div>
        )}
        
        {!loading && filteredDownloads.length > 0 && (
          <div className="space-y-2">
            <AnimatePresence>
              {filteredDownloads.map((song) => (
                <motion.div
                  key={song.id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  className="flex items-center gap-4 p-3 rounded-xl hover:bg-white/5 transition-all group cursor-pointer"
                  onClick={() => handlePlay(song)}
                >
                {/* Art */}
                <div className="relative flex-shrink-0">
                  <img
                    src={song.albumArt || './placeholder-art.svg'}
                    alt={song.title}
                    className="w-12 h-12 rounded-xl object-cover"
                  />
                  <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Play size={18} className="text-white translate-x-0.5" />
                  </div>
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-white truncate">{song.title}</div>
                  <div className="text-xs text-white/40 truncate">{song.artist} {song.album ? `· ${song.album}` : ''}</div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className={clsx(
                      'text-[10px] px-1.5 py-0.5 rounded-full',
                      song.source === 'youtube' ? 'bg-red-500/20 text-red-400' : 'bg-orange-500/20 text-orange-400'
                    )}>
                      {song.source === 'youtube' ? 'YouTube' : 'JioSaavn'}
                    </span>
                    {(song as any).quality && <span className="text-[10px] text-white/20">{(song as any).quality}</span>}
                    {(song as any).file_size && <span className="text-[10px] text-white/20">{formatBytes((song as any).file_size)}</span>}
                  </div>
                </div>

                {/* Duration */}
                <span className="text-white/25 text-xs hidden sm:block">{formatDuration(song.duration)}</span>

                {/* Date */}
                <span className="text-white/20 text-xs hidden md:block">{formatDate(song.downloaded_at)}</span>

                {/* Delete */}
                <button
                  onClick={e => { e.stopPropagation(); handleDelete(song.id); }}
                  disabled={deletingId === song.id}
                  className="btn-icon w-8 h-8 text-red-400/60 md:text-red-400/40 hover:text-red-400 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all"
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
