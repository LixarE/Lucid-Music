import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowLeft, Play, Shuffle, Heart, Download, Check, Sparkles } from 'lucide-react';
import { fetchDiscoverChart } from '@/api/discover';
import { SongCard, SkeletonCard } from '@/components/Cards';
import { ArtworkImage, FALLBACK_ART } from '@/components/ArtworkImage';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useDownloadStore } from '@/store/downloadStore';
import { useToastStore } from '@/store/toastStore';
import { useScrollRestoration } from '@/hooks/useScrollRestoration';
import { decodeHtml } from '@/utils/text';
import type { Song } from '@/types/media';

export function DiscoverChartPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const scrollRef = useScrollRestoration(id ? `/discover/${id}` : '/discover');
  const playSong = usePlayerStore(s => s.playSong);
  const { saveRemotePlaylistAction, playlists } = useLibraryStore();
  const { isDownloading, addToQueue, downloadedIds, currentSong: downloadingSong, queue: downloadQueue } =
    useDownloadStore();
  const [saving, setSaving] = useState(false);

  const { data: playlist, isLoading, isError } = useQuery({
    queryKey: ['discover-chart', id],
    queryFn: () => fetchDiscoverChart(id!),
    enabled: Boolean(id),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const isSaved = playlist
    ? playlists.some(p => p.id === `discover_${playlist.id}` || p.name === (playlist.title || playlist.name))
    : false;

  const songs: Song[] = (playlist?.songs || []).map(song => ({
    ...song,
    albumArt: song.albumArt || playlist?.coverArt || playlist?.image || FALLBACK_ART,
  }));

  const handlePlayAll = () => {
    if (songs.length > 0) {
      playSong(songs[0], songs);
    }
  };

  const handleShufflePlay = () => {
    if (songs.length === 0) return;
    const shuffled = [...songs].sort(() => Math.random() - 0.5);
    playSong(shuffled[0], shuffled);
  };

  const handleSavePlaylist = async () => {
    if (!playlist || saving || isSaved) return;
    setSaving(true);
    try {
      const cover = playlist.coverArt || playlist.image || songs[0]?.albumArt || FALLBACK_ART;
      await saveRemotePlaylistAction(
        {
          id: `discover_${playlist.id}`,
          name: playlist.title || playlist.name || 'Made For You Mix',
          cover_url: cover,
          description: playlist.description || playlist.subtitle || 'Generated for your taste',
        },
        songs
      );
      useToastStore.getState().showToast('Saved mix to Library', 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadAll = () => {
    const toDownload = songs.filter(s => !downloadedIds.has(s.id));
    if (toDownload.length === 0) return;
    addToQueue(toDownload);
    useToastStore
      .getState()
      .showToast(`Downloading ${toDownload.length} song${toDownload.length > 1 ? 's' : ''}...`, 'info');
  };

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="h-48 skeleton rounded-xl mb-6" />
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
      <div className="p-6 flex flex-col items-center justify-center min-h-[60vh] text-center max-w-md mx-auto">
        <button
          type="button"
          aria-label="Go back"
          onClick={() => navigate(-1)}
          className="btn-icon bg-white/5 w-10 h-10 rounded-full mb-6 self-start"
        >
          <ArrowLeft size={20} />
        </button>
        <Sparkles size={36} className="text-brand-400 mb-3 opacity-80" />
        <p className="text-white font-semibold mb-1">Mix unavailable or expired</p>
        <p className="text-sm text-white/60 mb-5">
          Return to Home and refresh your Made For You charts to generate a fresh tracklist.
        </p>
        <button type="button" onClick={() => navigate('/')} className="btn-primary">
          Back to Home
        </button>
      </div>
    );
  }

  const coverImg = playlist.coverArt || playlist.image || songs[0]?.albumArt || FALLBACK_ART;
  const collageImages = (playlist.images || []).filter(Boolean).slice(0, 4);
  const title = decodeHtml(playlist.title || playlist.name) || 'Made For You';
  const subtitle = decodeHtml(playlist.subtitle || playlist.description || 'Personalized discovery mix');
  const allDownloaded = songs.length > 0 && songs.every(s => downloadedIds.has(s.id));
  const isPlaylistDownloading =
    isDownloading &&
    songs.some(s => downloadingSong?.id === s.id || downloadQueue.some(q => q.id === s.id));

  return (
    <motion.div
      ref={scrollRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="h-full overflow-y-auto pb-24 no-scrollbar"
    >
      {/* Header */}
      <div className="relative min-h-[22rem] md:min-h-[19rem] flex flex-col justify-end p-6 bg-gradient-to-t from-surface-0 to-transparent pt-20">
        <div
          className="absolute inset-0 z-[-1] opacity-20 bg-cover bg-center blur-2xl"
          style={{ backgroundImage: `url("${coverImg}")` }}
        />

        <button
          type="button"
          aria-label="Go back"
          onClick={() => navigate(-1)}
          className="absolute top-6 left-6 btn-icon bg-black/25 hover:bg-black/45 text-white w-10 h-10 rounded-full z-10"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="flex flex-col md:flex-row gap-6 items-center md:items-end w-full text-center md:text-left z-10 relative">
          {collageImages.length >= 4 ? (
            <div className="w-40 h-40 md:w-52 md:h-52 rounded-xl shadow-2xl overflow-hidden grid grid-cols-2 grid-rows-2 flex-shrink-0 bg-surface-100">
              {collageImages.map((src, idx) => (
                <ArtworkImage
                  key={`${src}-${idx}`}
                  src={src}
                  alt={`${title} artwork ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              ))}
            </div>
          ) : (
            <ArtworkImage
              src={coverImg}
              alt={title}
              className="w-40 h-40 md:w-52 md:h-52 rounded-xl shadow-2xl object-cover flex-shrink-0"
            />
          )}

          <div className="flex-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-500/20 text-brand-300 text-[11px] font-bold uppercase tracking-wider mb-2">
              <Sparkles size={12} aria-hidden="true" />
              <span>Made For You</span>
            </div>
            <h1 className="text-3xl md:text-5xl font-display font-bold text-white mb-2 line-clamp-2">
              {title}
            </h1>
            <p className="text-sm text-white/65 mb-2 line-clamp-2">{subtitle}</p>
            <div className="flex items-center gap-3 text-white/60 text-sm justify-center md:justify-start">
              <span className="tabular-nums">
                {songs.length} {songs.length === 1 ? 'song' : 'songs'}
              </span>
            </div>

            <div className="flex items-center gap-3 mt-6 justify-center md:justify-start flex-wrap">
              <button
                type="button"
                aria-label={`Play ${title}`}
                onClick={handlePlayAll}
                disabled={songs.length === 0}
                className="btn-primary w-14 h-14 rounded-full flex items-center justify-center pl-1 shadow-glow disabled:opacity-40"
              >
                <Play fill="currentColor" size={26} />
              </button>

              <button
                type="button"
                onClick={handleShufflePlay}
                disabled={songs.length === 0}
                aria-label={`Shuffle ${title}`}
                className="btn-ghost bg-white/5 border border-white/10 hover:bg-white/10 text-white disabled:opacity-40"
              >
                <Shuffle size={16} />
                <span>Shuffle</span>
              </button>

              <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-full p-1.5">
                <button
                  type="button"
                  onClick={handleSavePlaylist}
                  disabled={saving || isSaved}
                  aria-label={isSaved ? 'Saved to library' : 'Save mix to library'}
                  className="btn-icon w-10 h-10 rounded-full hover:bg-white/10 transition-colors"
                  title={isSaved ? 'Saved to Library' : 'Save as Playlist'}
                >
                  <Heart size={20} fill={isSaved ? '#3d5eff' : 'none'} className={isSaved ? 'text-brand-400' : 'text-white'} />
                </button>

                <button
                  type="button"
                  onClick={handleDownloadAll}
                  disabled={allDownloaded || isPlaylistDownloading || songs.length === 0}
                  aria-label={allDownloaded ? 'All songs downloaded' : 'Download all songs'}
                  className="btn-icon w-10 h-10 rounded-full hover:bg-white/10 transition-colors"
                  title={allDownloaded ? 'Downloaded' : 'Download All'}
                >
                  {allDownloaded ? (
                    <Check size={20} className="text-brand-400" />
                  ) : (
                    <Download
                      size={20}
                      className={isPlaylistDownloading ? 'animate-bounce text-brand-400' : 'text-white'}
                    />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Song List */}
      <div className="p-6 max-w-5xl mx-auto space-y-1">
        {songs.map((song, i) => (
          <SongCard key={`${song.id}-${i}`} song={song} queue={songs} index={i + 1} showIndex compact />
        ))}
      </div>
    </motion.div>
  );
}
