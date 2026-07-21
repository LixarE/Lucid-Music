import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getPlaylistSongs } from '@/api/library';
import { SongCard, SkeletonCard } from '@/components/Cards';
import { ArrowLeft, Play, Clock, Share2, Trash2, Download, Check, Edit2, Pin, PinOff } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { motion } from 'framer-motion';
import { RenamePlaylistModal } from '@/components/RenamePlaylistModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useDownloadStore } from '@/store/downloadStore';
import { queryClient } from '@/lib/queryClient';

export function LocalPlaylistPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const playSong = usePlayerStore(s => s.playSong);
  const { removePlaylist, removeSongFromPlaylist, loadLibrary, togglePlaylistPin } = useLibraryStore();
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const { isDownloading, addToQueue } = useDownloadStore();

  const { data, isLoading } = useQuery({
    queryKey: ['local-playlist', id],
    queryFn: () => getPlaylistSongs(id!),
    enabled: !!id,
  });

  const playlist = data?.playlist;
  const songs = data?.songs;

  const handlePlayAll = () => {
    if (songs && songs.length > 0) {
      playSong(songs[0], songs);
    }
  };

  const handleDelete = async () => {
    if (!id) return;
    await removePlaylist(id);
    navigate('/library');
  };

  const handleDeleteClick = () => {
    setShowDeleteConfirm(true);
  };

  const handleRemoveSong = async (songId: string) => {
    if (!id) return;
    
    // Optimistic UI update
    queryClient.setQueryData(['local-playlist', id], (oldData: any) => {
      if (!oldData || !oldData.songs) return oldData;
      return {
        ...oldData,
        songs: oldData.songs.filter((s: any) => s.id !== songId)
      };
    });

    await removeSongFromPlaylist(id, songId);
    queryClient.invalidateQueries({ queryKey: ['local-playlist', id] });
  };

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="h-48 skeleton rounded-xl mb-6" />
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (!playlist) return null;

  const coverImages = songs 
    ? [...new Set(songs.map((s: any) => s.albumArt))].filter(Boolean).slice(0, 4)
    : [];

  return (
    <>
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="h-full overflow-y-auto no-scrollbar"
    >
      <RenamePlaylistModal
        isOpen={isRenameModalOpen}
        onClose={() => {
          setIsRenameModalOpen(false);
          // Refetch manually if query cache isn't invalidating fast enough, 
          // or just rely on loadLibrary() in modal to update global state and query
        }}
        playlistId={playlist.id}
        initialName={playlist.name}
      />

      {/* Header */}
      <div className="relative pt-12 md:pt-24 pb-12 px-6">
        {/* Background Blur */}
        <div 
          className="absolute inset-0 bg-cover bg-center opacity-20 blur-3xl saturate-150"
          style={{ backgroundImage: `url(${playlist.cover_url || (coverImages.length > 0 ? coverImages[0] : './placeholder-art.svg')})` }}
        />
        
        <button 
          onClick={() => navigate(-1)} 
          className="absolute top-6 left-6 btn-icon bg-black/20 hover:bg-black/40 text-white w-10 h-10 rounded-full z-20"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="absolute inset-0 bg-gradient-to-t from-surface-0 to-transparent" />

        <div className="flex flex-col md:flex-row gap-6 items-center md:items-end w-full pt-16 md:pt-0 text-center md:text-left relative z-10">
          <img 
            src={playlist.cover_url || (coverImages.length > 0 ? coverImages[0] : './placeholder-art.svg')} 
            alt={playlist.name} 
            className="w-40 h-40 md:w-52 md:h-52 rounded-xl shadow-2xl object-cover flex-shrink-0" 
          />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-white/70 uppercase tracking-widest mb-2">Playlist</h4>
            <h1 className="text-3xl md:text-5xl font-display font-bold text-white mb-3 line-clamp-2">
              {playlist.name}
            </h1>
            <div className="flex items-center gap-3 text-white/60 text-sm justify-center md:justify-start">
              <span className="text-white font-medium">Local Playlist</span>
              {songs && (
                <>
                  <span>•</span>
                  <span>{songs.length} songs</span>
                </>
              )}
            </div>
            
            <div className="flex items-center gap-4 mt-6 justify-center md:justify-start">
              <button 
                onClick={handlePlayAll}
                className="btn-primary w-14 h-14 rounded-full flex items-center justify-center pl-1.5 shadow-glow"
              >
                <Play fill="currentColor" size={28} />
              </button>
              
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-full p-1.5">
                <button
                  onClick={() => setIsRenameModalOpen(true)}
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
                  title="Edit Playlist"
                >
                  <Edit2 size={20} />
                </button>
                <button
                  onClick={() => playlist?.id && togglePlaylistPin(playlist.id)}
                  className={`w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors ${playlist?.pinned ? 'text-brand-400' : 'text-white/70 hover:text-white'}`}
                  title={playlist?.pinned ? "Unpin Playlist" : "Pin Playlist"}
                >
                  {playlist?.pinned ? <PinOff size={20} /> : <Pin size={20} />}
                </button>
                <button
                  onClick={() => {
                    songs?.forEach((s: any) => addToQueue(s));
                    // Show a small notification toast/popup
                    const el = document.createElement('div');
                    el.className = 'fixed bottom-24 left-1/2 -translate-x-1/2 bg-brand-500 text-white px-4 py-2 rounded-full text-sm shadow-xl z-50 animate-in fade-in slide-in-from-bottom-5';
                    el.innerHTML = `Downloading Playlist...`;
                    document.body.appendChild(el);
                    setTimeout(() => {
                      el.classList.replace('animate-in', 'animate-out');
                      el.classList.add('fade-out', 'slide-out-to-bottom-5');
                      setTimeout(() => el.remove(), 300);
                    }, 2000);
                  }}
                  disabled={isDownloading}
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 text-white/70 hover:text-brand-400 transition-colors"
                  title="Download All"
                >
                  {isDownloading ? <div className="w-4 h-4 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" /> : 
                   <Download size={20} />}
                </button>
                <button
                  onClick={handleDeleteClick}
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-red-500/20 text-white/70 hover:text-red-400 transition-colors"
                  title="Delete Playlist"
                >
                  <Trash2 size={20} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tracklist */}
      <div className="p-6 max-w-5xl mx-auto">
        <div className="flex items-center gap-4 text-white/40 text-xs font-medium uppercase tracking-wider mb-4 px-4">
          <div className="w-6 text-center">#</div>
          <div className="flex-1">Title</div>
          <div className="w-12 text-center"><Clock size={14} className="mx-auto" /></div>
        </div>
        
        <div className="space-y-1">
          {songs?.map((song: any, idx: number) => (
            <SongCard 
              key={song.id} 
              song={song} 
              queue={songs} 
              index={idx + 1} 
              showIndex 
              compact 
              onRemoveFromPlaylist={() => handleRemoveSong(song.id)}
            />
          ))}
        </div>
      </div>
    </motion.div>

    <ConfirmDialog
      isOpen={showDeleteConfirm}
      title="Delete Playlist"
      message={`Are you sure you want to delete "${playlist.name}"? This cannot be undone.`}
      confirmLabel="Delete"
      onConfirm={handleDelete}
      onCancel={() => setShowDeleteConfirm(false)}
    />
    </>
  );
}
