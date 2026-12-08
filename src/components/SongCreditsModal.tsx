import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Info,
  Mic,
  Music2,
  Feather,
  Disc3,
  ShieldCheck,
  Calendar,
  Building2,
  Sparkles,
  Copy,
  Check,
  User,
  Clapperboard,
  Tv2,
  ChevronRight,
} from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { getSongCredits, type SongCredits, type CreditArtist } from '@/api/credits';
import { searchYTMusic } from '@/api/ytmusic';
import { decodeHtml } from '@/utils/text';
import type { Song } from '@/types/media';
import { ModalDialog } from './ModalDialog';
import { ArtworkImage } from './ArtworkImage';

export function SongCreditsModal() {
  const navigate = useNavigate();
  const {
    showCredits,
    songForCredits,
    currentSong,
    closeCredits,
    setShowFullPlayer,
    closeInlineCredits,
  } = usePlayerStore();
  const activeSong = songForCredits || currentSong;
  const activeSongRef = useRef<Song | null>(activeSong);
  activeSongRef.current = activeSong;
  const [displaySong, setDisplaySong] = useState<Song | null>(activeSong);

  useEffect(() => {
    if (activeSong) {
      setDisplaySong(activeSong);
    }
  }, [activeSong]);

  const [loading, setLoading] = useState(false);
  const [credits, setCredits] = useState<SongCredits | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const song = activeSongRef.current;
    if (!showCredits || !song) {
      setCredits(null);
      return;
    }

    let isMounted = true;
    setLoading(true);

    getSongCredits(song)
      .then(data => {
        if (isMounted) {
          setCredits(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [showCredits, activeSong?.id, activeSong?.title, activeSong?.artist]);

  const isYTMusic = Boolean(
    credits?.isYTMusic || activeSong?.source === 'ytmusic' || credits?.source === 'YouTube Music'
  );
  const isYouTube = Boolean(
    !isYTMusic &&
      (credits?.isYouTube ||
        activeSong?.source === 'youtube' ||
        credits?.source?.toLowerCase() === 'youtube')
  );

  const handleArtistClick = async (artist: CreditArtist | { id?: string; name: string }) => {
    if (!artist || !artist.name) return;

    closeCredits();
    closeInlineCredits();
    setShowFullPlayer(false);

    if (isYTMusic) {
      if (artist.id) {
        navigate(`/ytmusic/artist/${artist.id}`);
        return;
      }
      try {
        const res = await searchYTMusic(artist.name.trim(), 'artists');
        const exact = res.artists?.find(
          a => (a.name || '').toLowerCase() === artist.name.trim().toLowerCase()
        );
        const match = exact || res.artists?.[0];
        if (match?.id) {
          navigate(`/ytmusic/artist/${match.id}`);
          return;
        }
      } catch {
        // Fallback to standard artist search route
      }
      navigate(`/artist/${encodeURIComponent(artist.name.trim())}`);
      return;
    }

    if (isYouTube && (artist.id?.startsWith('UC') || credits?.channel?.id?.startsWith('UC'))) {
      const channelId = artist.id?.startsWith('UC')
        ? artist.id
        : credits?.channel?.id || displaySong?.channelId;
      if (channelId) {
        navigate(`/youtube/channel/${channelId}`);
        return;
      }
    }

    if (artist.id) {
      if (artist.id.startsWith('UC')) {
        navigate(`/youtube/channel/${artist.id}`);
      } else {
        navigate(`/artist/${artist.id}`);
      }
    } else {
      navigate(`/artist/${encodeURIComponent(artist.name.trim())}`);
    }
  };

  const handleAlbumClick = () => {
    if (!credits?.albumId) return;
    closeCredits();
    closeInlineCredits();
    setShowFullPlayer(false);
    if (isYTMusic) {
      navigate(`/ytmusic/album/${credits.albumId}`);
    } else {
      navigate(`/album/${credits.albumId}`);
    }
  };

  const handleCopy = () => {
    if (!credits) return;
    if (isYouTube) {
      const channelName = credits.channel?.name || activeSong?.artist || 'YouTube Channel';
      const lines = [
        `Video: ${credits.title}`,
        `Channel: ${channelName}`,
        'Source: YouTube',
      ].join('\n');
      navigator.clipboard.writeText(lines).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
      return;
    }
    const lines = [
      `Song: ${credits.title}`,
      credits.album ? `Album: ${credits.album}` : null,
      credits.performers?.length > 0
        ? `Performers: ${credits.performers.map(p => `${p.name} (${p.role})`).join(', ')}`
        : null,
      credits.composers?.length > 0
        ? `Music / Composers: ${credits.composers.map(c => c.name).join(', ')}`
        : null,
      credits.lyricists?.length > 0
        ? `Lyrics: ${credits.lyricists.map(l => l.name).join(', ')}`
        : null,
      credits.producers?.length > 0
        ? `Producers: ${credits.producers.map(p => p.name).join(', ')}`
        : null,
      credits.starring?.length > 0
        ? `Starring: ${credits.starring.map(s => s.name).join(', ')}`
        : null,
      credits.label ? `Record Label: ${credits.label}` : null,
      credits.copyright ? `Copyright: ${credits.copyright}` : null,
      credits.releaseDate || credits.year
        ? `Released: ${credits.releaseDate || credits.year}`
        : null,
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard.writeText(lines).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <ModalDialog
      open={Boolean(showCredits && displaySong)}
      onOpenChange={(open) => {
        if (!open) closeCredits();
      }}
      title={isYouTube ? 'Video Credits' : 'Song Credits'}
      description={displaySong ? `Credits for ${decodeHtml(displaySong.title)}` : 'Track credits'}
      variant="responsive-sheet"
      zIndexClassName="z-[250]"
      contentClassName="w-full lg:max-w-xl max-h-[85dvh] sm:max-h-[88dvh] bg-[#12131e]/95 backdrop-blur-2xl border border-white/10 rounded-t-3xl lg:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
    >
      {displaySong && (
        <>
          {/* Mobile Drag Indicator */}
          <button
            type="button"
            aria-label="Close credits"
            className="pt-3 pb-1 lg:hidden flex justify-center w-full cursor-pointer"
            onClick={closeCredits}
          >
            <span className="w-12 h-1.5 bg-white/20 hover:bg-white/40 transition-colors rounded-full" />
          </button>

          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl overflow-hidden flex-shrink-0 bg-white/5 border border-white/10 shadow-md">
                <ArtworkImage
                  src={displaySong.albumArt}
                  fallbackId={displaySong.id}
                  alt={decodeHtml(displaySong.title)}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-semibold uppercase tracking-wider ${
                      isYouTube ? 'text-red-400' : 'text-brand-400'
                    }`}
                  >
                    {isYouTube ? 'Video Credits' : 'Song Credits'}
                  </span>
                </div>
                <h2 className="text-white font-bold text-lg leading-tight truncate">
                  {decodeHtml(displaySong.title)}
                </h2>
                <p className="text-white/55 text-xs truncate">{decodeHtml(displaySong.artist)}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!credits}
                className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 active:scale-[0.96] text-white/60 hover:text-white flex items-center justify-center transition-all duration-150 ease-out border border-white/5 disabled:opacity-40"
                title="Copy credits"
                aria-label="Copy credits"
              >
                {copied ? <Check size={16} className="text-green-400" aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={closeCredits}
                className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 active:scale-[0.96] text-white/60 hover:text-white flex items-center justify-center transition-all duration-150 ease-out border border-white/5"
                title="Close"
                aria-label="Close credits"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 no-scrollbar overscroll-contain">
            {loading ? (
              <div className="space-y-6 animate-pulse py-4">
                <div className="space-y-3">
                  <div className="h-4 w-32 bg-white/10 rounded-md" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="h-16 bg-white/5 rounded-2xl border border-white/5" />
                    <div className="h-16 bg-white/5 rounded-2xl border border-white/5" />
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="h-4 w-40 bg-white/10 rounded-md" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="h-16 bg-white/5 rounded-2xl border border-white/5" />
                    <div className="h-16 bg-white/5 rounded-2xl border border-white/5" />
                  </div>
                </div>
                <div className="h-24 bg-white/5 rounded-2xl border border-white/5" />
              </div>
            ) : credits ? (
              isYouTube ? (
                <div className="space-y-6 pt-1">
                  {/* YouTube Channel Section */}
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <Tv2 size={16} className="text-red-400" aria-hidden="true" />
                      <h3 className="text-white/90 text-sm font-semibold tracking-wide uppercase">
                        Channel
                      </h3>
                    </div>

                    {(() => {
                      const channelName = decodeHtml(
                        credits.channel?.name || displaySong.artist || 'YouTube Channel'
                      );
                      const channelLogo =
                        credits.channel?.image ||
                        displaySong.channelAvatar ||
                        credits.performers?.[0]?.image ||
                        '';
                      const channelId = credits.channel?.id || displaySong.channelId || '';

                      const content = (
                        <>
                          <div className="w-16 h-16 rounded-full overflow-hidden bg-surface-200 border-2 border-white/10 flex-shrink-0 flex items-center justify-center shadow-lg">
                            {channelLogo ? (
                              <ArtworkImage
                                src={channelLogo}
                                alt={channelName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full bg-red-600/20 text-red-400 flex items-center justify-center font-bold text-xl">
                                {channelName.charAt(0).toUpperCase()}
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 text-left">
                            <div className="text-white font-bold text-lg truncate">{channelName}</div>
                            <div className="text-red-400 text-sm font-medium flex items-center gap-2 mt-1">
                              <span>YouTube Channel</span>
                              {channelId && (
                                <span className="text-white/55 text-xs font-normal">
                                  • View Channel →
                                </span>
                              )}
                            </div>
                          </div>
                        </>
                      );

                      return channelId ? (
                        <button
                          type="button"
                          onClick={() => {
                            closeCredits();
                            navigate(`/youtube/channel/${channelId}`);
                          }}
                          className="w-full flex items-center gap-4 p-4 rounded-2xl bg-white/[0.04] border border-white/[0.08] cursor-pointer hover:bg-white/[0.08] active:scale-[0.99] transition-all"
                        >
                          {content}
                        </button>
                      ) : (
                        <div className="flex items-center gap-4 p-4 rounded-2xl bg-white/[0.04] border border-white/[0.08]">
                          {content}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Source Provider Section */}
                  <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-white/65 text-sm font-medium">Source Provider</span>
                      <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 font-semibold text-sm">
                        <Tv2 size={16} aria-hidden="true" />
                        <span>YouTube</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Performers / Artists */}
                  {credits.performers.length > 0 && (
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <Mic size={16} className="text-brand-400" aria-hidden="true" />
                        <h3 className="text-white/90 text-sm font-semibold tracking-wide uppercase">
                          Performed By
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {credits.performers.map((artist, idx) => (
                          <button
                            key={`performer-${idx}-${artist.name}`}
                            type="button"
                            onClick={() => handleArtistClick(artist)}
                            className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.09] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                          >
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-tr from-brand-600 to-indigo-500 flex items-center justify-center flex-shrink-0 text-white font-bold text-sm shadow-sm group-hover:ring-2 group-hover:ring-brand-400/50 transition-all">
                              {artist.image ? (
                                <img
                                  src={artist.image}
                                  alt={artist.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                artist.name.charAt(0).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-white font-medium text-sm truncate group-hover:text-brand-300 transition-colors">
                                {artist.name}
                              </div>
                              <div className="text-brand-400/90 text-xs font-medium truncate">
                                {artist.role || 'Artist'}
                              </div>
                            </div>
                            <ChevronRight
                              size={15}
                              className="text-white/30 group-hover:text-white/70 group-hover:translate-x-0.5 transition-all flex-shrink-0 mr-1"
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Composers & Lyricists */}
                  {(credits.composers.length > 0 || credits.lyricists.length > 0) && (
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <Music2 size={16} className="text-purple-400" aria-hidden="true" />
                        <h3 className="text-white/90 text-sm font-semibold tracking-wide uppercase">
                          Written & Composed By
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {credits.composers.map((composer, idx) => (
                          <button
                            key={`composer-${idx}-${composer.name}`}
                            type="button"
                            onClick={() => handleArtistClick(composer)}
                            className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.09] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                          >
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center justify-center flex-shrink-0 text-sm font-bold group-hover:ring-2 group-hover:ring-purple-400/50 transition-all">
                              {composer.image ? (
                                <img
                                  src={composer.image}
                                  alt={composer.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Music2 size={18} aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-white font-medium text-sm truncate group-hover:text-purple-300 transition-colors">
                                {composer.name}
                              </div>
                              <div className="text-purple-400/90 text-xs font-medium truncate">
                                {composer.role || 'Composer / Music'}
                              </div>
                            </div>
                            <ChevronRight
                              size={15}
                              className="text-white/30 group-hover:text-white/70 group-hover:translate-x-0.5 transition-all flex-shrink-0 mr-1"
                              aria-hidden="true"
                            />
                          </button>
                        ))}

                        {credits.lyricists.map((lyricist, idx) => (
                          <button
                            key={`lyricist-${idx}-${lyricist.name}`}
                            type="button"
                            onClick={() => handleArtistClick(lyricist)}
                            className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.09] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                          >
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-pink-500/20 text-pink-300 border border-pink-500/30 flex items-center justify-center flex-shrink-0 text-sm font-bold group-hover:ring-2 group-hover:ring-pink-400/50 transition-all">
                              {lyricist.image ? (
                                <img
                                  src={lyricist.image}
                                  alt={lyricist.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Feather size={18} aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-white font-medium text-sm truncate group-hover:text-pink-300 transition-colors">
                                {lyricist.name}
                              </div>
                              <div className="text-pink-400/90 text-xs font-medium truncate">
                                {lyricist.role || 'Lyrics / Songwriter'}
                              </div>
                            </div>
                            <ChevronRight
                              size={15}
                              className="text-white/30 group-hover:text-white/70 group-hover:translate-x-0.5 transition-all flex-shrink-0 mr-1"
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Producers */}
                  {credits.producers.length > 0 && (
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <Disc3 size={16} className="text-blue-400" aria-hidden="true" />
                        <h3 className="text-white/90 text-sm font-semibold tracking-wide uppercase">
                          Production
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {credits.producers.map((producer, idx) => (
                          <button
                            key={`producer-${idx}-${producer.name}`}
                            type="button"
                            onClick={() => handleArtistClick(producer)}
                            className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.09] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                          >
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center justify-center flex-shrink-0 text-sm font-bold group-hover:ring-2 group-hover:ring-blue-400/50 transition-all">
                              {producer.image ? (
                                <img
                                  src={producer.image}
                                  alt={producer.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Disc3 size={18} aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-white font-medium text-sm truncate group-hover:text-blue-300 transition-colors">
                                {producer.name}
                              </div>
                              <div className="text-blue-400/90 text-xs font-medium truncate">
                                {producer.role || 'Producer'}
                              </div>
                            </div>
                            <ChevronRight
                              size={15}
                              className="text-white/30 group-hover:text-white/70 group-hover:translate-x-0.5 transition-all flex-shrink-0 mr-1"
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Starring / Cast */}
                  {credits.starring.length > 0 && (
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <Clapperboard size={16} className="text-amber-400" aria-hidden="true" />
                        <h3 className="text-white/90 text-sm font-semibold tracking-wide uppercase">
                          Starring
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {credits.starring.map((star, idx) => (
                          <button
                            key={`star-${idx}-${star.name}`}
                            type="button"
                            onClick={() => handleArtistClick(star)}
                            className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.09] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                          >
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center flex-shrink-0 text-sm font-bold group-hover:ring-2 group-hover:ring-amber-400/50 transition-all">
                              {star.image ? (
                                <img
                                  src={star.image}
                                  alt={star.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <User size={18} aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-white font-medium text-sm truncate group-hover:text-amber-300 transition-colors">
                                {star.name}
                              </div>
                              <div className="text-amber-400/90 text-xs font-medium truncate">
                                Starring Cast
                              </div>
                            </div>
                            <ChevronRight
                              size={15}
                              className="text-white/30 group-hover:text-white/70 group-hover:translate-x-0.5 transition-all flex-shrink-0 mr-1"
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Metadata & Copyright Info */}
                  <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-4 space-y-3">
                    <div className="flex items-center gap-2 text-white/85 text-xs font-semibold uppercase tracking-wider mb-2">
                      <ShieldCheck size={15} className="text-emerald-400" aria-hidden="true" />
                      <span>Source & Release Details</span>
                    </div>

                    {credits.album && (
                      credits.albumId ? (
                        <button
                          type="button"
                          onClick={handleAlbumClick}
                          className="w-full flex items-start gap-3 cursor-pointer group text-left rounded-lg"
                        >
                          <Disc3
                            size={16}
                            className="text-white/50 mt-0.5 flex-shrink-0"
                            aria-hidden="true"
                          />
                          <div className="text-xs flex-1 min-w-0">
                            <span className="text-white/50 block">Album</span>
                            <span className="text-white/90 font-medium truncate block group-hover:text-brand-400 transition-colors">
                              {credits.album}
                            </span>
                          </div>
                          <ChevronRight
                            size={14}
                            className="text-white/35 group-hover:text-white/75 mt-1 flex-shrink-0"
                            aria-hidden="true"
                          />
                        </button>
                      ) : (
                        <div className="flex items-start gap-3">
                          <Disc3
                            size={16}
                            className="text-white/50 mt-0.5 flex-shrink-0"
                            aria-hidden="true"
                          />
                          <div className="text-xs flex-1 min-w-0">
                            <span className="text-white/50 block">Album</span>
                            <span className="text-white/90 font-medium truncate block">
                              {credits.album}
                            </span>
                          </div>
                        </div>
                      )
                    )}

                    {credits.label && (
                      <div className="flex items-start gap-3">
                        <Building2
                          size={16}
                          className="text-white/50 mt-0.5 flex-shrink-0"
                          aria-hidden="true"
                        />
                        <div className="text-xs">
                          <span className="text-white/50 block">Record Label</span>
                          <span className="text-white/90 font-medium">{credits.label}</span>
                        </div>
                      </div>
                    )}

                    {(credits.releaseDate || credits.year) && (
                      <div className="flex items-start gap-3">
                        <Calendar
                          size={16}
                          className="text-white/50 mt-0.5 flex-shrink-0"
                          aria-hidden="true"
                        />
                        <div className="text-xs">
                          <span className="text-white/50 block">Released</span>
                          <span className="text-white/90 font-medium">
                            {credits.releaseDate || credits.year}
                          </span>
                        </div>
                      </div>
                    )}

                    {credits.copyright && (
                      <div className="pt-2 border-t border-white/10 text-[11px] text-white/50 leading-relaxed">
                        {credits.copyright}
                      </div>
                    )}

                    <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-white/50">
                      <span>Source Provider</span>
                      <span className="text-brand-400 font-medium">{credits.source || 'Lucid'}</span>
                    </div>
                  </div>

                  {/* Trivia Card */}
                  {credits.trivia && (
                    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-900/30 via-indigo-950/20 to-purple-950/30 border border-brand-500/20 p-4 shadow-lg">
                      <div className="flex items-center gap-2 text-brand-300 font-semibold text-xs mb-2">
                        <Sparkles size={16} className="text-brand-400" aria-hidden="true" />
                        <span>Behind the Track</span>
                      </div>
                      <p className="text-xs text-white/85 leading-relaxed italic">"{credits.trivia}"</p>
                    </div>
                  )}
                </>
              )
            ) : (
              <div className="text-center py-10 space-y-3">
                <Info size={32} className="mx-auto text-white/30" aria-hidden="true" />
                <p className="text-sm text-white/55">No detailed credits available for this track.</p>
              </div>
            )}
          </div>
        </>
      )}
    </ModalDialog>
  );
}
