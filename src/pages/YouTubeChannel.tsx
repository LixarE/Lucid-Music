import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getYouTubeChannel } from '@/api/youtube';
import { SongCard, SkeletonCard } from '@/components/Cards';
import { ArrowLeft, Play, Tv2, Heart } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { motion } from 'framer-motion';

export function YouTubeChannelPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const playSong = usePlayerStore(s => s.playSong);
  const { isArtistFollowed, followArtistAction, unfollowArtistAction } = useLibraryStore();
  const isSaved = id ? isArtistFollowed(id) : false;

  const { data: channel, isLoading } = useQuery({
    queryKey: ['youtube-channel', id],
    queryFn: () => getYouTubeChannel(id!),
    enabled: !!id,
  });

  const handlePlayAll = () => {
    if (channel?.videos && channel.videos.length > 0) {
      playSong(channel.videos[0], channel.videos);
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

  if (!channel) return null;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto pb-24 no-scrollbar">
      {/* Header */}
      <div className="relative h-64 md:h-80 flex items-end p-6 bg-gradient-to-t from-surface-0 to-transparent">
        <div 
          className="absolute inset-0 z-[-1] opacity-20 bg-cover bg-center blur-2xl" 
          style={{ backgroundImage: `url(${channel.image || './placeholder-art.svg'})` }} 
        />
        
        <button 
          onClick={() => navigate(-1)} 
          className="absolute top-6 left-6 btn-icon bg-black/20 hover:bg-black/40 text-white w-10 h-10 rounded-full"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="flex flex-col md:flex-row gap-6 items-center md:items-end w-full pt-16 md:pt-0 text-center md:text-left">
          <img 
            src={channel.image || './placeholder-art.svg'} 
            alt={channel.name} 
            className="w-40 h-40 md:w-52 md:h-52 rounded-full shadow-2xl object-cover border-4 border-surface-0" 
          />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-white/70 uppercase tracking-widest mb-2 flex items-center justify-center md:justify-start gap-1">
              <Tv2 size={14} /> YouTube Channel
            </h4>
            <h1 className="text-3xl md:text-6xl font-display font-bold text-white mb-3 line-clamp-2">
              {channel.name}
            </h1>
            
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
                    const artistData = {
                      id: channel.id,
                      name: channel.name,
                      image: channel.image,
                      type: 'channel',
                      source: 'youtube'
                    };
                    if (isSaved) {
                      await unfollowArtistAction(channel.id);
                    } else {
                      await followArtistAction(artistData);
                    }
                  }}
                  className={`w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors ${
                    isSaved ? 'text-brand-500' : 'text-white/70 hover:text-white'
                  }`}
                  title="Follow Channel"
                >
                  <Heart size={20} fill={isSaved ? 'currentColor' : 'none'} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 max-w-5xl mx-auto space-y-8">
        {channel.videos && channel.videos.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <h2 className="text-xl font-bold text-white mb-4">Latest Videos</h2>
            <div className="space-y-1">
              {channel.videos.map((video: any, idx: number) => (
                <SongCard 
                  key={video.id} 
                  song={video} 
                  queue={channel.videos} 
                  index={idx + 1} 
                  showIndex 
                  compact 
                />
              ))}
            </div>
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
