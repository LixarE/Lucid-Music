import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getYouTubePlaylist } from '@/api/youtube';
import { SongCard, SkeletonCard } from '@/components/Cards';
import { ArrowLeft, Play, Clock, Heart, Download, Check, Tv2 } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useDownloadStore } from '@/store/downloadStore';
import { motion } from 'framer-motion';

export function YouTubePlaylistPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const playSong = usePlayerStore(s => s.playSong);
  const { saveRemotePlaylistAction } = useLibraryStore();
  const { isDownloading, addToQueue } = useDownloadStore();
  const [isSaved, setIsSaved] = useState(false);

  const { data: playlist, isLoading } = useQuery({
    queryKey: ['youtube-playlist', id],
    queryFn: () => getYouTubePlaylist(id!),
    enabled: !!id,
  });

  const handlePlayAll = () => {
    if (playlist?.songs && playlist.songs.length > 0) {
      playSong(playlist.songs[0], playlist.songs);
    }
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

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto pb-24 no-scrollbar">
      {/* Header */}
      <div className="relative h-64 md:h-80 flex items-end p-6 bg-gradient-to-t from-surface-0 to-transparent">
        <div 
          className="absolute inset-0 z-[-1] opacity-20 bg-cover bg-center blur-2xl" 
          style={{ backgroundImage: `url(${playlist.image || playlist.coverArt || './placeholder-art.svg'})` }} 
        />
        
        <button 
          onClick={() => navigate(-1)} 
          className="absolute top-6 left-6 btn-icon bg-black/20 hover:bg-black/40 text-white w-10 h-10 rounded-full"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="flex flex-col md:flex-row gap-6 items-center md:items-end w-full pt-16 md:pt-0 text-center md:text-left">
          <img 
            src={playlist.image || playlist.coverArt || './placeholder-art.svg'} 
            alt={playlist.title || playlist.name} 
            className="w-40 h-40 md:w-52 md:h-52 rounded-xl shadow-2xl object-cover" 
          />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-white/70 uppercase tracking-widest mb-2 flex items-center justify-center md:justify-start gap-1">
              <Tv2 size={14} /> YouTube Playlist
            </h4>
            <h1 className="text-3xl md:text-5xl font-display font-bold text-white mb-3 line-clamp-2">
              {playlist.title || playlist.name}
            </h1>
            <div className="flex items-center gap-3 text-white/60 text-sm justify-center md:justify-start">
              <span className="text-white font-medium">YouTube</span>
              {playlist.songs && (
                <>
                  <span>•</span>
                  <span>{playlist.songs.length} videos</span>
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
                  onClick={async () => {
                    setIsSaved(true);
                    await saveRemotePlaylistAction(playlist, playlist.songs || []);
                  }}
                  disabled={isSaved}
                  className={`w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors ${
                    isSaved ? 'text-brand-500' : 'text-white/70 hover:text-white'
                  }`}
                  title="Save to Library"
                >
                  <Heart size={20} fill={isSaved ? 'currentColor' : 'none'} />
                </button>
                <button
                  onClick={() => {
                    playlist.songs?.forEach((s: any) => addToQueue(s));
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
          {playlist.songs?.map((song: any, idx: number) => (
            <SongCard 
              key={song.id} 
              song={song} 
              queue={playlist.songs} 
              index={idx + 1} 
              showIndex 
              compact 
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
}
