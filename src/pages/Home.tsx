import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Play,
  TrendingUp,
  Clock,
  Sparkles,
  Tv2,
  Music2,
  Users,
  Settings,
  RefreshCw,
  SlidersHorizontal,
  AlertCircle,
  type LucideIcon,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { getHomeData, searchArtists } from '@/api/jiosaavn';
import { searchYTMusic } from '@/api/ytmusic';
import {
  clearDiscoverSchedule,
  fetchDiscoverHome,
  getCachedDiscoverHome,
  getDiscoverRefreshNeed,
  isDiscoverRouteMissingError,
} from '@/api/discover';
import {
  getRecentlyPlayed,
  getRecentlyPlayedAlbums,
  getRecentlyPlayedChannelsAndArtists,
  getSearchHistory,
  updateRecentEntityMeta,
  type RecentChannelOrArtist,
  type RecentlyPlayedAlbum,
} from '@/api/library';
import { fetchYouTubeRecommendations, searchYouTube } from '@/api/youtube';
import { computeYouTubeVideoProfile } from '@/lib/ytVideoProfile';
import { SongCard, AlbumCard, PlaylistCard, SkeletonCard } from '@/components/Cards';
import { FALLBACK_ART } from '@/components/ArtworkImage';
import { SettingsModal } from '@/components/SettingsModal';
import { TasteStarterCard } from '@/components/TasteStarterCard';
import { useScrollRestoration } from '@/hooks/useScrollRestoration';
import { useTrackerStore } from '@/store/trackerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useToastStore } from '@/store/toastStore';
import { auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import {
  computeTasteProfile,
  getLocalDateKey,
  getRotationSlot,
  getStarterArtists,
  getTimeOfDayBucket,
} from '@/lib/tasteProfile';
import { decodeHtml } from '@/utils/text';
import type {
  Album,
  ImageCandidate,
  Playlist,
  RawImageValue,
  RawPlaylistInput,
  Song,
  TasteArtistSeed,
} from '@/types/media';

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.02 } },
};
const item = { hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0 } };

function resolvePlaylistCover(playlist: Playlist | RawPlaylistInput): string {
  if (playlist.coverArt) return playlist.coverArt;
  if (playlist.cover_url) return playlist.cover_url;
  const rawImage: RawImageValue | undefined = playlist.image;
  if (typeof rawImage === 'string') return rawImage;
  if (Array.isArray(rawImage)) {
    const hq = rawImage.find((img: ImageCandidate) => img.quality === '500x500');
    return hq?.url || rawImage[2]?.url || rawImage[0]?.url || '';
  }
  if (rawImage && typeof rawImage === 'object') {
    return rawImage.url || rawImage.link || '';
  }
  if (typeof playlist.thumbnail === 'string') return playlist.thumbnail;
  return '';
}

function SectionHeader({
  icon: Icon,
  title,
  subtitle,
  action,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 mb-5">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-brand-500/20 flex items-center justify-center flex-shrink-0">
          <Icon size={16} className="text-brand-400" />
        </div>
        <div className="min-w-0">
          <h2 className="section-title mb-0 truncate">{title}</h2>
          {subtitle && <p className="text-white/60 text-xs truncate">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

function isValidRecentEntityId(item: RecentChannelOrArtist): boolean {
  if (!item.id) return false;
  if (item.source === 'ytmusic') return item.id.startsWith('UC');
  if (item.source === 'jiosaavn') return /^\d+$/.test(item.id);
  return item.id !== item.name;
}

function RecentChannelOrArtistCard({ entry }: { entry: RecentChannelOrArtist }) {
  const navigate = useNavigate();
  const [imgError, setImgError] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const hasRealId = isValidRecentEntityId(entry);

  const { data: resolvedMeta } = useQuery({
    queryKey: ['recent-entity-meta', entry.source, entry.name],
    queryFn: async (): Promise<{ id?: string; image?: string } | null> => {
      try {
        const targetLower = entry.name.toLowerCase().trim();
        if (entry.source === 'youtube') {
          const res = await searchYouTube(entry.name);
          const match =
            res.channels?.find(c => (c.name || '').toLowerCase().trim() === targetLower) ||
            res.channels?.[0];
          const meta = match
            ? {
                id: match.id || undefined,
                image: match.image || match.thumbnail || match.avatar || undefined,
              }
            : null;
          if (meta) updateRecentEntityMeta({ source: 'youtube', name: entry.name, ...meta });
          return meta;
        }
        if (entry.source === 'ytmusic') {
          const res = await searchYTMusic(entry.name, 'artists');
          const match =
            res.artists?.find(a => (a.name || '').toLowerCase().trim() === targetLower && a.id?.startsWith('UC')) ||
            res.artists?.find(a => a.id?.startsWith('UC'));
          const meta = match
            ? {
                id: match.id || undefined,
                image: match.image || match.thumbnail || match.avatar || undefined,
              }
            : null;
          if (meta) updateRecentEntityMeta({ source: 'ytmusic', name: entry.name, ...meta });
          return meta;
        }
        const res = await searchArtists(entry.name);
        const match =
          res.artists?.find(a => (a.name || '').toLowerCase().trim() === targetLower && /^\d+$/.test(a.id)) ||
          res.artists?.find(a => /^\d+$/.test(a.id));
        const meta = match
          ? {
              id: match.id || undefined,
              image: match.image || match.thumbnail || match.avatar || undefined,
            }
          : null;
        if (meta) updateRecentEntityMeta({ source: 'jiosaavn', name: entry.name, ...meta });
        return meta;
      } catch {
        return null;
      }
    },
    enabled: (!entry.image || imgError || !hasRealId) && Boolean(entry.name),
    staleTime: 60 * 60 * 1000,
  });

  const resolvedId = hasRealId ? entry.id : resolvedMeta?.id || '';
  const rawImage = !imgError && entry.image ? entry.image : resolvedMeta?.image || '';
  let finalImage = rawImage;
  if (typeof finalImage === 'string' && finalImage.startsWith('//')) {
    finalImage = 'https:' + finalImage;
  }
  const displayImage = finalImage || FALLBACK_ART;

  const isYouTube = entry.source === 'youtube';
  const isYTMusic = entry.source === 'ytmusic';
  const label = isYouTube ? 'Channel' : isYTMusic ? 'YT Music' : 'JioSaavn';
  const BadgeIcon = isYouTube ? Tv2 : isYTMusic ? Music2 : Users;

  const handleOpen = async () => {
    if (isOpening) return;
    if (isYouTube) {
      navigate(`/youtube/channel/${encodeURIComponent(resolvedId || entry.id || entry.name)}`);
      return;
    }
    if (isYTMusic) {
      if (resolvedId && resolvedId.startsWith('UC')) {
        navigate(`/ytmusic/artist/${resolvedId}`);
        return;
      }
      setIsOpening(true);
      try {
        const res = await searchYTMusic(entry.name, 'artists');
        const targetLower = entry.name.toLowerCase().trim();
        const match =
          res.artists?.find(a => (a.name || '').toLowerCase().trim() === targetLower && a.id?.startsWith('UC')) ||
          res.artists?.find(a => a.id?.startsWith('UC'));
        if (match?.id) {
          updateRecentEntityMeta({ source: 'ytmusic', name: entry.name, id: match.id, image: match.image });
          navigate(`/ytmusic/artist/${match.id}`);
          return;
        }
        useToastStore.getState().showToast(`Could not open ${decodeHtml(entry.name)}`, 'error');
      } catch {
        useToastStore.getState().showToast(`Could not open ${decodeHtml(entry.name)}`, 'error');
      } finally {
        setIsOpening(false);
      }
      return;
    }
    if (resolvedId && /^\d+$/.test(resolvedId)) {
      navigate(`/artist/${resolvedId}`);
      return;
    }
    setIsOpening(true);
    try {
      const res = await searchArtists(entry.name);
      const targetLower = entry.name.toLowerCase().trim();
      const match =
        res.artists?.find(a => (a.name || '').toLowerCase().trim() === targetLower && /^\d+$/.test(a.id)) ||
        res.artists?.find(a => /^\d+$/.test(a.id));
      if (match?.id) {
        updateRecentEntityMeta({ source: 'jiosaavn', name: entry.name, id: match.id, image: match.image });
        navigate(`/artist/${match.id}`);
        return;
      }
      useToastStore.getState().showToast(`Could not open ${decodeHtml(entry.name)}`, 'error');
    } catch {
      useToastStore.getState().showToast(`Could not open ${decodeHtml(entry.name)}`, 'error');
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleOpen}
      className={clsx(
        'w-full flex flex-col items-center gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.07] cursor-pointer group sm:transition-all sm:duration-300 sm:hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60',
        isYouTube
          ? 'hover:border-red-500/30'
          : isYTMusic
          ? 'hover:border-pink-500/30'
          : 'hover:border-emerald-500/30'
      )}
    >
      <div className="relative w-20 h-20 sm:w-24 sm:h-24">
        <img
          src={displayImage}
          alt={decodeHtml(entry.name) || label}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={clsx(
            'w-full h-full object-cover rounded-full border-2 border-white/10 transition-all shadow-md bg-surface-2',
            isYouTube
              ? 'group-hover:border-red-400/50'
              : isYTMusic
              ? 'group-hover:border-pink-400/50'
              : 'group-hover:border-emerald-400/50'
          )}
        />
        <div
          className={clsx(
            'absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-all',
            isYouTube ? 'bg-red-500/20' : isYTMusic ? 'bg-pink-500/20' : 'bg-emerald-500/20'
          )}
        />
      </div>
      <div className="text-center w-full min-w-0">
        <div
          className={clsx(
            'text-sm font-semibold text-white truncate max-w-full transition-colors',
            isYouTube
              ? 'group-hover:text-red-300'
              : isYTMusic
              ? 'group-hover:text-pink-300'
              : 'group-hover:text-emerald-300'
          )}
        >
          {decodeHtml(entry.name)}
        </div>
        <div className="text-[11px] text-white/60 flex items-center justify-center gap-1 mt-0.5">
          <BadgeIcon
            size={11}
            className={
              isYouTube ? 'text-red-400/80' : isYTMusic ? 'text-pink-400/80' : 'text-emerald-400/80'
            }
          />
          <span>{label}</span>
        </div>
      </div>
    </button>
  );
}

export function HomePage() {
  const [greeting, setGreeting] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [showTasteEditor, setShowTasteEditor] = useState(false);
  const [currentUid, setCurrentUid] = useState<string>(() => auth.currentUser?.uid || 'guest');
  const [authReady, setAuthReady] = useState<boolean>(() => Boolean(auth.currentUser));
  const [starterArtists, setStarterArtists] = useState<TasteArtistSeed[]>(() => getStarterArtists());
  const [isRefreshingMix, setIsRefreshingMix] = useState(false);
  const [isRefreshingYtRecs, setIsRefreshingYtRecs] = useState(false);
  const [timeSlot, setTimeSlot] = useState(() => ({
    key: `${getLocalDateKey()}:${getTimeOfDayBucket()}:${getRotationSlot()}`,
    nowMs: Date.now(),
  }));
  const scrollRef = useScrollRestoration('/home');
  const queryClient = useQueryClient();

  const events = useTrackerStore(s => s.events);
  const trackerLoading = useTrackerStore(s => s.isLoading);
  const likedSongs = useLibraryStore(s => s.likedSongs);
  const followedArtists = useLibraryStore(s => s.followedArtists);
  const savedAlbums = useLibraryStore(s => s.savedAlbums);
  const isLibraryLoaded = useLibraryStore(s => s.isLoaded);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      setCurrentUid(user?.uid || 'guest');
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const updateClock = () => {
      const hour = new Date().getHours();
      if (hour < 12) setGreeting('Good Morning');
      else if (hour < 17) setGreeting('Good Afternoon');
      else setGreeting('Good Evening');
      const nextKey = `${getLocalDateKey()}:${getTimeOfDayBucket()}:${getRotationSlot()}`;
      setTimeSlot(prev => (prev.key === nextKey ? prev : { key: nextKey, nowMs: Date.now() }));
    };
    updateClock();
    const timer = window.setInterval(updateClock, 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { data: recentlyPlayed, isLoading: recentLoading } = useQuery({
    queryKey: ['recent', 12],
    queryFn: () => getRecentlyPlayed(12),
    staleTime: 60 * 1000,
  });

  const { data: searchHistory } = useQuery({
    queryKey: ['history'],
    queryFn: getSearchHistory,
    staleTime: 5 * 60 * 1000,
  });

  const { data: recentlyPlayedAlbums } = useQuery({
    queryKey: ['recent-albums', 5],
    queryFn: () => getRecentlyPlayedAlbums(5),
    staleTime: 60 * 1000,
  });

  const { data: recentChannelsAndArtists } = useQuery({
    queryKey: ['recent-channels-artists'],
    queryFn: () => getRecentlyPlayedChannelsAndArtists(12),
    staleTime: 30 * 1000,
  });

  const tasteProfile = useMemo(
    () =>
      computeTasteProfile({
        events,
        likedSongs,
        followedArtists,
        savedAlbums,
        recentSongs: recentlyPlayed,
        searchHistory,
        starterArtists,
        nowMs: timeSlot.nowMs,
      }),
    [events, likedSongs, followedArtists, savedAlbums, recentlyPlayed, searchHistory, starterArtists, timeSlot.nowMs]
  );

  const languageKey = tasteProfile.topLanguages.join(',');

  const initialCachedDiscover = useMemo(
    () => (authReady ? getCachedDiscoverHome(undefined, currentUid) : null),
    [authReady, currentUid]
  );
  const hasPersistedDiscover = Boolean(initialCachedDiscover?.madeForYouCharts?.length);
  const isProfileHydrated = authReady && !trackerLoading && isLibraryLoaded && !recentLoading;

  const {
    data: discoverData,
    isLoading: discoverLoading,
    isError: discoverError,
    error: discoverQueryError,
    refetch: refetchDiscover,
  } = useQuery({
    queryKey: ['discover-home', currentUid],
    queryFn: () => fetchDiscoverHome(tasteProfile, false, { userId: currentUid }),
    initialData: initialCachedDiscover ?? undefined,
    enabled: authReady && (hasPersistedDiscover || isProfileHydrated),
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (failureCount, err) => {
      if (isDiscoverRouteMissingError(err)) return false;
      return failureCount < 4;
    },
    retryDelay: attemptIndex => Math.min(1000 * 2 ** attemptIndex, 5000),
  });

  // Automatically trigger refresh strictly when Daily Mix day rolls over or 4 hours elapse for this user
  useEffect(() => {
    const checkDue = () => {
      if (!isProfileHydrated) return;
      const { needsDaily, needsNonDaily, schedule } = getDiscoverRefreshNeed(
        getLocalDateKey(),
        currentUid
      );
      if (schedule && (needsDaily || needsNonDaily)) {
        refetchDiscover();
      }
    };
    checkDue();
    const timer = window.setInterval(checkDue, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [currentUid, isProfileHydrated, refetchDiscover, timeSlot.key]);

  const ytVideoProfile = useMemo(
    () =>
      computeYouTubeVideoProfile({
        events,
        recentSongs: recentlyPlayed,
        likedSongs,
        followedArtists,
        searchHistory,
      }),
    [events, recentlyPlayed, likedSongs, followedArtists, searchHistory]
  );

  const {
    data: ytRecData,
    isLoading: ytRecLoading,
    isError: ytRecError,
    refetch: refetchYtRecs,
  } = useQuery({
    queryKey: ['youtube-recommendations'],
    queryFn: () =>
      fetchYouTubeRecommendations({
        likedChannels: ytVideoProfile.likedChannels,
        watchedVideoIds: ytVideoProfile.watchedVideoIds,
        watchedVideoKeys: ytVideoProfile.watchedVideoKeys,
        seedVideos: ytVideoProfile.seedVideos,
        searchTopics: ytVideoProfile.searchTopics,
        preferredLanguages: ytVideoProfile.preferredLanguages,
        refreshNonce: String(Date.now()),
      }),
    enabled: ytVideoProfile.isEligible && isProfileHydrated,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 2,
  });

  const handleRefreshYtRecs = async () => {
    if (isRefreshingYtRecs || !ytVideoProfile.isEligible) return;
    setIsRefreshingYtRecs(true);
    try {
      const fresh = await fetchYouTubeRecommendations({
        likedChannels: ytVideoProfile.likedChannels,
        watchedVideoIds: ytVideoProfile.watchedVideoIds,
        watchedVideoKeys: ytVideoProfile.watchedVideoKeys,
        seedVideos: ytVideoProfile.seedVideos,
        searchTopics: ytVideoProfile.searchTopics,
        preferredLanguages: ytVideoProfile.preferredLanguages,
        refreshNonce: String(Date.now()),
        lastRecommendedIds: (ytRecData?.videos || []).map(v => v.id),
      });
      queryClient.setQueryData(['youtube-recommendations'], fresh);
    } catch {
      // keep existing videos on transient failure
    } finally {
      setIsRefreshingYtRecs(false);
    }
  };

  const ytRecommendedVideos: Song[] = ytRecData?.videos || [];

  const { data: homeData, isLoading: homeLoading } = useQuery({
    queryKey: ['home', languageKey],
    queryFn: () => getHomeData(tasteProfile.topLanguages),
    staleTime: 5 * 60 * 1000,
  });

  const handleRefreshDiscover = async () => {
    if (isRefreshingMix) return;
    setIsRefreshingMix(true);
    try {
      const fresh = await fetchDiscoverHome(tasteProfile, true, {
        userId: currentUid,
        rotationNonce: String(Date.now()),
        lastArtist: discoverData?.selectedArtist,
        lastGenre: discoverData?.selectedGenre,
      });
      queryClient.setQueryData(['discover-home', currentUid], fresh);
    } catch {
      // keep existing cached charts on transient failure
    } finally {
      setIsRefreshingMix(false);
    }
  };

  const handleStarterSaved = async () => {
    const updatedStarters = getStarterArtists();
    setStarterArtists(updatedStarters);
    setShowTasteEditor(false);
    clearDiscoverSchedule(currentUid);
    const updatedProfile = computeTasteProfile({
      events,
      likedSongs,
      followedArtists,
      savedAlbums,
      recentSongs: recentlyPlayed,
      searchHistory,
      starterArtists: updatedStarters,
      nowMs: Date.now(),
    });
    try {
      const fresh = await fetchDiscoverHome(updatedProfile, true, {
        userId: currentUid,
        rotationNonce: String(Date.now()),
      });
      queryClient.setQueryData(['discover-home', currentUid], fresh);
    } catch {
      queryClient.invalidateQueries({ queryKey: ['discover-home', currentUid] });
    }
  };

  const madeForYouCharts: Playlist[] = discoverData?.madeForYouCharts || [];
  const modules = homeData?.modules || {};
  const hasColdTasteProfile =
    tasteProfile.totalPlays < 5 &&
    tasteProfile.seedTracks.length === 0 &&
    tasteProfile.topArtists.length === 0;
  const shouldShowStarterCard =
    showTasteEditor ||
    (Boolean(discoverData ? discoverData.isColdStart : hasColdTasteProfile) &&
      tasteProfile.starterArtists.length === 0);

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
            <p className="text-white/60">Discover music tailored to your listening taste</p>
          </div>

          <button
            type="button"
            aria-label="Open settings"
            onClick={() => setShowSettings(true)}
            className="btn-icon w-10 h-10 bg-white/5 border border-white/10 hover:bg-white/10 text-white/70 hover:text-white"
          >
            <Settings size={20} />
          </button>
        </div>

        {/* Inline Cold-Start / Taste Editor Card */}
        {shouldShowStarterCard && (
          <TasteStarterCard
            initialSelected={starterArtists}
            onSaved={handleStarterSaved}
            onDismiss={showTasteEditor ? () => setShowTasteEditor(false) : undefined}
          />
        )}

        {/* Made For You (Dynamic Taste Charts) */}
        {(madeForYouCharts.length > 0 || discoverLoading || discoverError) && (
          <section className="mb-10 page-section">
            <SectionHeader
              icon={Sparkles}
              title="Made For You"
              subtitle={
                tasteProfile.topArtists.length > 0
                  ? `${
                      tasteProfile.timeOfDay
                        ? `${tasteProfile.timeOfDay.charAt(0).toUpperCase()}${tasteProfile.timeOfDay.slice(1)} mix • `
                        : ''
                    }Shaped around ${tasteProfile.topArtists
                      .slice(0, 3)
                      .map(a => a.name)
                      .join(', ')}`
                  : 'Dynamic mixes generated from your listening activity'
              }
              action={
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowTasteEditor(prev => !prev)}
                    aria-label="Customize favorite artists"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-medium text-white/75 hover:text-white transition-colors active:scale-[0.96]"
                  >
                    <SlidersHorizontal size={13} aria-hidden="true" />
                    <span className="hidden sm:inline">Tune Taste</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRefreshDiscover}
                    disabled={isRefreshingMix}
                    aria-label="Refresh personalized charts"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-medium text-white/75 hover:text-white transition-colors disabled:opacity-50 active:scale-[0.96]"
                  >
                    <RefreshCw
                      size={13}
                      className={clsx(isRefreshingMix && 'animate-spin')}
                      aria-hidden="true"
                    />
                    <span>{isRefreshingMix ? 'Updating' : 'Refresh'}</span>
                  </button>
                </div>
              }
            />
            <motion.div
              variants={container}
              initial="hidden"
              animate="show"
              className="flex flex-row overflow-x-auto no-scrollbar sm:grid sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 pb-4 -mx-6 px-6 sm:mx-0 sm:px-0 sm:pb-0"
            >
              {madeForYouCharts.slice(0, 5).map((chart: Playlist, i: number) => (
                <motion.div key={chart.id || i} variants={item} className="min-w-[85vw] sm:min-w-0">
                  <PlaylistCard
                    playlist={{
                      ...chart,
                      coverArt: resolvePlaylistCover(chart),
                      name: chart.name || chart.title || '',
                    }}
                  />
                </motion.div>
              ))}
              {discoverLoading &&
                madeForYouCharts.length === 0 &&
                Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="min-w-[85vw] sm:min-w-0">
                    <SkeletonCard />
                  </div>
                ))}
            </motion.div>
            {discoverError && madeForYouCharts.length === 0 && !discoverLoading && (
              <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertCircle size={18} className="text-amber-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-white">
                      {isDiscoverRouteMissingError(discoverQueryError)
                        ? 'Recommendation service unavailable on current backend'
                        : 'Personalized mixes could not load right now'}
                    </p>
                    <p className="text-xs text-white/60 mt-0.5">
                      {isDiscoverRouteMissingError(discoverQueryError)
                        ? 'An older Lucid process is still holding the local API port. Close all running Lucid windows and relaunch.'
                        : 'The local backend may still be starting up or offline.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => refetchDiscover()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-brand-500/20 border border-brand-500/40 text-xs font-semibold text-brand-300 hover:bg-brand-500/30 transition-colors flex-shrink-0 cursor-pointer"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  Retry
                </button>
              </div>
            )}
          </section>
        )}

        {/* Recommended YouTube Videos (shown once >= 3 YT videos played or >= 1 YT channel liked) */}
        {ytVideoProfile.isEligible && (ytRecommendedVideos.length > 0 || ytRecLoading || ytRecError) && (
          <section className="mb-10 page-section">
            <SectionHeader
              icon={Tv2}
              title="Recommended Videos"
              subtitle="New & related videos from your liked channels & topics"
              action={
                <button
                  type="button"
                  onClick={handleRefreshYtRecs}
                  disabled={isRefreshingYtRecs || ytRecLoading}
                  aria-label="Refresh recommended YouTube videos"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-medium text-white/75 hover:text-white transition-colors disabled:opacity-50 active:scale-[0.96] flex-shrink-0 cursor-pointer"
                >
                  <RefreshCw
                    size={13}
                    className={clsx((isRefreshingYtRecs || ytRecLoading) && 'animate-spin')}
                    aria-hidden="true"
                  />
                  <span>{isRefreshingYtRecs ? 'Updating' : 'Refresh'}</span>
                </button>
              }
            />
            {ytRecommendedVideos.length > 0 ? (
              <div className="grid grid-rows-3 grid-flow-col auto-cols-[85vw] overflow-x-auto no-scrollbar pb-4 -mx-6 px-6 gap-2 sm:mx-0 sm:px-0 sm:pb-0 sm:grid-rows-none sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-2">
                {ytRecommendedVideos.map((video: Song) => (
                  <div key={video.id}>
                    <SongCard song={video} queue={ytRecommendedVideos} compact />
                  </div>
                ))}
              </div>
            ) : ytRecLoading ? (
              <div className="grid grid-rows-3 grid-flow-col auto-cols-[85vw] overflow-x-auto no-scrollbar pb-4 -mx-6 px-6 gap-2 sm:mx-0 sm:px-0 sm:pb-0 sm:grid-rows-none sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-14 rounded-xl skeleton" />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 flex items-center justify-between gap-3">
                <p className="text-xs text-white/60">
                  Could not load YouTube video recommendations right now.
                </p>
                <button
                  type="button"
                  onClick={() => refetchYtRecs()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-brand-500/20 border border-brand-500/40 text-xs font-semibold text-brand-300 hover:bg-brand-500/30 transition-colors cursor-pointer"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  Retry
                </button>
              </div>
            )}
          </section>
        )}

        {/* Recently Played */}
        {recentlyPlayed && recentlyPlayed.length > 0 && (
          <section className="mb-10 page-section">
            <SectionHeader icon={Clock} title="Recently Played" subtitle="Pick up where you left off" />
            <div className="grid grid-rows-3 grid-flow-col auto-cols-[85vw] overflow-x-auto no-scrollbar pb-4 -mx-6 px-6 gap-2 sm:mx-0 sm:px-0 sm:pb-0 sm:grid-rows-none sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-2">
              {recentlyPlayed.map((song: Song) => (
                <div key={song.id}>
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
              {recentlyPlayedAlbums.map((album: RecentlyPlayedAlbum) => (
                <div key={album.id} className="min-w-[40vw] sm:min-w-0">
                  <AlbumCard
                    album={{
                      ...album,
                      image: album.coverArt,
                    }}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recent Channels & Artists */}
        {recentChannelsAndArtists && recentChannelsAndArtists.length > 0 && (
          <section className="mb-10 page-section">
            <SectionHeader
              icon={Users}
              title="Recent Channels & Artists"
              subtitle="YouTube channels, JioSaavn & YT Music artists"
            />
            <div className="flex flex-row overflow-x-auto no-scrollbar sm:grid sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 pb-4 -mx-6 px-6 sm:mx-0 sm:px-0 sm:pb-0">
              {recentChannelsAndArtists.map((entry: RecentChannelOrArtist) => (
                <div key={`${entry.source}:${entry.id || entry.name}`} className="min-w-[36vw] sm:min-w-0 flex-shrink-0">
                  <RecentChannelOrArtistCard entry={entry} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* New Releases / Modules */}
        {modules.new_releases?.data && (
          <section className="mb-10 page-section">
            <SectionHeader icon={Sparkles} title="New Releases" subtitle="Fresh from the artists" />
            <motion.div
              variants={container}
              initial="hidden"
              animate="show"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4"
            >
              {modules.new_releases.data.slice(0, 6).map((album: Album, i: number) => (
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
            <motion.div
              variants={container}
              initial="hidden"
              animate="show"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4"
            >
              {modules.top_playlists.data.slice(0, 6).map((pl: Playlist, i: number) => (
                <motion.div key={pl.id || i} variants={item}>
                  <PlaylistCard
                    playlist={{
                      ...pl,
                      coverArt: resolvePlaylistCover(pl),
                      name: pl.name || pl.title || '',
                    }}
                  />
                </motion.div>
              ))}
            </motion.div>
          </section>
        )}

        {/* Loading state */}
        {homeLoading && madeForYouCharts.length === 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-10">
            {Array.from({ length: 12 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        )}

        {/* No content fallback */}
        {!homeLoading && !discoverLoading && madeForYouCharts.length === 0 && !discoverError && (
          <div className="flex flex-col items-center justify-center py-20 text-white/60 gap-4">
            <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center">
              <TrendingUp size={28} />
            </div>
            <div className="text-center">
              <p className="font-medium">Backend not connected</p>
              <p className="text-sm mt-1">Make sure the backend server is running on port 3004</p>
            </div>
          </div>
        )}
      </div>

      <SettingsModal isOpen={showSettings} onClose={() => setShowSettings(false)} />
    </motion.div>
  );
}
