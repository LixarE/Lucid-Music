import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Heart, Disc, Users, ListMusic, X, Check, Pin, Download } from 'lucide-react';
import { useLibraryStore } from '@/store/libraryStore';
import { MASTER_PLAYLIST_ID } from '@/lib/libraryDB';
import { SongCard, AlbumCard, ArtistCard, PlaylistCard } from '@/components/Cards';
import { ImportPlaylistModal } from '@/components/ImportPlaylistModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useScrollRestoration } from '@/hooks/useScrollRestoration';
import { clsx } from 'clsx';

const TABS = [
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'liked', label: 'Liked Songs', icon: Heart },
  { id: 'albums', label: 'Albums', icon: Disc },
  { id: 'artists', label: 'Artists', icon: Users },
];

function CreatePlaylistModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const { createNewPlaylist } = useLibraryStore();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleCreate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!name.trim()) return;
    await createNewPlaylist(name.trim(), desc.trim());
    onCreated();
    onClose();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-playlist-title"
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="glass-card p-6 w-full max-w-md"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 id="create-playlist-title" className="text-xl font-bold text-white">Create Playlist</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="btn-icon w-8 h-8 text-white/60 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleCreate}>
          <input
            type="text"
            aria-label="Playlist name"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Playlist name"
            className="input-glass mb-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
            autoFocus
          />
          <textarea
            aria-label="Playlist description"
            value={desc}
            onChange={e => setDesc(e.target.value)}
            placeholder="Description (optional)"
            className="input-glass mb-5 resize-none h-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
          />
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="btn-ghost flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={!name.trim()} className="btn-primary flex-1 justify-center disabled:opacity-50">
              <Check size={16} /> Create
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}

export function LibraryPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('playlists');
  const [showCreate, setShowCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const { likedSongs, playlists, followedArtists, savedAlbums, isLoaded, loadLibrary, removePlaylist } = useLibraryStore();

  useEffect(() => {
    if (!isLoaded) {
      loadLibrary();
    }
  }, [isLoaded, loadLibrary]);

  const scrollRef = useScrollRestoration('/library');

  return (
    <motion.div ref={scrollRef} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto no-scrollbar">
      <div className="p-6 pb-8 max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <h1 className="text-2xl font-display font-bold text-white">Your Library</h1>
          {activeTab === 'playlists' && (
            <div className="flex items-center gap-3">
              <button
              onClick={() => setShowImport(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors"
            >
              <Download size={16} />
              <span className="text-sm font-medium">Import Playlist</span>
            </button>
              <button onClick={() => setShowCreate(true)} className="btn-primary">
                <Plus size={16} /> New Playlist
              </button>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6 overflow-x-auto no-scrollbar pb-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={clsx(
                'flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all whitespace-nowrap',
                activeTab === id ? 'bg-brand-500 text-white shadow-glow-sm' : 'glass text-white/50 hover:text-white'
              )}
            >
              <Icon size={14} />
              {label}
              {id === 'liked' && likedSongs.length > 0 && (
                <span className="text-xs bg-white/20 px-1.5 py-0.5 rounded-full">{likedSongs.length}</span>
              )}
            </button>
          ))}
        </div>

        {/* Playlists Tab */}
        {activeTab === 'playlists' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {playlists.filter(p => p.id !== MASTER_PLAYLIST_ID).length === 0 && playlists.length === 0 ? (
              <div className="text-center py-16 text-white/60">
                <ListMusic size={48} className="mx-auto mb-4 opacity-40" />
                <p>No playlists yet</p>
                <button type="button" onClick={() => setShowCreate(true)} className="btn-primary mt-4">
                  <Plus size={16} /> Create your first playlist
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {playlists.map(pl => (
                  <div key={pl.id} className="relative group">
                    <PlaylistCard
                      playlist={{ ...pl, coverArt: pl.cover_url, songCount: pl.songCount }}
                      onClick={() => navigate(`/local-playlist/${pl.id}`)}
                    />
                    
                    {/* Pin Icon overlay if pinned */}
                    {pl.pinned && (
                      <div className="absolute top-2 left-2 w-6 h-6 rounded-full bg-brand-500 flex items-center justify-center text-white shadow-lg z-10">
                        <Pin size={12} className="fill-current" />
                      </div>
                    )}
                    

                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* Liked Songs */}
        {activeTab === 'liked' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {likedSongs.length === 0 ? (
              <div className="text-center py-16 text-white/60">
                <Heart size={48} className="mx-auto mb-4 opacity-40" />
                <p>No liked songs yet</p>
                <p className="text-sm mt-1">Heart a song while it's playing</p>
              </div>
            ) : (
              <div className="space-y-1">
                {likedSongs.map((song, idx) => (
                  <SongCard key={song.id} song={song} queue={likedSongs} index={idx + 1} showIndex compact />
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* Albums */}
        {activeTab === 'albums' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {savedAlbums.length === 0 ? (
              <div className="text-center py-16 text-white/60">
                <Disc size={48} className="mx-auto mb-4 opacity-40" />
                <p>No saved albums</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {savedAlbums.map(album => <AlbumCard key={album.id} album={album} />)}
              </div>
            )}
          </motion.div>
        )}

        {/* Artists */}
        {activeTab === 'artists' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {followedArtists.length === 0 ? (
              <div className="text-center py-16 text-white/60">
                <Users size={48} className="mx-auto mb-4 opacity-40" />
                <p>No followed artists</p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-4">
                {followedArtists.map(artist => <ArtistCard key={artist.id} artist={artist} />)}
              </div>
            )}
          </motion.div>
        )}
      </div>

      <AnimatePresence>
        {showCreate && <CreatePlaylistModal onClose={() => setShowCreate(false)} onCreated={() => setShowCreate(false)} />}
      </AnimatePresence>
      <ImportPlaylistModal isOpen={showImport} onClose={() => setShowImport(false)} />

      <ConfirmDialog
        isOpen={!!deleteConfirmId}
        title="Delete Playlist"
        message={`Are you sure you want to delete "${playlists.find(p => p.id === deleteConfirmId)?.name ?? 'this playlist'}"? This cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleteConfirmId) removePlaylist(deleteConfirmId);
          setDeleteConfirmId(null);
        }}
        onCancel={() => setDeleteConfirmId(null)}
      />
    </motion.div>
  );
}
