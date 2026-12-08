import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getPlaylistSongs } from '@/api/library';
import { SongCard, SkeletonCard } from '@/components/Cards';
import { FALLBACK_ART } from '@/components/ArtworkImage';
import { ArrowLeft, Play, Clock, Trash2, Download, Edit2, Pin, PinOff, Layers } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { MASTER_PLAYLIST_ID } from '@/lib/libraryDB';
import { motion } from 'framer-motion';
import { RenamePlaylistModal } from '@/components/RenamePlaylistModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useDownloadStore } from '@/store/downloadStore';
import { queryClient } from '@/lib/queryClient';
import type { LocalPlaylist, Song } from '@/types/media';

interface LocalPlaylistQueryData {
  playlist: LocalPlaylist | undefined;
  songs: Song[];
}

export function LocalPlaylistPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const playSong = usePlayerStore(s => s.playSong);
  const { removePlaylist, removeSongFromPlaylist, togglePlaylistPin } = useLibraryStore();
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
  const isMaster = playlist?.id === MASTER_PLAYLIST_ID;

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
    queryClient.setQueryData<LocalPlaylistQueryData>(['local-playlist', id], (oldData) => {
      if (!oldData || !oldData.songs) return oldData;
      return {
        ...oldData,
        songs: oldData.songs.filter((s: Song) => s.id !== songId)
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
    ? [...new Set(songs.map((s: Song) => s.albumArt))].filter(Boolean).slice(0, 4)
    : [];
  const coverUrl = playlist.cover_url || (coverImages.length > 0 ? coverImages[0] : FALLBACK_ART);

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
          style={{ backgroundImage: `url("${coverUrl}")` }}
        />
        
        <button
          type="button"
          aria-label="Go back"
          onClick={() => navigate(-1)} 
          className="absolute top-6 left-6 btn-icon bg-black/20 hover:bg-black/40 text-white w-10 h-10 rounded-full z-20"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="absolute inset-0 bg-gradient-to-t from-surface-0 to-transparent" />

        <div className="flex flex-col md:flex-row gap-6 items-center md:items-end w-full pt-16 md:pt-0 text-center md:text-left relative z-10">
          <img 
            src={coverUrl} 
            alt={playlist.name || 'Playlist cover'} 
            className="w-40 h-40 md:w-52 md:h-52 rounded-xl shadow-2xl object-cover flex-shrink-0" 
          />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-white/70 uppercase tracking-widest mb-2 flex items-center gap-1.5">
              {isMaster && <Layers size={12} className="text-brand-400" />}
              {isMaster ? 'Master Playlist' : 'Playlist'}
            </h4>
            <h1 className="text-3xl md:text-5xl font-display font-bold text-white mb-3 line-clamp-2">
              {playlist.name}
            </h1>
            <div className="flex items-center gap-3 text-white/60 text-sm justify-center md:justify-start">
              <span className="text-white font-medium">{isMaster ? 'Auto-managed' : 'Local Playlist'}</span>
              {songs && (
                <>
                  <span>•</span>
                  <span className="tabular-nums">{songs.length} {songs.length === 1 ? 'song' : 'songs'}</span>
                </>
              )}
            </div>
            
            <div className="flex items-center gap-4 mt-6 justify-center md:justify-start">
              <button
                type="button"
                aria-label={`Play ${playlist.name || 'playlist'}`}
                onClick={handlePlayAll}
                className="btn-primary w-14 h-14 rounded-full flex items-center justify-center pl-1.5 shadow-glow"
              >
                <Play fill="currentColor" size={28} />
              </button>
              
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-full p-1.5">
                <button
                  type="button"
                  aria-label="Rename playlist"
                  onClick={() => setIsRenameModalOpen(true)}
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
                  title="Edit Playlist"
                >
                  <Edit2 size={20} />
                </button>
                <button
                  type="button"
                  aria-label={playlist?.pinned ? 'Unpin playlist' : 'Pin playlist'}
                  onClick={() => playlist?.id && togglePlaylistPin(playlist.id)}
                  className={`w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors ${playlist?.pinned ? 'text-brand-400' : 'text-white/70 hover:text-white'}`}
                  title={playlist?.pinned ? "Unpin Playlist" : "Pin Playlist"}
                >
                  {playlist?.pinned ? <PinOff size={20} /> : <Pin size={20} />}
                </button>
                <button
                  type="button"
                  aria-label="Download all songs"
                  onClick={() => {
                    if (songs?.length) {
                      addToQueue(songs);
                    }
                  }}
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 text-white/70 hover:text-brand-400 transition-colors"
                  title="Download All Songs"
                >
                  {isDownloading ? (
                    <div className="w-4 h-4 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Download size={20} />
                  )}
                </button>
                {!isMaster && (
                  <button
                    type="button"
                    aria-label="Delete playlist"
                    onClick={handleDeleteClick}
                    className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-red-500/20 text-white/70 hover:text-red-400 transition-colors"
                    title="Delete Playlist"
                  >
                    <Trash2 size={20} />
                  </button>
                )}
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
          {songs?.map((song: Song, idx: number) => (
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
