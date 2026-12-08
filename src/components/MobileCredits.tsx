import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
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
  X,
  User,
  Clapperboard,
  Info,
  Tv2,
  ChevronRight,
} from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { getSongCredits, type SongCredits, type CreditArtist } from '@/api/credits';
import { searchYTMusic } from '@/api/ytmusic';
import type { Song } from '@/types/media';
import { decodeHtml } from '@/utils/text';
import { ArtworkImage } from './ArtworkImage';

export function MobileCredits({ currentSong }: { currentSong: Song }) {
  const navigate = useNavigate();
  const { closeInlineCredits, setShowFullPlayer } = usePlayerStore();
  const [loading, setLoading] = useState(false);
  const [credits, setCredits] = useState<SongCredits | null>(null);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const currentSongRef = useRef<Song>(currentSong);
  currentSongRef.current = currentSong;

  useEffect(() => {
    const song = currentSongRef.current;
    if (!song) return;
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
  }, [currentSong?.id, currentSong?.title, currentSong?.artist]);

  const isYTMusic = Boolean(
    credits?.isYTMusic || currentSong?.source === 'ytmusic' || credits?.source === 'YouTube Music'
  );
  const isYouTube = Boolean(
    !isYTMusic &&
      (credits?.isYouTube ||
        currentSong?.source === 'youtube' ||
        credits?.source?.toLowerCase() === 'youtube')
  );

  const handleArtistClick = async (artist: CreditArtist | { id?: string; name: string }) => {
    if (!artist || !artist.name) return;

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
        : credits?.channel?.id || currentSong?.channelId;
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
      const channelName = credits.channel?.name || currentSong?.artist || 'YouTube Channel';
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
    <div ref={rootRef} className="px-6 pb-16 pt-2 space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
              isYouTube ? 'bg-red-500/20 text-red-400' : 'bg-brand-500/20 text-brand-400'
            }`}
          >
            {isYouTube ? <Tv2 size={16} aria-hidden="true" /> : <Info size={16} aria-hidden="true" />}
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-white text-base leading-tight">
              {isYouTube ? 'Video Credits' : 'Song Credits'}
            </h3>
            <p className="text-white/55 text-[11px] truncate max-w-[200px]">
              {decodeHtml(currentSong.title)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!credits}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 active:scale-[0.96] text-white/60 hover:text-white flex items-center justify-center transition-all duration-150 ease-out border border-white/5 disabled:opacity-40"
            title="Copy credits"
            aria-label="Copy credits"
          >
            {copied ? <Check size={14} className="text-green-400" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={() => closeInlineCredits()}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 active:scale-[0.96] text-white/60 hover:text-white flex items-center justify-center transition-all duration-150 ease-out border border-white/5"
            title="Close credits"
            aria-label="Close credits"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4 animate-pulse py-2">
          <div className="h-4 w-28 bg-white/10 rounded" />
          <div className="grid grid-cols-1 gap-2">
            <div className="h-14 bg-white/5 rounded-xl border border-white/5" />
            <div className="h-14 bg-white/5 rounded-xl border border-white/5" />
          </div>
          <div className="h-20 bg-white/5 rounded-xl border border-white/5" />
        </div>
      ) : credits ? (
        isYouTube ? (
          <div className="space-y-4 pt-1">
            {/* YouTube Channel Section */}
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <Tv2 size={14} className="text-red-400" aria-hidden="true" />
                <h4 className="text-white/75 text-xs font-semibold uppercase tracking-wider">
                  Channel
                </h4>
              </div>

              {(() => {
                const channelName = decodeHtml(
                  credits.channel?.name || currentSong.artist || 'YouTube Channel'
                );
                const channelLogo =
                  credits.channel?.image ||
                  currentSong.channelAvatar ||
                  credits.performers?.[0]?.image ||
                  '';
                const channelId = credits.channel?.id || currentSong.channelId || '';

                const content = (
                  <>
                    <div className="w-14 h-14 rounded-full overflow-hidden bg-surface-200 border-2 border-white/10 flex-shrink-0 flex items-center justify-center shadow-md">
                      {channelLogo ? (
                        <ArtworkImage
                          src={channelLogo}
                          alt={channelName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-red-600/20 text-red-400 flex items-center justify-center font-bold text-lg">
                          {channelName.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 text-left">
                      <div className="text-white font-bold text-base truncate">{channelName}</div>
                      <div className="text-red-400 text-xs font-medium flex items-center gap-1.5 mt-0.5">
                        <span>YouTube Channel</span>
                        {channelId && (
                          <span className="text-white/55 text-[11px] font-normal">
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
                      closeInlineCredits();
                      setShowFullPlayer(false);
                      navigate(`/youtube/channel/${channelId}`);
                    }}
                    className="w-full flex items-center gap-3.5 p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] cursor-pointer hover:bg-white/[0.08] active:scale-[0.99] transition-all"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08]">
                    {content}
                  </div>
                );
              })()}
            </div>

            {/* Source Provider Section */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-white/60 text-xs font-medium">Source Provider</span>
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 font-semibold text-xs">
                  <Tv2 size={13} aria-hidden="true" />
                  <span>YouTube</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Performers */}
            {credits.performers && credits.performers.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-2.5">
                  <Mic size={14} className="text-brand-400" aria-hidden="true" />
                  <h4 className="text-white/75 text-xs font-semibold uppercase tracking-wider">
                    Performed By
                  </h4>
                </div>
                <div className="space-y-2">
                  {credits.performers.map((artist, idx) => (
                    <button
                      key={`p-${idx}-${artist.name}`}
                      type="button"
                      onClick={() => handleArtistClick(artist)}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-tr from-brand-600 to-indigo-500 flex items-center justify-center flex-shrink-0 text-white font-bold text-xs shadow-sm group-hover:ring-2 group-hover:ring-brand-400/50 transition-all">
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
            {((credits.composers && credits.composers.length > 0) ||
              (credits.lyricists && credits.lyricists.length > 0)) && (
              <div>
                <div className="flex items-center gap-2 mb-2.5">
                  <Music2 size={14} className="text-purple-400" aria-hidden="true" />
                  <h4 className="text-white/75 text-xs font-semibold uppercase tracking-wider">
                    Written & Composed By
                  </h4>
                </div>
                <div className="space-y-2">
                  {(credits.composers || []).map((composer, idx) => (
                    <button
                      key={`c-${idx}-${composer.name}`}
                      type="button"
                      onClick={() => handleArtistClick(composer)}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center justify-center flex-shrink-0 text-xs font-bold group-hover:ring-2 group-hover:ring-purple-400/50 transition-all">
                        {composer.image ? (
                          <img
                            src={composer.image}
                            alt={composer.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Music2 size={16} aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-white font-medium text-sm truncate group-hover:text-purple-300 transition-colors">
                          {composer.name}
                        </div>
                        <div className="text-purple-400/90 text-xs font-medium truncate">
                          {composer.role || 'Music / Composer'}
                        </div>
                      </div>
                      <ChevronRight
                        size={15}
                        className="text-white/30 group-hover:text-white/70 group-hover:translate-x-0.5 transition-all flex-shrink-0 mr-1"
                        aria-hidden="true"
                      />
                    </button>
                  ))}

                  {(credits.lyricists || []).map((lyricist, idx) => (
                    <button
                      key={`l-${idx}-${lyricist.name}`}
                      type="button"
                      onClick={() => handleArtistClick(lyricist)}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-pink-500/20 text-pink-300 border border-pink-500/30 flex items-center justify-center flex-shrink-0 text-xs font-bold group-hover:ring-2 group-hover:ring-pink-400/50 transition-all">
                        {lyricist.image ? (
                          <img
                            src={lyricist.image}
                            alt={lyricist.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Feather size={16} aria-hidden="true" />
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
            {credits.producers && credits.producers.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-2.5">
                  <Disc3 size={14} className="text-blue-400" aria-hidden="true" />
                  <h4 className="text-white/75 text-xs font-semibold uppercase tracking-wider">
                    Production
                  </h4>
                </div>
                <div className="space-y-2">
                  {credits.producers.map((producer, idx) => (
                    <button
                      key={`pr-${idx}-${producer.name}`}
                      type="button"
                      onClick={() => handleArtistClick(producer)}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center justify-center flex-shrink-0 text-xs font-bold group-hover:ring-2 group-hover:ring-blue-400/50 transition-all">
                        {producer.image ? (
                          <img
                            src={producer.image}
                            alt={producer.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 size={16} aria-hidden="true" />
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

            {/* Starring Cast */}
            {credits.starring && credits.starring.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-2.5">
                  <Clapperboard size={14} className="text-amber-400" aria-hidden="true" />
                  <h4 className="text-white/75 text-xs font-semibold uppercase tracking-wider">
                    Starring Cast
                  </h4>
                </div>
                <div className="space-y-2">
                  {credits.starring.map((star, idx) => (
                    <button
                      key={`st-${idx}-${star.name}`}
                      type="button"
                      onClick={() => handleArtistClick(star)}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] hover:border-white/10 active:scale-[0.98] transition-all cursor-pointer group text-left w-full"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center flex-shrink-0 text-xs font-bold group-hover:ring-2 group-hover:ring-amber-400/50 transition-all">
                        {star.image ? (
                          <img
                            src={star.image}
                            alt={star.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User size={16} aria-hidden="true" />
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

            {/* Source, Label, Copyright */}
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-white/85 text-xs font-semibold uppercase tracking-wider">
                <ShieldCheck size={14} className="text-emerald-400" aria-hidden="true" />
                <span>Release & Copyright</span>
              </div>

              {credits.album && (
                credits.albumId ? (
                  <button
                    type="button"
                    onClick={handleAlbumClick}
                    className="w-full flex items-start gap-2.5 text-xs cursor-pointer group text-left rounded-lg"
                  >
                    <Disc3
                      size={14}
                      className="text-white/50 mt-0.5 flex-shrink-0"
                      aria-hidden="true"
                    />
                    <div className="flex-1 min-w-0">
                      <span className="text-white/50 block text-[10px]">Album</span>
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
                  <div className="flex items-start gap-2.5 text-xs">
                    <Disc3
                      size={14}
                      className="text-white/50 mt-0.5 flex-shrink-0"
                      aria-hidden="true"
                    />
                    <div className="flex-1 min-w-0">
                      <span className="text-white/50 block text-[10px]">Album</span>
                      <span className="text-white/90 font-medium truncate block">
                        {credits.album}
                      </span>
                    </div>
                  </div>
                )
              )}

              {credits.label && (
                <div className="flex items-start gap-2.5 text-xs">
                  <Building2
                    size={14}
                    className="text-white/50 mt-0.5 flex-shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="text-white/50 block text-[10px]">Record Label</span>
                    <span className="text-white/90 font-medium">{credits.label}</span>
                  </div>
                </div>
              )}

              {(credits.releaseDate || credits.year) && (
                <div className="flex items-start gap-2.5 text-xs">
                  <Calendar
                    size={14}
                    className="text-white/50 mt-0.5 flex-shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="text-white/50 block text-[10px]">Released</span>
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

            {/* Trivia */}
            {credits.trivia && (
              <div className="rounded-xl bg-gradient-to-br from-brand-900/30 to-purple-950/30 border border-brand-500/20 p-3.5 shadow-md">
                <div className="flex items-center gap-2 text-brand-300 font-semibold text-xs mb-1.5">
                  <Sparkles size={14} className="text-brand-400" aria-hidden="true" />
                  <span>Behind the Track</span>
                </div>
                <p className="text-xs text-white/85 leading-relaxed italic">"{credits.trivia}"</p>
              </div>
            )}
          </>
        )
      ) : (
        <div className="text-center py-6 text-white/55 text-xs">
          No detailed credits available for this track.
        </div>
      )}
    </div>
  );
}
