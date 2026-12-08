import React, { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getYouTubeChannel } from '@/api/youtube';
import { addChannelToRecent } from '@/api/library';
import { SongCard, SkeletonCard } from '@/components/Cards';
import { FALLBACK_ART } from '@/components/ArtworkImage';
import { ArrowLeft, Play, Tv2, Heart } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useScrollRestoration } from '@/hooks/useScrollRestoration';
import { decodeHtml } from '@/utils/text';
import { motion } from 'framer-motion';
import type { Song } from '@/types/media';

export function YouTubeChannelPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const playSong = usePlayerStore(s => s.playSong);
  const { isArtistFollowed, followArtistAction, unfollowArtistAction } = useLibraryStore();
  const isSaved = id ? isArtistFollowed(id) : false;
  const scrollRef = useScrollRestoration('/youtube/channel/' + (id || ''));

  const { data: channel, isLoading, isError } = useQuery({
    queryKey: ['youtube-channel', id],
    queryFn: () => getYouTubeChannel(id!),
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (channel?.name && id) {
      addChannelToRecent({
        id: channel.id || id,
        name: channel.name,
        image: channel.image || channel.avatar || '',
      });
    }
  }, [channel?.id, channel?.name, channel?.image, channel?.avatar, id]);

  const handlePlayAll = () => {
    if (channel?.videos && channel.videos.length > 0) {
      playSong(channel.videos[0], channel.videos);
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

  if (isError || !channel) {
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
        <h2 className="text-xl font-bold text-white mb-2">Channel Not Available</h2>
        <p className="text-sm text-white/60 max-w-sm">
          Could not load the YouTube channel. It may be private, restricted, or unavailable.
        </p>
      </div>
    );
  }

  const channelName = decodeHtml(channel.name) || 'Channel';
  const channelImage = channel.image || FALLBACK_ART;

  return (
    <motion.div ref={scrollRef} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto pb-24 no-scrollbar">
      {/* Header */}
      <div className="relative min-h-[22rem] md:min-h-80 flex items-end p-6 bg-gradient-to-t from-surface-0 to-transparent pt-20">
        <div 
          className="absolute inset-0 z-[-1] opacity-25 bg-cover bg-center blur-2xl" 
          style={{ backgroundImage: `url("${channelImage}")` }} 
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
            src={channelImage} 
            alt={channelName} 
            className="w-36 h-36 md:w-52 md:h-52 rounded-full shadow-2xl object-cover border-4 border-surface-0 flex-shrink-0 bg-surface-1" 
          />
          <div className="flex-1 min-w-0">
            <h4 className="text-xs font-bold text-red-400 uppercase tracking-widest mb-2 flex items-center justify-center md:justify-start gap-1.5">
              <Tv2 size={14} /> YouTube Channel
            </h4>
            <h1 className="text-3xl md:text-5xl font-display font-bold text-white mb-3 line-clamp-2">
              {channelName}
            </h1>
            
            <div className="flex items-center gap-4 mt-6 justify-center md:justify-start">
              {channel.videos && channel.videos.length > 0 && (
                <button
                  type="button"
                  aria-label={`Play videos from ${channelName}`}
                  onClick={handlePlayAll}
                  className="btn-primary w-14 h-14 rounded-full flex items-center justify-center pl-1 shadow-glow"
                  title="Play Channel Videos"
                >
                  <Play fill="currentColor" size={26} />
                </button>
              )}
              
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-full p-1.5 backdrop-blur-md">
                <button
                  type="button"
                  aria-label={isSaved ? 'Unfollow channel' : 'Follow channel'}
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
                    isSaved ? 'text-brand-400' : 'text-white/70 hover:text-white'
                  }`}
                  title={isSaved ? "Unfollow Channel" : "Follow Channel"}
                >
                  <Heart size={20} fill={isSaved ? 'currentColor' : 'none'} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 max-w-5xl mx-auto space-y-8">
        {channel.videos && channel.videos.length > 0 ? (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              Latest Videos
              <span className="text-xs font-normal text-white/60 tabular-nums">({channel.videos.length})</span>
            </h2>
            <div className="space-y-1">
              {channel.videos.map((video: Song, idx: number) => (
                <SongCard 
                  key={video.id || idx} 
                  song={video} 
                  queue={channel.videos} 
                  index={idx + 1} 
                  showIndex 
                  compact 
                />
              ))}
            </div>
          </motion.div>
        ) : (
          <div className="py-16 text-center text-white/40">
            <p className="text-base font-medium">No videos found for this channel</p>
          </div>
        )}
      </div>
    </motion.div>
  );
}
