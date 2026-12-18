import React, { memo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play } from 'lucide-react';
import { clsx } from 'clsx';
import type {
  Song,
  Album,
  Artist,
  Playlist,
  RawAlbumInput,
  RawArtistInput,
  RawPlaylistInput,
  LocalPlaylist,
  SavedAlbumRecord,
  FollowedArtistRecord,
  RawImageValue,
  ImageCandidate,
} from '@/types/media';
import { usePlayerStore } from '@/store/playerStore';
import { MediaContextMenu } from './MediaContextMenu';
import { ArtworkImage, FALLBACK_ART } from './ArtworkImage';
import { decodeHtml } from '@/utils/text';

function extractImageUrl(val?: RawImageValue): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    return val[val.length - 1]?.url || val[val.length - 1]?.link || val[0]?.url || val[0]?.link || '';
  }
  return val.url || val.link || '';
}

function normalizeImageUrl(url: string): string {
  if (!url) return FALLBACK_ART;
  return url.startsWith('//') ? `https:${url}` : url;
}

function handleCardKeyDown(e: React.KeyboardEvent, action: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    action();
  }
}

interface SongCardProps {
  song: Song;
  queue?: Song[];
  index?: number;
  showIndex?: boolean;
  compact?: boolean;
  onAddToPlaylist?: (song: Song) => void;
  onRemoveFromPlaylist?: (song: Song) => void;
}

export const SongCard = memo(function SongCard({
  song,
  queue,
  index,
  showIndex = false,
  compact = false,
  onAddToPlaylist,
  onRemoveFromPlaylist,
}: SongCardProps) {
  // Granular selectors: re-renders only when THIS song's active state changes,
  // not on every currentTime tick or volume change.
  const isActive = usePlayerStore(s => s.currentSong?.id === song.id);
  const isPlaying = usePlayerStore(s => s.isPlaying);
  const playSong = usePlayerStore(s => s.playSong);
  const setSongToAdd = usePlayerStore(s => s.setSongToAdd);

  const songTitle = decodeHtml(song.title);
  const songArtist = decodeHtml(song.artist);
  const handlePlay = () => playSong(song, queue || [song]);

  const formatDuration = (s: number) => {
    if (!s) return '';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  if (compact) {
    return (
      // Plain div + CSS hover — same visual as motion.div whileHover={{ scale:1.01 }}
      // but without a JS event listener per row (critical for 100+ song lists)
      <div
        role="button"
        tabIndex={0}
        aria-label={`Play ${songTitle}${songArtist ? ` by ${songArtist}` : ''}`}
        className={clsx(
          'song-row group sm:transition-transform sm:duration-150 sm:hover:scale-[1.005] focus-visible:ring-2 focus-visible:ring-brand-500/70',
          isActive && 'active'
        )}
        onClick={handlePlay}
        onKeyDown={(e) => handleCardKeyDown(e, handlePlay)}
      >
        {showIndex && (
          <div className="w-6 text-center text-white/45 text-sm tabular-nums group-hover:hidden">
            {isActive && isPlaying ? <span className="text-brand-400">♪</span> : index}
          </div>
        )}
        {showIndex && (
          <div className="w-6 text-center hidden group-hover:block">
            <Play size={14} className="text-white/75 mx-auto" aria-hidden="true" />
          </div>
        )}
        <ArtworkImage
          src={song.albumArt}
          fallbackId={song.id}
          alt={songTitle || 'Track artwork'}
          className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
        />
        <div className="flex-1 min-w-0">
          <div className={clsx('text-sm font-medium truncate', isActive ? 'text-brand-300' : 'text-white')}>
            {songTitle}
          </div>
          <div className="text-xs text-white/55 truncate">{songArtist}</div>
        </div>
        <div className="flex items-center gap-1">
          <MediaContextMenu
            song={song}
            onAddToPlaylist={onAddToPlaylist ? () => onAddToPlaylist(song) : undefined}
            onRemoveFromPlaylist={onRemoveFromPlaylist ? () => onRemoveFromPlaylist(song) : undefined}
          />
        </div>
        {song.duration ? (
          <span className="text-white/50 text-xs tabular-nums hidden md:block">
            {formatDuration(song.duration)}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Play ${songTitle}${songArtist ? ` by ${songArtist}` : ''}`}
      className="glass-card p-3 cursor-pointer group sm:transition-transform sm:duration-300 sm:hover:-translate-y-1 focus-visible:ring-2 focus-visible:ring-brand-500/70"
      onClick={handlePlay}
      onKeyDown={(e) => handleCardKeyDown(e, handlePlay)}
    >
      <div className="relative mb-3">
        <ArtworkImage
          src={song.albumArt}
          fallbackId={song.id}
          alt={songTitle || 'Track artwork'}
          className="w-full aspect-square object-cover rounded-xl"
        />
        <div className="absolute inset-0 flex items-end justify-end p-2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 always-visible-touch transition-all gap-2">
          <div className="w-10 h-10 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center shadow-glow-sm hover:scale-105 transition-transform text-white">
            <MediaContextMenu
              song={song}
              onAddToPlaylist={() => {
                if (onAddToPlaylist) onAddToPlaylist(song);
                else setSongToAdd(song);
              }}
              onRemoveFromPlaylist={onRemoveFromPlaylist ? () => onRemoveFromPlaylist(song) : undefined}
            />
          </div>
          <button
            type="button"
            aria-label={`Play ${songTitle}`}
            className="w-10 h-10 rounded-full bg-brand-500 flex items-center justify-center shadow-glow-sm hover:scale-105 active:scale-[0.96] transition-transform"
            onClick={(e) => {
              e.stopPropagation();
              handlePlay();
            }}
          >
            <Play size={18} className="text-white translate-x-0.5" aria-hidden="true" />
          </button>
        </div>
        {isActive && isPlaying && (
          <div className="absolute top-2 left-2 flex gap-0.5 items-end" aria-hidden="true">
            {[1, 2, 3].map(i => (
              <div
                key={i}
                className="w-0.5 bg-brand-400 animate-bounce rounded-full"
                style={{ height: `${6 + i * 3}px`, animationDelay: `${i * 0.1}s` }}
              />
            ))}
          </div>
        )}
      </div>
      <div className="text-sm font-semibold text-white truncate mb-0.5">{songTitle}</div>
      <div className="text-xs text-white/55 truncate">{songArtist}</div>
    </div>
  );
});

// ─── Album Card ────────────────────────────────────────────────────────────────
type AlbumCardItem = (Album | RawAlbumInput | SavedAlbumRecord) & {
  _route?: string;
  thumbnail?: RawImageValue;
  artists?: { primary?: Array<{ name?: string }> };
};

interface AlbumCardProps {
  album: AlbumCardItem;
  onClick?: () => void;
}

export function AlbumCard({ album, onClick }: AlbumCardProps) {
  const navigate = useNavigate();
  const idStr = String(album.id ?? '');
  const targetRoute =
    album._route ||
    (album.source === 'ytmusic' || idStr.startsWith('MPREb_') || idStr.startsWith('OLAK5uy_')
      ? `/ytmusic/album/${idStr}`
      : `/album/${idStr}`);

  const rawImage =
    album.coverArt ||
    ('cover_url' in album ? album.cover_url : undefined) ||
    extractImageUrl(album.image) ||
    extractImageUrl(album.thumbnail);
  const albumTitle = decodeHtml(album.name || album.title || 'Album');
  const albumArtist = decodeHtml(
    album.artist ||
      ('subtitle' in album ? album.subtitle : undefined) ||
      album.artists?.primary?.[0]?.name ||
      ''
  );

  return (
    <button
      type="button"
      onClick={onClick || (() => navigate(targetRoute))}
      className="glass-card p-3 cursor-pointer group sm:transition-transform sm:duration-300 sm:hover:-translate-y-1 text-left w-full"
    >
      <div className="relative mb-3">
        <ArtworkImage
          src={normalizeImageUrl(rawImage)}
          alt={albumTitle || 'Album cover'}
          className="w-full aspect-square object-cover rounded-xl"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent rounded-xl opacity-0 group-hover:opacity-100 transition-all" />
      </div>
      <div className="text-sm font-semibold text-white truncate">{albumTitle}</div>
      <div className="text-xs text-white/55 truncate">{albumArtist}</div>
    </button>
  );
}

// ─── Artist Card ───────────────────────────────────────────────────────────────
type ArtistCardItem = (Artist | RawArtistInput | FollowedArtistRecord) & {
  _route?: string;
  profile_picture?: ImageCandidate[];
};

interface ArtistCardProps {
  artist: ArtistCardItem;
  onClick?: () => void;
}

export function ArtistCard({ artist, onClick }: ArtistCardProps) {
  const navigate = useNavigate();
  const idStr = String(artist.id ?? '');
  const rawImg =
    extractImageUrl(artist.image) ||
    extractImageUrl('thumbnail' in artist ? artist.thumbnail : undefined) ||
    extractImageUrl('avatar' in artist ? artist.avatar : undefined) ||
    artist.image_url ||
    artist.profile_picture?.[2]?.url ||
    artist.profile_picture?.[0]?.url ||
    '';
  const imgUrl = normalizeImageUrl(rawImg);

  const targetRoute =
    artist._route ||
    (artist.type === 'channel' || artist.source === 'youtube'
      ? `/youtube/channel/${idStr}`
      : artist.source === 'ytmusic' || (idStr.startsWith('UC') && artist.type !== 'channel')
      ? `/ytmusic/artist/${idStr}`
      : `/artist/${idStr}`);

  const artistName = decodeHtml(('name' in artist ? artist.name : undefined) || ('title' in artist ? artist.title : undefined) || 'Artist');
  const roleLabel =
    artist.type === 'channel' || artist.source === 'youtube'
      ? 'Channel'
      : artist.source === 'ytmusic'
      ? 'YT Music'
      : 'Artist';

  return (
    <button
      type="button"
      onClick={onClick || (() => navigate(targetRoute))}
      className="flex flex-col items-center gap-3 p-4 rounded-2xl cursor-pointer group sm:transition-transform sm:duration-300 sm:hover:-translate-y-1 w-full"
    >
      <div className="relative w-24 h-24">
        <ArtworkImage
          src={imgUrl}
          alt={artistName}
          className="w-full h-full object-cover rounded-full border-2 border-white/10 group-hover:border-brand-400/50 transition-all"
        />
        <div className="absolute inset-0 rounded-full bg-brand-500/20 opacity-0 group-hover:opacity-100 transition-all" />
      </div>
      <div className="text-center">
        <div className="text-sm font-semibold text-white truncate max-w-[120px]">{artistName}</div>
        <div className="text-xs text-white/55">{roleLabel}</div>
      </div>
    </button>
  );
}

// ─── Playlist Card ─────────────────────────────────────────────────────────────
type PlaylistCardItem = Playlist | RawPlaylistInput | LocalPlaylist;

interface PlaylistCardProps {
  playlist: PlaylistCardItem;
  onClick?: () => void;
}

export function PlaylistCard({ playlist, onClick }: PlaylistCardProps) {
  const navigate = useNavigate();
  const idStr = String(playlist.id ?? '');
  const source = 'source' in playlist ? playlist.source : undefined;
  const routeOverride = '_route' in playlist ? playlist._route : undefined;

  const rawImg =
    playlist.cover_url ||
    playlist.coverArt ||
    extractImageUrl(playlist.image) ||
    extractImageUrl('thumbnail' in playlist ? playlist.thumbnail : undefined) ||
    (playlist.images && playlist.images[0]) ||
    '';
  const imgUrl = normalizeImageUrl(rawImg);

  const targetRoute =
    routeOverride ||
    (idStr.startsWith('disc_') ||
    ('chartType' in playlist && playlist.chartType === 'dynamic') ||
    source === 'discover'
      ? `/discover/${idStr}`
      : source === 'ytmusic'
      ? `/ytmusic/playlist/${idStr}`
      : source === 'youtube'
      ? `/youtube/playlist/${idStr}`
      : `/playlist/${idStr}`);

  const playlistTitle = decodeHtml(playlist.title || playlist.name || 'Playlist');
  const songsLength = 'songs' in playlist && Array.isArray(playlist.songs) ? playlist.songs.length : undefined;
  const rawCount = playlist.songCount ?? songsLength;
  const parsedCount = rawCount !== undefined ? Number(rawCount) || 0 : undefined;
  const isLocal = 'created_at' in playlist;
  const showTrackCount = parsedCount !== undefined && (parsedCount > 0 || isLocal);
  const subtitleText =
    ('subtitle' in playlist && playlist.subtitle ? decodeHtml(playlist.subtitle) : '') ||
    ('artist' in playlist && typeof playlist.artist === 'string' && playlist.artist
      ? decodeHtml(playlist.artist)
      : '') ||
    (source === 'ytmusic' ? 'YT Music Playlist' : source === 'youtube' ? 'YouTube Playlist' : 'Playlist');

  return (
    <button
      type="button"
      onClick={onClick || (() => navigate(targetRoute))}
      className="glass-card p-3 cursor-pointer group sm:transition-transform sm:duration-300 sm:hover:-translate-y-1 text-left w-full"
    >
      <div className="relative mb-3">
        <ArtworkImage
          src={imgUrl}
          alt={playlistTitle}
          className="w-full aspect-square object-cover rounded-xl shadow-card"
        />
        {('chartType' in playlist && playlist.chartType === 'dynamic') && (
          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-brand-500/90 text-white text-[10px] font-bold tracking-wide shadow">
            For You
          </span>
        )}
      </div>
      <div className="text-sm font-semibold text-white truncate">{playlistTitle}</div>
      <div className="text-xs text-white/55 truncate tabular-nums">
        {showTrackCount ? `${parsedCount} ${parsedCount === 1 ? 'song' : 'songs'}` : subtitleText}
      </div>
    </button>
  );
}

// ─── Skeleton Card ─────────────────────────────────────────────────────────────
export function SkeletonCard() {
  return (
    <div className="glass-card p-3">
      <div className="skeleton w-full aspect-square rounded-xl mb-3" />
      <div className="skeleton h-4 w-3/4 rounded mb-2" />
      <div className="skeleton h-3 w-1/2 rounded" />
    </div>
  );
}
