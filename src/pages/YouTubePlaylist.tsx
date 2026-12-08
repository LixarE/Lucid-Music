import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getYouTubePlaylist } from '@/api/youtube';
import { SongCard, SkeletonCard } from '@/components/Cards';
import { FALLBACK_ART } from '@/components/ArtworkImage';
import { ArrowLeft, Play, Download, Heart, Tv2 } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useDownloadStore } from '@/store/downloadStore';
import { useScrollRestoration } from '@/hooks/useScrollRestoration';
import { decodeHtml } from '@/utils/text';
import { motion } from 'framer-motion';
import type { Song } from '@/types/media';

export function YouTubePlaylistPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const playSong = usePlayerStore(s => s.playSong);
  const { saveRemotePlaylistAction } = useLibraryStore();
  const { isDownloading, addToQueue } = useDownloadStore();
  const [isSaved, setIsSaved] = useState(false);
  const scrollRef = useScrollRestoration('/youtube/playlist/' + (id || ''));

  const { data: playlist, isLoading, isError } = useQuery({
    queryKey: ['youtube-playlist', id],
    queryFn: () => getYouTubePlaylist(id!),
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });

  const handlePlayAll = () => {
    if (playlist?.songs && playlist.songs.length > 0) {
      playSong(playlist.songs[0], playlist.songs);
    }
  };

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="h-64 skeleton rounded-2xl mb-6" />
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !playlist) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-[50vh] text-center">
        <button
          type="button"
          aria-label="Go back"
          onClick={() => navigate(-1)} 
          className="btn-icon bg-white/5 hover:bg-white/10 text-white w-10 h-10 rounded-full mb-6 self-start"
        >
          <ArrowLeft size={20} />
        </button>
        <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center text-red-400 mb-4">
          <Tv2 size={32} />
        </div>
        <h2 className="text-xl font-bold text-white mb-2">Playlist Not Available</h2>
        <p className="text-sm text-white/60 max-w-sm">
          Could not load this YouTube playlist. It may be private or removed.
        </p>
      </div>
    );
  }

  const coverImg = playlist.image || playlist.coverArt || FALLBACK_ART;
  const playlistTitle = decodeHtml(playlist.title || playlist.name) || 'Playlist cover';

  return (
    <motion.div ref={scrollRef} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto pb-24 no-scrollbar">
      {/* Header */}
      <div className="relative min-h-[22rem] md:min-h-80 flex items-end p-6 bg-gradient-to-t from-surface-0 to-transparent pt-20">
        <div 
          className="absolute inset-0 z-[-1] opacity-25 bg-cover bg-center blur-2xl" 
          style={{ backgroundImage: `url("${coverImg}")` }} 
        />
        
        <button
          type="button"
          aria-label="Go back"
          onClick={() => navigate(-1)} 
          className="absolute top-6 left-6 btn-icon bg-black/40 hover:bg-black/60 text-white w-10 h-10 rounded-full z-10 backdrop-blur-md"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="flex flex-col md:flex-row gap-6 items-center md:items-end w-full text-center md:text-left z-10">
          <img 
            src={coverImg} 
            alt={playlistTitle} 
            className="w-36 h-36 md:w-52 md:h-52 rounded-2xl shadow-2xl object-cover flex-shrink-0 bg-surface-1" 
          />
          <div className="flex-1 min-w-0">
            <h4 className="text-xs font-bold text-red-400 uppercase tracking-widest mb-2 flex items-center justify-center md:justify-start gap-1.5">
              <Tv2 size={14} /> YouTube Playlist
            </h4>
            <h1 className="text-3xl md:text-5xl font-display font-bold text-white mb-3 line-clamp-2">
              {playlistTitle}
            </h1>
            <div className="flex items-center gap-3 text-white/60 text-sm justify-center md:justify-start">
              <span className="text-white font-medium">YouTube</span>
              {playlist.songs && (
                <>
                  <span>•</span>
                  <span className="tabular-nums">{playlist.songs.length} {playlist.songs.length === 1 ? 'video' : 'videos'}</span>
                </>
              )}
            </div>
            
            <div className="flex items-center gap-4 mt-6 justify-center md:justify-start">
              {playlist.songs && playlist.songs.length > 0 && (
                <button
                  type="button"
                  aria-label={`Play ${playlistTitle}`}
                  onClick={handlePlayAll}
                  className="btn-primary w-14 h-14 rounded-full flex items-center justify-center pl-1 shadow-glow"
                  title="Play All"
                >
                  <Play fill="currentColor" size={26} />
                </button>
              )}
              
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-full p-1.5 backdrop-blur-md">
                <button
                  type="button"
                  aria-label={isSaved ? 'Saved to library' : 'Save playlist to library'}
                  onClick={async () => {
                    setIsSaved(true);
                    await saveRemotePlaylistAction(playlist, playlist.songs || []);
                  }}
                  disabled={isSaved}
                  className={`w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors ${
                    isSaved ? 'text-brand-400' : 'text-white/70 hover:text-white'
                  }`}
                  title={isSaved ? 'Saved to Library' : 'Save to Library'}
                >
                  <Heart size={20} fill={isSaved ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  aria-label="Download playlist"
                  onClick={() => {
                    if (playlist.songs?.length) {
                      addToQueue(playlist.songs);
                    }
                  }}
                  className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
                  title="Download Playlist"
                >
                  {isDownloading ? (
                    <div className="w-4 h-4 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Download size={20} />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 max-w-5xl mx-auto space-y-8">
        {playlist.songs && playlist.songs.length > 0 ? (
          <div className="space-y-1">
            {playlist.songs.map((song: Song, idx: number) => (
              <SongCard 
                key={song.id || idx} 
                song={song} 
                queue={playlist.songs} 
                index={idx + 1} 
                showIndex 
                compact 
              />
            ))}
          </div>
        ) : (
          <div className="py-16 text-center text-white/40">
            <p className="text-base font-medium">No videos found in this playlist</p>
          </div>
        )}
      </div>
    </motion.div>
  );
}
