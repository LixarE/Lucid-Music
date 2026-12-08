import React, { useState, useEffect } from 'react';
import { X, Check } from 'lucide-react';
import { useLibraryStore } from '@/store/libraryStore';
import { updatePlaylist } from '@/api/library';
import { useQueryClient } from '@tanstack/react-query';
import { ModalDialog } from './ModalDialog';

interface RenamePlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  playlistId: string;
  initialName: string;
}

export function RenamePlaylistModal({ isOpen, onClose, playlistId, initialName }: RenamePlaylistModalProps) {
  const [name, setName] = useState(initialName);
  const [isSaving, setIsSaving] = useState(false);
  const { loadLibrary } = useLibraryStore();

  const queryClient = useQueryClient();

  useEffect(() => {
    setName(initialName);
  }, [initialName, isOpen]);

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!name.trim() || name.trim() === initialName) {
      onClose();
      return;
    }

    setIsSaving(true);
    try {
      await updatePlaylist(playlistId, { name: name.trim() });
      await loadLibrary();
      await queryClient.invalidateQueries({ queryKey: ['local-playlist', playlistId] });
      onClose();
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isSaving) onClose();
      }}
      title="Rename Playlist"
      description="Enter a new name for this playlist"
      zIndexClassName="z-[200]"
      disableOutsideClose={isSaving}
      contentClassName="bg-surface-50 w-full max-w-md rounded-2xl border border-white/10 p-6 shadow-2xl relative"
    >
      <button
        type="button"
        onClick={onClose}
        disabled={isSaving}
        aria-label="Close"
        className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center active:scale-[0.96] transition-all duration-150 ease-out disabled:opacity-50"
      >
        <X size={18} aria-hidden="true" />
      </button>

      <h2 className="text-xl font-bold text-white mb-6">Rename Playlist</h2>

      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label
            htmlFor="rename-playlist-input"
            className="block text-xs font-medium text-white/55 uppercase tracking-wider mb-2"
          >
            Name
          </label>
          <input
            id="rename-playlist-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My Awesome Playlist"
            className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-base sm:text-sm text-white placeholder-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 focus:border-brand-500 transition-all"
            autoFocus
          />
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-full text-sm font-semibold text-white/75 hover:text-white hover:bg-white/5 active:scale-[0.96] transition-all duration-150 ease-out disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || !name.trim()}
            className="px-6 py-2.5 rounded-full text-sm font-semibold text-white bg-brand-500 hover:bg-brand-600 shadow-glow active:scale-[0.96] transition-all duration-150 ease-out disabled:opacity-50 flex items-center gap-2"
          >
            {isSaving ? (
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <Check size={16} aria-hidden="true" />
            )}
            Save
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
