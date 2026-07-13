import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Download, X, Check, Loader2, FileText, Music } from 'lucide-react';
import { useLibraryStore } from '@/store/libraryStore';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';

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
          throw new Error('Please enter a valid Spotify Playlist URL.');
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
        const tracks = tracksText.split('\n').map(t => t.trim()).filter(Boolean);
        if (tracks.length === 0) {
          throw new Error('Please enter at least one track.');
        }
        playlistId = await importTextPlaylist(playlistName, tracks, (p, track) => {
          setProgress(p);
          if (track) setCurrentTrack(track);
        });
      }

      onClose();
      // Navigate to the newly created playlist
      navigate(`/local-playlist/${playlistId}`);
    } catch (err: any) {
      setError(err.message || 'Failed to import playlist');
      setIsImporting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            className="absolute inset-0 bg-black/60 backdrop-blur-sm" 
            onClick={() => !isImporting && onClose()} 
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="w-full max-w-lg p-6 relative z-10 overflow-hidden rounded-2xl bg-[#0f172a]/80 backdrop-blur-2xl border border-brand-500/30 shadow-[0_0_40px_rgba(59,130,246,0.15)]"
          >
            <button 
              onClick={onClose}
              disabled={isImporting}
              className="absolute top-4 right-4 text-white/50 hover:text-white disabled:opacity-50"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-3 text-white mb-6">
              <div className="w-10 h-10 rounded-full bg-brand-500/20 flex items-center justify-center text-brand-400">
                <Download size={20} />
              </div>
              <div>
                <h2 className="text-xl font-bold">Import Playlist</h2>
                <p className="text-sm text-white/50">From Spotify or plain text</p>
              </div>
            </div>

            <div className="flex rounded-lg bg-white/5 p-1 mb-6">
              <button
                onClick={() => setTab('text')}
                className={clsx(
                  "flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-all",
                  tab === 'text' ? "bg-white/10 text-white shadow-sm" : "text-white/50 hover:text-white/80"
                )}
                disabled={isImporting}
              >
                <FileText size={16} /> Plain Text
              </button>
              <button
                onClick={() => setTab('spotify')}
                className={clsx(
                  "flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-all",
                  tab === 'spotify' ? "bg-white/10 text-white shadow-sm" : "text-white/50 hover:text-white/80"
                )}
                disabled={isImporting}
              >
                <Music size={16} /> Spotify Link
              </button>
            </div>

            <div className="space-y-4">
              {tab === 'spotify' ? (
                <div>
                  <label className="block text-xs text-white/50 uppercase tracking-wider mb-2 font-medium">Spotify Playlist URL</label>
                  <input
                    type="text"
                    value={url}
                    onChange={e => setUrl(e.target.value)}
                    placeholder="https://open.spotify.com/playlist/..."
                    className="input-glass w-full"
                    disabled={isImporting}
                  />
                  <p className="text-xs text-white/40 mt-2">
                    Note: Due to API limits, Spotify URL imports are limited to 100 tracks. For larger playlists, copy the tracks and use the Plain Text importer.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs text-white/50 uppercase tracking-wider mb-2 font-medium">Playlist Name</label>
                    <input
                      type="text"
                      value={playlistName}
                      onChange={e => setPlaylistName(e.target.value)}
                      placeholder="My Awesome Playlist"
                      className="input-glass w-full"
                      disabled={isImporting}
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-white/50 uppercase tracking-wider mb-2 font-medium">Tracks (One per line)</label>
                    <textarea
                      value={tracksText}
                      onChange={e => setTracksText(e.target.value)}
                      placeholder="Song Name - Artist&#10;Another Song - Another Artist"
                      className="input-glass w-full min-h-[150px] resize-y"
                      disabled={isImporting}
                    />
                  </div>
                </div>
              )}
              
              {error && <div className="text-red-400 text-sm">{error}</div>}

              {isImporting && (
                <div className="bg-white/5 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-white/70">Importing...</span>
                    <span className="text-brand-400 font-medium">{progress}%</span>
                  </div>
                  <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                    <motion.div 
                      className="h-full bg-brand-500 rounded-full"
                      initial={{ width: 0 }}
                      animate={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="text-xs text-white/40 truncate flex items-center gap-2">
                    <Loader2 size={12} className="animate-spin flex-shrink-0" />
                    {currentTrack}
                  </div>
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button 
                  onClick={onClose} 
                  disabled={isImporting} 
                  className="btn-ghost flex-1 justify-center disabled:opacity-50"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleImport} 
                  disabled={isImporting || (tab === 'spotify' ? !url.trim() : (!playlistName.trim() || !tracksText.trim()))} 
                  className="btn-primary flex-1 justify-center disabled:opacity-50"
                >
                  {isImporting ? 'Importing...' : 'Start Import'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
