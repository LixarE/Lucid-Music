import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Play, TrendingUp, Clock, Sparkles, Tv2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { getHomeData, getTrending } from '@/api/jiosaavn';
import { getRecentlyPlayed, getRecentlyPlayedAlbums, getRecentlyPlayedChannels, type RecentChannel } from '@/api/library';
import { searchYouTube } from '@/api/youtube';
import { SongCard, AlbumCard, PlaylistCard, SkeletonCard } from '@/components/Cards';
import { SettingsModal } from '@/components/SettingsModal';
import { usePlayerStore } from '@/store/playerStore';
import { useScrollRestoration } from '@/hooks/useScrollRestoration';
import { decodeHtml } from '@/utils/text';
import type { Song } from '@/api/jiosaavn';

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.02 } },
};
const item = { hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0 } };

function SectionHeader({ icon: Icon, title, subtitle }: { icon: any; title: string; subtitle?: string }) {
  return (
    <div className="flex items-center gap-3 mb-5">
      <div className="w-8 h-8 rounded-xl bg-brand-500/20 flex items-center justify-center">
        <Icon size={16} className="text-brand-400" />
      </div>
      <div>
        <h2 className="section-title mb-0">{title}</h2>
        {subtitle && <p className="text-white/30 text-xs">{subtitle}</p>}
      </div>
    </div>
  );
}

function RecentChannelCard({ channel }: { channel: RecentChannel }) {
  const navigate = useNavigate();
  const [imgError, setImgError] = useState(false);

  // Fallback search if channel has no image or image failed to load
  const { data: searchedImage } = useQuery({
    queryKey: ['yt-channel-avatar', channel.name],
    queryFn: async () => {
      try {
        const res = await searchYouTube(channel.name);
        const first = res.channels?.[0];
        return first?.image || first?.thumbnail || first?.avatar || null;
      } catch {
        return null;
      }
    },
    enabled: (!channel.image || imgError) && Boolean(channel.name),
    staleTime: 60 * 60 * 1000,
  });

  const rawImage = !imgError && channel.image ? channel.image : (searchedImage || '');
  let finalImage = rawImage;
  if (typeof finalImage === 'string' && finalImage.startsWith('//')) {
    finalImage = 'https:' + finalImage;
  }
  const displayImage = finalImage || '/placeholder-art.svg';

  return (
    <div
      onClick={() => navigate(`/youtube/channel/${channel.id || channel.name}`)}
      className="flex flex-col items-center gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.07] hover:border-red-500/30 cursor-pointer group sm:transition-all sm:duration-300 sm:hover:-translate-y-1"
    >
      <div className="relative w-20 h-20 sm:w-24 sm:h-24">
        <img
          src={displayImage}
          alt={channel.name}
          loading="lazy"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover rounded-full border-2 border-white/10 group-hover:border-red-400/50 transition-all shadow-md bg-surface-2"
        />
        <div className="absolute inset-0 rounded-full bg-red-500/20 opacity-0 group-hover:opacity-100 transition-all" />
      </div>
      <div className="text-center w-full min-w-0">
        <div className="text-sm font-semibold text-white truncate max-w-full group-hover:text-red-300 transition-colors">
          {decodeHtml(channel.name)}
        </div>
        <div className="text-[11px] text-white/40 flex items-center justify-center gap-1 mt-0.5">
          <Tv2 size={11} className="text-red-400/80" />
          <span>Channel</span>
        </div>
      </div>
    </div>
  );
}

export function HomePage() {
  const playSong = usePlayerStore(s => s.playSong);
  const [greeting, setGreeting] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const scrollRef = useScrollRestoration('/home');

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 12) setGreeting('Good Morning');
    else if (hour < 17) setGreeting('Good Afternoon');
    else setGreeting('Good Evening');
  }, []);

  const { data: homeData, isLoading: homeLoading } = useQuery({
    queryKey: ['home'],
    queryFn: getHomeData,
    staleTime: 5 * 60 * 1000,
  });

  const { data: trending, isLoading: trendingLoading } = useQuery({
    queryKey: ['trending'],
    queryFn: getTrending,
    staleTime: 5 * 60 * 1000,
  });

  const { data: recentlyPlayed } = useQuery({
    queryKey: ['recent', 12],
    queryFn: () => getRecentlyPlayed(12),
    staleTime: 60 * 1000,
  });

  const { data: recentlyPlayedAlbums } = useQuery({
    queryKey: ['recent-albums', 5],
    queryFn: () => getRecentlyPlayedAlbums(5),
    staleTime: 60 * 1000,
  });

  const { data: recentChannels } = useQuery({
    queryKey: ['recent-yt-channels'],
    queryFn: () => getRecentlyPlayedChannels(10),
    staleTime: 30 * 1000,
  });

  const charts: any[] = homeData?.charts || trending?.charts || [];
  const modules = homeData?.modules || {};

  return (
    <motion.div
      ref={scrollRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="h-full overflow-y-auto no-scrollbar"
    >
      <div className="p-6 pb-8 max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8 flex items-start justify-between">
          <div>
            <motion.h1
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-3xl font-display font-bold text-white mb-1"
            >
              {greeting} <span className="glow-text">✨</span>
            </motion.h1>
            <p className="text-white/40">Discover what's trending today</p>
          </div>
          
          <button 
            onClick={() => setShowSettings(true)}
            className="btn-icon w-10 h-10 bg-white/5 border border-white/10 hover:bg-white/10 text-white/70 hover:text-white"
          >
            <Sparkles size={20} className="hidden" /> {/* Keep sparkles import active if used elsewhere */}
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
        </div>

        {/* Featured / Charts Banner */}
        {charts.length > 0 && (
          <section className="mb-10 page-section">
            <SectionHeader icon={TrendingUp} title="Trending Charts" subtitle="What's hot right now" />
            <motion.div
              variants={container}
              initial="hidden"
              animate="show"
              className="flex flex-row overflow-x-auto no-scrollbar sm:grid sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 pb-4 -mx-6 px-6 sm:mx-0 sm:px-0 sm:pb-0"
            >
              {charts.slice(0, 6).map((chart: any, i: number) => (
                <motion.div key={chart.id || i} variants={item} className="min-w-[85vw] sm:min-w-0">
                  <PlaylistCard
                    playlist={{
                      ...chart,
                      coverArt: typeof chart.image === 'string' ? chart.image : chart.image?.find?.((img: any) => img.quality === '500x500')?.url || chart.image?.[2]?.url || chart.image,
                      name: chart.name || chart.title,
                    }}
                  />
                </motion.div>
              ))}
              {trendingLoading && homeLoading && Array.from({ length: 6 }).map((_, i) => <div key={i} className="min-w-[85vw] sm:min-w-0"><SkeletonCard /></div>)}
            </motion.div>
          </section>
        )}

        {/* Recently Played */}
        {recentlyPlayed && recentlyPlayed.length > 0 && (
          <section className="mb-10 page-section">
            <SectionHeader icon={Clock} title="Recently Played" subtitle="Pick up where you left off" />
            <div className="grid grid-rows-3 grid-flow-col auto-cols-[85vw] overflow-x-auto no-scrollbar pb-4 -mx-6 px-6 gap-2 sm:mx-0 sm:px-0 sm:pb-0 sm:grid-rows-none sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-2">
              {recentlyPlayed.map((song: Song) => (
                <div key={song.id} className="">
                  <SongCard song={song} queue={recentlyPlayed} compact />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recently Played Albums */}
        {recentlyPlayedAlbums && recentlyPlayedAlbums.length > 0 && (
          <section className="mb-10 page-section">
            <SectionHeader icon={Sparkles} title="Recently Played Albums" subtitle="Jump back into your favorites" />
            <div className="flex flex-row overflow-x-auto no-scrollbar sm:grid sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 pb-4 -mx-6 px-6 sm:mx-0 sm:px-0 sm:pb-0">
              {recentlyPlayedAlbums.map((album: any) => (
                <div key={album.id} className="min-w-[40vw] sm:min-w-0">
                  <AlbumCard album={{
                    ...album,
                    image: album.coverArt || album.image
                  }} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recently Played YouTube Channels */}
        {recentChannels && recentChannels.length > 0 && (
          <section className="mb-10 page-section">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-8 h-8 rounded-xl bg-red-500/20 flex items-center justify-center">
                <Tv2 size={16} className="text-red-400" />
              </div>
              <div>
                <h2 className="section-title mb-0">Recent Channels</h2>
                <p className="text-white/30 text-xs">YouTube channels you recently tuned into</p>
              </div>
            </div>
            <div className="flex flex-row overflow-x-auto no-scrollbar sm:grid sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 pb-4 -mx-6 px-6 sm:mx-0 sm:px-0 sm:pb-0">
              {recentChannels.map((channel: any) => (
                <div key={channel.id || channel.name} className="min-w-[36vw] sm:min-w-0 flex-shrink-0">
                  <RecentChannelCard channel={channel} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* New Releases / Modules */}
        {modules.new_releases?.data && (
          <section className="mb-10 page-section">
            <SectionHeader icon={Sparkles} title="New Releases" subtitle="Fresh from the artists" />
            <motion.div variants={container} initial="hidden" animate="show" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
              {modules.new_releases.data.slice(0, 6).map((album: any, i: number) => (
                <motion.div key={album.id || i} variants={item}>
                  <AlbumCard album={album} />
                </motion.div>
              ))}
            </motion.div>
          </section>
        )}

        {/* Top Playlists */}
        {modules.top_playlists?.data && (
          <section className="mb-10 page-section">
            <SectionHeader icon={Play} title="Featured Playlists" subtitle="Curated for you" />
            <motion.div variants={container} initial="hidden" animate="show" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
              {modules.top_playlists.data.slice(0, 6).map((pl: any, i: number) => (
                <motion.div key={pl.id || i} variants={item}>
                  <PlaylistCard
                    playlist={{
                      ...pl,
                      coverArt: typeof pl.image === 'string' ? pl.image : pl.image?.find?.((img: any) => img.quality === '500x500')?.url || pl.image?.[2]?.url || pl.image,
                      name: pl.name || pl.title,
                    }}
                  />
                </motion.div>
              ))}
            </motion.div>
          </section>
        )}

        {/* Loading state */}
        {homeLoading && charts.length === 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-10">
            {Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        )}

        {/* No content fallback */}
        {!homeLoading && !trendingLoading && charts.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-white/30 gap-4">
            <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center">
              <TrendingUp size={28} />
            </div>
            <div className="text-center">
              <p className="font-medium">Backend not connected</p>
              <p className="text-sm mt-1">Make sure the backend server is running on port 3001</p>
            </div>
          </div>
        )}
      </div>
      
      <SettingsModal isOpen={showSettings} onClose={() => setShowSettings(false)} />
    </motion.div>
  );
}
