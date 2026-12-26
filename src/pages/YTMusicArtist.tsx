import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getYTMusicArtist } from '@/api/ytmusic';
import { addArtistOrChannelToRecent } from '@/api/library';
import { SongCard, SkeletonCard, AlbumCard } from '@/components/Cards';
import { FALLBACK_ART } from '@/components/ArtworkImage';
import { ArrowLeft, Play, Users, Heart } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { motion } from 'framer-motion';
import { decodeHtml } from '@/utils/text';
import type { Album, Song } from '@/types/media';

export function YTMusicArtistPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const playSong = usePlayerStore(s => s.playSong);
  const { isArtistFollowed, followArtistAction, unfollowArtistAction } = useLibraryStore();
  const isSaved = id ? isArtistFollowed(id) : false;

  const [songsLimit, setSongsLimit] = useState(10);
  const [albumsLimit, setAlbumsLimit] = useState(10);
  const [activeTab, setActiveTab] = useState<'songs' | 'albums'>('songs');

  const { data: artist, isLoading, isError } = useQuery({
    queryKey: ['ytmusic-artist', id],
    queryFn: () => getYTMusicArtist(id!),
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const resolvedName = artist?.name || artist?.title || '';
    if (resolvedName && (artist?.id || id)) {
      addArtistOrChannelToRecent({
        id: String(artist?.id || id),
        name: resolvedName,
        image: artist?.image || artist?.thumbnail || artist?.avatar || '',
        type: 'artist',
        source: 'ytmusic',
      });
    }
  }, [artist?.id, artist?.name, artist?.title, artist?.image, artist?.thumbnail, artist?.avatar, id]);

  const handlePlayAll = () => {
    if (artist?.topSongs && artist.topSongs.length > 0) {
      playSong(artist.topSongs[0], artist.topSongs);
    }
  };

  const handleToggleFollow = async () => {
    if (!artist) return;
    const imgUrl = artist.image || artist.thumbnail || artist.avatar || FALLBACK_ART;
    if (isSaved) {
      await unfollowArtistAction(artist.id);
    } else {
      await followArtistAction({
        id: artist.id,
        name: artist.name || artist.title || '',
        image: imgUrl,
        image_url: imgUrl,
        source: 'ytmusic',
      });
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

  if (isError || !artist) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-[50vh] text-center">
        <button
          type="button"
          aria-label="Go back"
          onClick={() => navigate(-1)}
          className="btn-icon bg-white/5 w-10 h-10 rounded-full mb-6 self-start"
        >
          <ArrowLeft size={20} />
        </button>
        <Users size={48} className="text-white/40 mb-4" />
        <p className="text-white/60">Artist not found</p>
      </div>
    );
  }

  const sortedSongs = artist.topSongs || [];
  const visibleSongs = sortedSongs.slice(0, songsLimit);

  const sortedAlbums = artist.topAlbums || artist.albums || [];
  const visibleAlbums = sortedAlbums.slice(0, albumsLimit);

  const imgUrl = artist.image || artist.thumbnail || artist.avatar || FALLBACK_ART;
  const artistName = decodeHtml(artist.name || artist.title) || 'Artist';

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto pb-24 no-scrollbar">
      {/* Header */}
      <div className="relative h-64 md:h-80 flex items-end p-6 bg-gradient-to-t from-surface-0 to-transparent">
        <div
          className="absolute inset-0 z-[-1] opacity-20 bg-cover bg-center blur-2xl"
          style={{ backgroundImage: `url("${imgUrl}")` }}
        />

        <button
          type="button"
          aria-label="Go back"
          onClick={() => navigate(-1)}
          className="absolute top-6 left-6 btn-icon bg-black/20 hover:bg-black/40 text-white w-10 h-10 rounded-full"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="flex flex-col md:flex-row gap-6 items-center md:items-end w-full pt-16 md:pt-0 text-center md:text-left">
          <img
            src={imgUrl}
            alt={artistName}
            referrerPolicy="no-referrer"
            onError={(e) => { (e.target as HTMLImageElement).src = FALLBACK_ART; }}
            className="w-40 h-40 md:w-52 md:h-52 rounded-full shadow-2xl object-cover border-4 border-surface-0"
          />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-white/70 uppercase tracking-widest mb-2 flex items-center justify-center md:justify-start gap-1">
              <Users size={14} /> Artist
            </h4>
            <h1 className="text-3xl md:text-6xl font-display font-bold text-white mb-3 line-clamp-2">
              {artistName}
            </h1>

            <div className="flex items-center gap-4 mt-6 justify-center md:justify-start">
              <button
                type="button"
                aria-label={`Play top songs by ${artistName}`}
                onClick={handlePlayAll}
                className="btn-primary w-14 h-14 rounded-full flex items-center justify-center pl-1.5 shadow-glow"
              >
                <Play fill="currentColor" size={28} />
              </button>

              <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-full p-1.5">
                <button
                  type="button"
                  aria-label={isSaved ? 'Unfollow artist' : 'Follow artist'}
                  onClick={handleToggleFollow}
                  className={`w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors ${isSaved ? 'text-brand-400' : 'text-white/70 hover:text-white'
                    }`}
                  title={isSaved ? 'Unfollow Artist' : 'Follow Artist'}
                >
                  <Heart size={20} fill={isSaved ? 'currentColor' : 'none'} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 max-w-5xl mx-auto space-y-8">
        {/* Tabs */}
        {(sortedSongs.length > 0 || sortedAlbums.length > 0) && (
          <div className="flex justify-center">
            <div className="flex bg-white/5 rounded-full p-1 border border-white/10">
              {sortedSongs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('songs')}
                  className={`w-32 py-2 rounded-full text-sm font-semibold transition-all ${activeTab === 'songs'
                    ? 'bg-brand-500/15 text-brand-300 border border-brand-400/60'
                    : 'text-white/60 hover:text-white border border-transparent'
                    }`}
                >
                  Top Songs
                </button>
              )}
              {sortedAlbums.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('albums')}
                  className={`w-32 py-2 rounded-full text-sm font-semibold transition-all ${activeTab === 'albums'
                    ? 'bg-brand-500/15 text-brand-300 border border-brand-400/60'
                    : 'text-white/60 hover:text-white border border-transparent'
                    }`}
                >
                  Albums
                </button>
              )}
            </div>
          </div>
        )}

        {/* Tab Content: Songs */}
        {activeTab === 'songs' && sortedSongs.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <div className="space-y-1">
              {visibleSongs.map((song: Song, idx: number) => (
                <SongCard
                  key={`${song.id}-${idx}`}
                  song={song}
                  queue={sortedSongs}
                  index={idx + 1}
                  showIndex
                  compact
                />
              ))}
            </div>
            {songsLimit < sortedSongs.length && (
              <div className="mt-6 flex gap-3 justify-center">
                <button
                  onClick={() => setSongsLimit(prev => prev + 10)}
                  className="px-6 py-2 bg-white/10 hover:bg-white/20 text-white text-sm font-medium rounded-full transition-colors"
                >
                  Load 10 More
                </button>
                <button
                  onClick={() => setSongsLimit(sortedSongs.length)}
                  className="px-6 py-2 bg-brand-500 hover:bg-brand-600 text-white text-sm font-medium rounded-full transition-colors shadow-glow"
                >
                  Load All
                </button>
              </div>
            )}
          </motion.div>
        )}

        {/* Tab Content: Albums */}
        {activeTab === 'albums' && sortedAlbums.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {visibleAlbums.map((album: Album) => (
                <AlbumCard
                  key={album.id}
                  album={{ ...album, _route: `/ytmusic/album/${album.id}` }}
                />
              ))}
            </div>
            {albumsLimit < sortedAlbums.length && (
              <div className="mt-8 flex gap-3 justify-center">
                <button
                  onClick={() => setAlbumsLimit(prev => prev + 10)}
                  className="px-6 py-2 bg-white/10 hover:bg-white/20 text-white text-sm font-medium rounded-full transition-colors"
                >
                  Load 10 More
                </button>
                <button
                  onClick={() => setAlbumsLimit(sortedAlbums.length)}
                  className="px-6 py-2 bg-brand-500 hover:bg-brand-600 text-white text-sm font-medium rounded-full transition-colors shadow-glow"
                >
                  Load All
                </button>
              </div>
            )}
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
