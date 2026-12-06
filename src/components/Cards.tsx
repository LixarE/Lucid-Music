import React, { useState, memo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Play, Heart, Download, MoreHorizontal, Plus } from 'lucide-react';
import { clsx } from 'clsx';
import type { Song } from '@/api/jiosaavn';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { downloadJioSaavn, downloadYouTube } from '@/api/downloads';
import { MediaContextMenu } from './MediaContextMenu';
import { decodeHtml } from '@/utils/text';
import { FALLBACK_ART } from '@/lib/imageUtils';

interface SongCardProps {
  song: Song;
  queue?: Song[];
  index?: number;
  showIndex?: boolean;
  compact?: boolean;
  onAddToPlaylist?: (song: Song) => void;
  onRemoveFromPlaylist?: (song: Song) => void;
}

export const SongCard = memo(function SongCard({ song, queue, index, showIndex = false, compact = false, onAddToPlaylist, onRemoveFromPlaylist }: SongCardProps) {
  // Granular selectors: re-renders only when THIS song's active state changes,
  // not on every currentTime tick or volume change.
  const isActive = usePlayerStore(s => s.currentSong?.id === song.id);
  const isPlaying = usePlayerStore(s => s.isPlaying);
  const playSong = usePlayerStore(s => s.playSong);
  const setSongToAdd = usePlayerStore(s => s.setSongToAdd);
  const { isLiked } = useLibraryStore();

  const liked = isLiked(song.id);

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
        className={clsx('song-row group sm:transition-transform sm:duration-150 sm:hover:scale-[1.005]', isActive && 'active')}
        onClick={handlePlay}
      >
        {showIndex && (
          <div className="w-6 text-center text-white/30 text-sm group-hover:hidden">
            {isActive && isPlaying ? (
              <span className="text-brand-400">♪</span>
            ) : index}
          </div>
        )}
        {showIndex && (
          <div className="w-6 text-center hidden group-hover:block">
            <Play size={14} className="text-white/70 mx-auto" />
          </div>
        )}
        <img
          src={song.albumArt || FALLBACK_ART}
          alt={song.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            const step = target.dataset.triedFallback || '0';
            if (step === '0' && song.id && !target.src.includes('i.ytimg.com')) {
              target.dataset.triedFallback = '1';
              target.src = `https://i.ytimg.com/vi/${song.id}/hqdefault.jpg`;
            } else if (step === '1' && song.id && !target.src.includes('image-proxy')) {
              target.dataset.triedFallback = '2';
              target.src = `http://localhost:3001/api/ytmusic/image-proxy?url=${encodeURIComponent(song.albumArt || '')}&id=${song.id}`;
            } else {
              target.dataset.triedFallback = '3';
              target.src = FALLBACK_ART;
            }
          }}
          className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
        />
        <div className="flex-1 min-w-0">
          <div className={clsx('text-sm font-medium truncate', isActive ? 'text-brand-300' : 'text-white')}>
            {decodeHtml(song.title)}
          </div>
          <div className="text-xs text-white/40 truncate">{decodeHtml(song.artist)}</div>
        </div>
        <div className="flex items-center gap-1">
          <MediaContextMenu 
            song={song} 
            onAddToPlaylist={onAddToPlaylist ? () => onAddToPlaylist(song) : undefined}
            onRemoveFromPlaylist={onRemoveFromPlaylist ? () => onRemoveFromPlaylist(song) : undefined}
          />
        </div>
        {song.duration ? <span className="text-white/25 text-xs hidden md:block">{formatDuration(song.duration)}</span> : null}
      </div>
    );
  }

  return (
    <div
      className="glass-card p-3 cursor-pointer group sm:transition-transform sm:duration-300 sm:hover:-translate-y-1"
      onClick={handlePlay}
    >
      <div className="relative mb-3">
        <img
          src={song.albumArt || FALLBACK_ART}
          alt={song.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            const step = target.dataset.triedFallback || '0';
            if (step === '0' && song.id && !target.src.includes('i.ytimg.com')) {
              target.dataset.triedFallback = '1';
              target.src = `https://i.ytimg.com/vi/${song.id}/hqdefault.jpg`;
            } else if (step === '1' && song.id && !target.src.includes('image-proxy')) {
              target.dataset.triedFallback = '2';
              target.src = `http://localhost:3001/api/ytmusic/image-proxy?url=${encodeURIComponent(song.albumArt || '')}&id=${song.id}`;
            } else {
              target.dataset.triedFallback = '3';
              target.src = FALLBACK_ART;
            }
          }}
          className="w-full aspect-square object-cover rounded-xl"
        />
        <div className="absolute inset-0 flex items-end justify-end p-2 opacity-0 group-hover:opacity-100 transition-all gap-2">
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
            className="w-10 h-10 rounded-full bg-brand-500 flex items-center justify-center shadow-glow-sm hover:scale-105 transition-transform"
            onClick={e => { e.stopPropagation(); handlePlay(); }}
          >
            <Play size={18} className="text-white translate-x-0.5" />
          </button>
        </div>
        {isActive && isPlaying && (
          <div className="absolute top-2 left-2 flex gap-0.5 items-end">
            {[1, 2, 3].map(i => (
              <div key={i} className="w-0.5 bg-brand-400 animate-bounce rounded-full" style={{ height: `${6 + i * 3}px`, animationDelay: `${i * 0.1}s` }} />
            ))}
          </div>
        )}
      </div>
      <div className="text-sm font-semibold text-white truncate mb-0.5">{decodeHtml(song.title)}</div>
      <div className="text-xs text-white/40 truncate">{decodeHtml(song.artist)}</div>
    </div>
  );
});

// ─── Album Card ────────────────────────────────────────────────────────────────
interface AlbumCardProps {
  album: any;
  onClick?: () => void;
}

export function AlbumCard({ album, onClick }: AlbumCardProps) {
  const navigate = useNavigate();
  const targetRoute = album._route || ((album.source === 'ytmusic' || album.id?.startsWith('MPREb_') || album.id?.startsWith('OLAK5uy_')) ? `/ytmusic/album/${album.id}` : `/album/${album.id}`);
  return (
    <div className="glass-card p-3 cursor-pointer group sm:transition-transform sm:duration-300 sm:hover:-translate-y-1" onClick={onClick || (() => navigate(targetRoute))}>
      <div className="relative mb-3">
        <img
          src={album.coverArt || album.cover_url || (typeof album.image === 'string' ? album.image : album.image?.[2]?.url) || FALLBACK_ART}
          alt={album.name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.target as HTMLImageElement).src = FALLBACK_ART;
          }}
          className="w-full aspect-square object-cover rounded-xl"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent rounded-xl opacity-0 group-hover:opacity-100 transition-all" />
      </div>
      <div className="text-sm font-semibold text-white truncate">{decodeHtml(album.name || album.title)}</div>
      <div className="text-xs text-white/40 truncate">{decodeHtml(album.artist || album.subtitle || album.artists?.primary?.[0]?.name)}</div>
    </div>
  );
}

// ─── Artist Card ───────────────────────────────────────────────────────────────
interface ArtistCardProps {
  artist: any;
  onClick?: () => void;
}

export function ArtistCard({ artist, onClick }: ArtistCardProps) {
  const navigate = useNavigate();
  let rawImg = 
    (typeof artist.image === 'string' ? artist.image : (Array.isArray(artist.image) ? (artist.image[artist.image.length - 1]?.url || artist.image[0]?.url) : artist.image?.url)) ||
    (typeof artist.thumbnail === 'string' ? artist.thumbnail : (Array.isArray(artist.thumbnail) ? (artist.thumbnail[artist.thumbnail.length - 1]?.url || artist.thumbnail[0]?.url) : artist.thumbnail?.url)) ||
    (typeof artist.avatar === 'string' ? artist.avatar : (Array.isArray(artist.avatar) ? (artist.avatar[artist.avatar.length - 1]?.url || artist.avatar[0]?.url) : artist.avatar?.url)) ||
    artist.image_url ||
    artist.profile_picture?.[2]?.url ||
    artist.profile_picture?.[0]?.url ||
    '';
  if (typeof rawImg === 'string' && rawImg.startsWith('//')) {
    rawImg = 'https:' + rawImg;
  }
  const imgUrl = rawImg || FALLBACK_ART;
  const targetRoute = artist._route || (artist.type === 'channel' || artist.source === 'youtube' ? `/youtube/channel/${artist.id}` : (artist.source === 'ytmusic' || (artist.id?.startsWith('UC') && artist.type !== 'channel')) ? `/ytmusic/artist/${artist.id}` : `/artist/${artist.id}`);

  return (
    <div className="flex flex-col items-center gap-3 p-4 cursor-pointer group sm:transition-transform sm:duration-300 sm:hover:-translate-y-1" onClick={onClick || (() => navigate(targetRoute))}>
      <div className="relative w-24 h-24">
        <img
          src={imgUrl}
          alt={artist.name || artist.title || 'Channel'}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.target as HTMLImageElement).src = FALLBACK_ART;
          }}
          className="w-full h-full object-cover rounded-full border-2 border-white/10 group-hover:border-brand-400/50 transition-all"
        />
        <div className="absolute inset-0 rounded-full bg-brand-500/20 opacity-0 group-hover:opacity-100 transition-all" />
      </div>
      <div className="text-center">
        <div className="text-sm font-semibold text-white truncate max-w-[100px]">{decodeHtml(artist.name || artist.title)}</div>
        <div className="text-xs text-white/40">{artist.type === 'channel' || artist.source === 'youtube' ? 'Channel' : artist.source === 'ytmusic' ? 'YT Music' : 'Artist'}</div>
      </div>
    </div>
  );
}

// ─── Playlist Card ─────────────────────────────────────────────────────────────
interface PlaylistCardProps {
  playlist: any;
  onClick?: () => void;
}

export function PlaylistCard({ playlist, onClick }: PlaylistCardProps) {
  const navigate = useNavigate();
  let rawImg = 
    playlist.cover_url || 
    playlist.coverArt || 
    (typeof playlist.image === 'string' ? playlist.image : (Array.isArray(playlist.image) ? (playlist.image[playlist.image.length - 1]?.url || playlist.image[0]?.url) : playlist.image?.url)) ||
    (typeof playlist.thumbnail === 'string' ? playlist.thumbnail : playlist.thumbnail?.[0]?.url) ||
    (playlist.images && playlist.images[0]) || 
    '';
  if (typeof rawImg === 'string' && rawImg.startsWith('//')) {
    rawImg = 'https:' + rawImg;
  }
  const imgUrl = rawImg || FALLBACK_ART;
  const targetRoute = playlist._route || (playlist.source === 'ytmusic' ? `/ytmusic/playlist/${playlist.id}` : playlist.source === 'youtube' ? `/youtube/playlist/${playlist.id}` : `/playlist/${playlist.id}`);

  return (
    <div className="glass-card p-3 cursor-pointer group sm:transition-transform sm:duration-300 sm:hover:-translate-y-1" onClick={onClick || (() => navigate(targetRoute))}>
      <div className="relative mb-3">
        <img
          src={imgUrl}
          alt={playlist.title || playlist.name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.target as HTMLImageElement).src = FALLBACK_ART;
          }}
          className="w-full aspect-square object-cover rounded-xl shadow-card"
        />
      </div>
      <div className="text-sm font-semibold text-white truncate">{decodeHtml(playlist.title || playlist.name)}</div>
      <div className="text-xs text-white/40">
        {playlist.songCount || playlist.songs?.length || '0'} songs
      </div>
    </div>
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
