import React, { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Plus, Music } from 'lucide-react';

export function AddToPlaylistModal() {
  const { songToAdd, setSongToAdd } = usePlayerStore(useShallow(s => ({
    songToAdd: s.songToAdd,
    setSongToAdd: s.setSongToAdd,
  })));
  const { playlists, addSongToPlaylist, createNewPlaylist } = useLibraryStore();
  const [isCreating, setIsCreating] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  
  if (!songToAdd) return null;

  const handleClose = () => {
    setSongToAdd(null);
    setIsCreating(false);
    setNewPlaylistName('');
  };

  const handleAddToPlaylist = async (playlistId: string) => {
    await addSongToPlaylist(playlistId, songToAdd);
    handleClose();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    
    const newPlaylist = await createNewPlaylist(newPlaylistName);
    await addSongToPlaylist(newPlaylist.id, songToAdd);
    handleClose();
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="bg-surface-0 border border-white/10 rounded-2xl p-6 w-full max-w-sm shadow-2xl"
        >
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold text-white">Add to Playlist</h2>
            <button onClick={handleClose} className="text-white/50 hover:text-white">
              <X size={20} />
            </button>
          </div>

          <div className="flex items-center gap-4 mb-6 p-3 bg-white/5 rounded-xl">
            <img 
              src={songToAdd.albumArt || './placeholder-art.svg'} 
              alt={songToAdd.title} 
              className="w-12 h-12 rounded object-cover" 
            />
            <div className="overflow-hidden">
              <p className="text-white font-medium truncate">{songToAdd.title}</p>
              <p className="text-white/50 text-sm truncate">{songToAdd.artist}</p>
            </div>
          </div>

          {!isCreating ? (
            <>
              <button 
                onClick={() => setIsCreating(true)}
                className="w-full flex items-center justify-center gap-2 py-3 mb-4 rounded-xl border border-white/10 text-white hover:bg-white/5 transition-colors"
              >
                <Plus size={18} />
                <span>New Playlist</span>
              </button>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-2 no-scrollbar">
                {playlists.length === 0 ? (
                  <p className="text-center text-white/40 text-sm py-4">No playlists yet</p>
                ) : (
                    playlists.map(playlist => {
                      const imgUrl = playlist.cover_url || playlist.coverArt || (typeof playlist.image === 'string' ? playlist.image : playlist.image?.[2]?.url) || (playlist.images && playlist.images[0]);
                      return (
                        <button
                          key={playlist.id}
                          onClick={() => handleAddToPlaylist(playlist.id)}
                          className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-white/5 transition-colors text-left"
                        >
                          <div className="w-10 h-10 rounded bg-white/10 flex items-center justify-center text-white/50">
                            {imgUrl ? (
                              <img src={imgUrl} alt="" className="w-full h-full object-cover rounded" />
                            ) : (
                              <Music size={18} />
                            )}
                          </div>
                          <div className="flex-1 overflow-hidden">
                            <p className="text-white truncate">{playlist.title || playlist.name}</p>
                            <p className="text-white/50 text-xs truncate">{playlist.songCount || 0} songs</p>
                          </div>
                        </button>
                      );
                    })
                )}
              </div>
            </>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-white/70 text-sm mb-2">Playlist Name</label>
                <input 
                  type="text" 
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-brand-500"
                  placeholder="My Awesome Playlist"
                  autoFocus
                />
              </div>
              <div className="flex gap-3">
                <button 
                  type="button" 
                  onClick={() => setIsCreating(false)}
                  className="flex-1 py-3 rounded-xl border border-white/10 text-white hover:bg-white/5"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={!newPlaylistName.trim()}
                  className="flex-1 py-3 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-400 disabled:opacity-50"
                >
                  Create
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
