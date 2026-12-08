import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Download, X, Loader2, FileText, Music } from 'lucide-react';
import { useLibraryStore } from '@/store/libraryStore';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ModalDialog } from './ModalDialog';

interface ImportPlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ImportPlaylistModal({ isOpen, onClose }: ImportPlaylistModalProps) {
  const [tab, setTab] = useState<'spotify' | 'text'>('text');

  // Spotify State
  const [url, setUrl] = useState('');

  // Text State
  const [playlistName, setPlaylistName] = useState('');
  const [tracksText, setTracksText] = useState('');

  // Shared State
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTrack, setCurrentTrack] = useState('');
  const [error, setError] = useState('');

  const { importSpotifyPlaylist, importTextPlaylist } = useLibraryStore();
  const navigate = useNavigate();

  const handleImport = async () => {
    setError('');
    setIsImporting(true);
    setProgress(0);
    setCurrentTrack('Starting import...');

    try {
      let playlistId = '';
      if (tab === 'spotify') {
        if (!url.includes('spotify.com/playlist/')) {
          throw new Error('Please enter a valid Spotify playlist URL.');
        }
        setCurrentTrack('Fetching playlist metadata...');
        playlistId = await importSpotifyPlaylist(url, (p, track) => {
          setProgress(p);
          if (track) setCurrentTrack(track);
        });
      } else {
        if (!playlistName.trim()) {
          throw new Error('Please enter a name for the playlist.');
        }
        const tracks = tracksText
          .split('\n')
          .map(t => t.trim())
          .filter(Boolean);
        if (tracks.length === 0) {
          throw new Error('Please enter at least one track.');
        }
        playlistId = await importTextPlaylist(playlistName, tracks, (p, track) => {
          setProgress(p);
          if (track) setCurrentTrack(track);
        });
      }

      onClose();
      navigate(`/local-playlist/${playlistId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to import playlist');
      setIsImporting(false);
    }
  };

  return (
    <ModalDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isImporting) onClose();
      }}
      title="Import Playlist"
      description="Import a playlist from Spotify or plain text"
      zIndexClassName="z-[200]"
      disableOutsideClose={isImporting}
      contentClassName="w-full max-w-lg p-6 relative overflow-hidden rounded-2xl bg-[#0f172a]/90 backdrop-blur-2xl border border-brand-500/30 shadow-[0_0_40px_rgba(59,130,246,0.15)] max-h-[88dvh] overflow-y-auto overscroll-contain no-scrollbar"
    >
      <button
        type="button"
        onClick={onClose}
        disabled={isImporting}
        aria-label="Close"
        className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center active:scale-[0.96] transition-all duration-150 ease-out disabled:opacity-50"
      >
        <X size={18} aria-hidden="true" />
      </button>

      <div className="flex items-center gap-3 text-white mb-6 pr-8">
        <div className="w-10 h-10 rounded-full bg-brand-500/20 flex items-center justify-center text-brand-400 flex-shrink-0">
          <Download size={20} aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-xl font-bold">Import Playlist</h2>
          <p className="text-sm text-white/55">From Spotify or plain text</p>
        </div>
      </div>

      <div role="tablist" aria-label="Import source" className="flex rounded-lg bg-white/5 p-1 mb-6">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'text'}
          onClick={() => setTab('text')}
          className={clsx(
            'flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-all',
            tab === 'text' ? 'bg-white/10 text-white shadow-sm' : 'text-white/55 hover:text-white/85'
          )}
          disabled={isImporting}
        >
          <FileText size={16} aria-hidden="true" /> Plain Text
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'spotify'}
          onClick={() => setTab('spotify')}
          className={clsx(
            'flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-all',
            tab === 'spotify' ? 'bg-white/10 text-white shadow-sm' : 'text-white/55 hover:text-white/85'
          )}
          disabled={isImporting}
        >
          <Music size={16} aria-hidden="true" /> Spotify Link
        </button>
      </div>

      <div className="space-y-4">
        {tab === 'spotify' ? (
          <div>
            <label
              htmlFor="import-spotify-url"
              className="block text-xs text-white/55 uppercase tracking-wider mb-2 font-medium"
            >
              Spotify Playlist URL
            </label>
            <input
              id="import-spotify-url"
              type="url"
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="https://open.spotify.com/playlist/..."
              className="input-glass w-full text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-brand-500/60"
              disabled={isImporting}
            />
            <p className="text-xs text-white/55 mt-2">
              Note: Due to API limits, Spotify URL imports are limited to 100 tracks. For larger playlists, copy the tracks and use Plain Text.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="import-playlist-name"
                className="block text-xs text-white/55 uppercase tracking-wider mb-2 font-medium"
              >
                Playlist Name
              </label>
              <input
                id="import-playlist-name"
                type="text"
                value={playlistName}
                onChange={e => setPlaylistName(e.target.value)}
                placeholder="My Awesome Playlist"
                className="input-glass w-full text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-brand-500/60"
                disabled={isImporting}
              />
            </div>
            <div>
              <label
                htmlFor="import-tracks-text"
                className="block text-xs text-white/55 uppercase tracking-wider mb-2 font-medium"
              >
                Tracks (One per line)
              </label>
              <textarea
                id="import-tracks-text"
                value={tracksText}
                onChange={e => setTracksText(e.target.value)}
                placeholder={'Song Name - Artist\nAnother Song - Another Artist'}
                className="input-glass w-full min-h-[150px] resize-y text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-brand-500/60"
                disabled={isImporting}
              />
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="text-red-300 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-3.5 py-2.5">
            {error}
          </div>
        )}

        {isImporting && (
          <div className="bg-white/5 rounded-xl p-4 space-y-3 border border-white/10">
            <div className="flex items-center justify-between text-sm">
              <span className="text-white/75">Importing...</span>
              <span className="text-brand-400 font-medium tabular-nums">{progress}%</span>
            </div>
            <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-brand-500 rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
              />
            </div>
            <div className="text-xs text-white/55 truncate flex items-center gap-2">
              <Loader2 size={12} className="animate-spin flex-shrink-0" aria-hidden="true" />
              <span>{currentTrack}</span>
            </div>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            className="btn-ghost flex-1 justify-center disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={
              isImporting ||
              (tab === 'spotify' ? !url.trim() : !playlistName.trim() || !tracksText.trim())
            }
            className="btn-primary flex-1 justify-center disabled:opacity-50"
          >
            {isImporting ? 'Importing...' : 'Start Import'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
