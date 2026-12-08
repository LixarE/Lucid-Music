import React, { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { X, Plus, Music } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { ArtworkImage } from './ArtworkImage';
import { decodeHtml } from '@/utils/text';
import type { Song } from '@/types/media';

export function AddToPlaylistModal() {
  const { songToAdd, setSongToAdd } = usePlayerStore(
    useShallow(s => ({
      songToAdd: s.songToAdd,
      setSongToAdd: s.setSongToAdd,
    }))
  );
  const { playlists, addSongToPlaylist, createNewPlaylist } = useLibraryStore();
  const [isCreating, setIsCreating] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [displaySong, setDisplaySong] = useState<Song | null>(songToAdd);

  useEffect(() => {
    if (songToAdd) {
      setDisplaySong(songToAdd);
    }
  }, [songToAdd]);

  const handleClose = () => {
    setSongToAdd(null);
    setIsCreating(false);
    setNewPlaylistName('');
  };

  const handleAddToPlaylist = async (playlistId: string) => {
    if (!songToAdd) return;
    await addSongToPlaylist(playlistId, songToAdd);
    handleClose();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim() || !songToAdd) return;

    const newPlaylist = await createNewPlaylist(newPlaylistName.trim());
    await addSongToPlaylist(newPlaylist.id, songToAdd);
    handleClose();
  };

  return (
    <ModalDialog
      open={Boolean(songToAdd)}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
      title="Add to Playlist"
      description={displaySong ? `Add ${decodeHtml(displaySong.title)} to a playlist` : 'Add song to a playlist'}
      zIndexClassName="z-[200]"
      contentClassName="bg-surface-50 border border-white/10 rounded-2xl p-6 w-full max-w-sm shadow-2xl"
    >
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-bold text-white">Add to Playlist</h2>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center active:scale-[0.96] transition-all duration-150 ease-out"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {displaySong && (
        <div className="flex items-center gap-4 mb-6 p-3 bg-white/5 rounded-xl border border-white/5">
          <ArtworkImage
            src={displaySong.albumArt}
            fallbackId={displaySong.id}
            alt={decodeHtml(displaySong.title)}
            className="w-12 h-12 rounded-lg object-cover flex-shrink-0"
          />
          <div className="overflow-hidden min-w-0">
            <p className="text-white font-medium truncate">{decodeHtml(displaySong.title)}</p>
            <p className="text-white/55 text-sm truncate">{decodeHtml(displaySong.artist)}</p>
          </div>
        </div>
      )}

      {!isCreating ? (
        <>
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="w-full flex items-center justify-center gap-2 py-3 mb-4 rounded-xl border border-white/10 text-white hover:bg-white/5 active:scale-[0.96] transition-all duration-150 ease-out font-medium text-sm"
          >
            <Plus size={18} aria-hidden="true" />
            <span>New Playlist</span>
          </button>

          <div className="space-y-2 max-h-60 overflow-y-auto overscroll-contain pr-1 no-scrollbar">
            {playlists.length === 0 ? (
              <p className="text-center text-white/55 text-sm py-4">No playlists yet</p>
            ) : (
              playlists.map(playlist => {
                const imgUrl =
                  playlist.cover_url ||
                  playlist.coverArt ||
                  (typeof playlist.image === 'string'
                    ? playlist.image
                    : playlist.image?.[2]?.url) ||
                  (playlist.images && playlist.images[0]);
                const count = playlist.songCount || 0;
                const title = decodeHtml(playlist.title || playlist.name);

                return (
                  <button
                    key={playlist.id}
                    type="button"
                    onClick={() => handleAddToPlaylist(playlist.id)}
                    className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-white/5 active:scale-[0.98] transition-all text-left"
                  >
                    <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center text-white/55 overflow-hidden flex-shrink-0">
                      {imgUrl ? (
                        <ArtworkImage src={imgUrl} alt={title} className="w-full h-full object-cover" />
                      ) : (
                        <Music size={18} aria-hidden="true" />
                      )}
                    </div>
                    <div className="flex-1 overflow-hidden min-w-0">
                      <p className="text-white truncate font-medium text-sm">{title}</p>
                      <p className="text-white/55 text-xs truncate tabular-nums">
                        {count} {count === 1 ? 'song' : 'songs'}
                      </p>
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
            <label htmlFor="new-playlist-name" className="block text-white/75 text-sm mb-2 font-medium">
              Playlist Name
            </label>
            <input
              id="new-playlist-name"
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-base sm:text-sm text-white placeholder-white/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 focus:border-brand-500 transition-all"
              placeholder="My Awesome Playlist"
              autoFocus
            />
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="flex-1 py-3 rounded-xl border border-white/10 text-white/80 hover:text-white hover:bg-white/5 active:scale-[0.96] transition-all duration-150 ease-out font-medium text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!newPlaylistName.trim()}
              className="flex-1 py-3 rounded-xl bg-brand-500 text-white font-semibold text-sm hover:bg-brand-400 active:scale-[0.96] transition-all duration-150 ease-out disabled:opacity-50"
            >
              Create
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
