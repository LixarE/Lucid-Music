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
        className={clsx('song-row group transition-transform duration-150 hover:scale-[1.005]', isActive && 'active')}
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
          src={song.albumArt || './placeholder-art.svg'}
          alt={song.title}
          loading="lazy"
          className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
        />
        <div className="flex-1 min-w-0">
          <div className={clsx('text-sm font-medium truncate', isActive ? 'text-brand-300' : 'text-white')}>
            {song.title}
          </div>
          <div className="text-xs text-white/40 truncate">{song.artist}</div>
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
      className="glass-card p-3 cursor-pointer group transition-transform duration-300 hover:-translate-y-1"
      onClick={handlePlay}
    >
      <div className="relative mb-3">
        <img
          src={song.albumArt || './placeholder-art.svg'}
          alt={song.title}
          loading="lazy"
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
      <div className="text-sm font-semibold text-white truncate mb-0.5">{song.title}</div>
      <div className="text-xs text-white/40 truncate">{song.artist}</div>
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
  return (
    <div className="glass-card p-3 cursor-pointer group transition-transform duration-300 hover:-translate-y-1" onClick={onClick || (() => navigate(`/album/${album.id}`))}>
      <div className="relative mb-3">
        <img
          src={album.coverArt || album.cover_url || (typeof album.image === 'string' ? album.image : album.image?.[2]?.url) || './placeholder-art.svg'}
          alt={album.name}
          loading="lazy"
          className="w-full aspect-square object-cover rounded-xl"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent rounded-xl opacity-0 group-hover:opacity-100 transition-all" />
      </div>
      <div className="text-sm font-semibold text-white truncate">{album.name || album.title}</div>
      <div className="text-xs text-white/40 truncate">{album.artist || album.subtitle || album.artists?.primary?.[0]?.name}</div>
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
  const imgUrl = (typeof artist.image === 'string' ? artist.image : artist.image_url) || artist.profile_picture?.[2]?.url || './placeholder-art.svg';
  return (
    <div className="flex flex-col items-center gap-3 p-4 cursor-pointer group transition-transform duration-300 hover:-translate-y-1" onClick={onClick || (() => navigate(artist.type === 'channel' || artist.source === 'youtube' ? `/youtube/channel/${artist.id}` : `/artist/${artist.id}`))}>
      <div className="relative w-24 h-24">
        <img
          src={imgUrl}
          alt={artist.name}
          loading="lazy"
          className="w-full h-full object-cover rounded-full border-2 border-white/10 group-hover:border-brand-400/50 transition-all"
        />
        <div className="absolute inset-0 rounded-full bg-brand-500/20 opacity-0 group-hover:opacity-100 transition-all" />
      </div>
      <div className="text-center">
        <div className="text-sm font-semibold text-white truncate max-w-[100px]">{artist.name || artist.title}</div>
        <div className="text-xs text-white/40">{artist.type === 'channel' || artist.source === 'youtube' ? 'Channel' : 'Artist'}</div>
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
  return (
    <div className="glass-card p-3 cursor-pointer group transition-transform duration-300 hover:-translate-y-1" onClick={onClick || (() => navigate(playlist.source === 'youtube' ? `/youtube/playlist/${playlist.id}` : `/playlist/${playlist.id}`))}>
      <div className="relative mb-3">
        <img
          src={playlist.cover_url || playlist.coverArt || (typeof playlist.image === 'string' ? playlist.image : playlist.image?.[2]?.url) || (playlist.images && playlist.images[0]) || './placeholder-art.svg'}
          alt={playlist.title || playlist.name}
          loading="lazy"
          className="w-full aspect-square object-cover rounded-xl shadow-card"
        />
      </div>
      <div className="text-sm font-semibold text-white truncate">{playlist.title || playlist.name}</div>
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
