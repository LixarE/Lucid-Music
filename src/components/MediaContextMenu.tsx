import React, { useState, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { MoreHorizontal, Play, Plus, Heart, Download, Check, ListMusic, Trash2, Info } from 'lucide-react';
import { clsx } from 'clsx';
import type { Song } from '@/api/jiosaavn';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useDownloadStore } from '@/store/downloadStore';
import { decodeHtml } from '@/utils/text';

interface MediaContextMenuProps {
  song: Song;
  onAddToPlaylist?: () => void;
  onRemoveFromPlaylist?: () => void;
}

export function MediaContextMenu({ song, onAddToPlaylist, onRemoveFromPlaylist }: MediaContextMenuProps) {
  const { addNextToQueue, addToQueue, setSongToAdd, openCredits } = usePlayerStore(useShallow(s => ({
    addNextToQueue: s.addNextToQueue,
    addToQueue: s.addToQueue,
    setSongToAdd: s.setSongToAdd,
    openCredits: s.openCredits,
  })));
  const { toggleLike, isLiked } = useLibraryStore();
  
  const addDownloadQueue = useDownloadStore(s => s.addToQueue);
  const isDownloaded = useDownloadStore(s => s.downloadedIds.has(song.id));
  const isDownloading = useDownloadStore(s =>
    (s.isDownloading && s.currentSong?.id === song.id) || s.queue.some(q => q.id === song.id)
  );

  const liked = isLiked(song.id);

  const handleDownload = () => {
    if (isDownloaded || isDownloading) return;
    addDownloadQueue(song);
    // Show a small notification toast/popup
    const el = document.createElement('div');
    el.className = 'fixed bottom-24 left-1/2 -translate-x-1/2 bg-brand-500 text-white px-4 py-2 rounded-full text-sm shadow-xl z-50 animate-in fade-in slide-in-from-bottom-5';
    el.textContent = `Downloading ${decodeHtml(song.title)}...`;
    document.body.appendChild(el);
    setTimeout(() => {
      el.classList.replace('animate-in', 'animate-out');
      el.classList.add('fade-out', 'slide-out-to-bottom-5');
      setTimeout(() => el.remove(), 300);
    }, 2000);
  };

  const [open, setOpen] = useState(false);

  return (
    <div className="relative flex items-center justify-center">
      <button
        className="btn-icon w-9 h-9 opacity-0 group-hover:opacity-100 always-visible-touch transition-opacity bg-black/40 hover:bg-black/60 rounded-full flex items-center justify-center text-white outline-none"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(prev => !prev);
        }}
      >
        <MoreHorizontal size={18} />
      </button>

      <DropdownMenu.Root open={open} onOpenChange={setOpen}>
        <DropdownMenu.Trigger asChild>
          <div className="absolute inset-0 pointer-events-none opacity-0" />
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
        <DropdownMenu.Content
          sideOffset={5}
          align="end"
          className="z-[200] w-[260px] bg-[#1a1b26] border border-white/10 rounded-xl shadow-2xl p-1 animate-in fade-in zoom-in-95 data-[side=bottom]:slide-in-from-top-2"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <DropdownMenu.Label className="px-3 py-2 border-b border-white/5 mb-1 cursor-default max-w-full overflow-hidden">
            <div className="text-sm font-semibold text-white truncate w-full">{decodeHtml(song.title)}</div>
            <div className="text-xs text-white/50 truncate w-full">{decodeHtml(song.artist)}</div>
          </DropdownMenu.Label>

          {/* Options */}
          <DropdownMenu.Item
            className="flex items-center gap-3 px-3 py-2 text-sm text-white/80 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer outline-none transition-colors"
            onClick={(e) => { e.stopPropagation(); addNextToQueue(song); }}
          >
            <Play size={16} className="text-brand-400" />
            Play next
          </DropdownMenu.Item>

          <DropdownMenu.Item
            className="flex items-center gap-3 px-3 py-2 text-sm text-white/80 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer outline-none transition-colors"
            onClick={(e) => { e.stopPropagation(); addToQueue(song); }}
          >
            <ListMusic size={16} className="text-brand-400" />
            Add to Queue
          </DropdownMenu.Item>

          <DropdownMenu.Item
            className="flex items-center gap-3 px-3 py-2 text-sm text-white/80 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer outline-none transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              openCredits(song);
              setOpen(false);
            }}
          >
            <Info size={16} className="text-brand-400" />
            View Credits
          </DropdownMenu.Item>

          <DropdownMenu.Separator className="h-px bg-white/5 my-1" />

          <DropdownMenu.Item
            className="flex items-center gap-3 px-3 py-2 text-sm text-white/80 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer outline-none transition-colors"
            onClick={(e) => { e.stopPropagation(); toggleLike(song); }}
          >
            <Heart size={16} className={liked ? 'text-red-400' : 'text-white/50'} fill={liked ? 'currentColor' : 'none'} />
            {liked ? 'Remove from Favorites' : 'Add to Favorites'}
          </DropdownMenu.Item>

          <DropdownMenu.Item
            className="flex items-center gap-3 px-3 py-2 text-sm text-white/80 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer outline-none transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              if (onAddToPlaylist) onAddToPlaylist();
              else setSongToAdd(song);
            }}
          >
            <Plus size={16} className="text-white/50" />
            Add to Playlist
          </DropdownMenu.Item>

          {onRemoveFromPlaylist && (
            <DropdownMenu.Item
              className="flex items-center gap-3 px-3 py-2 text-sm text-red-400 hover:text-red-300 hover:bg-white/10 rounded-lg cursor-pointer outline-none transition-colors"
              onClick={(e) => { e.stopPropagation(); onRemoveFromPlaylist(); }}
            >
               <Trash2 size={16} />
              Remove from Playlist
            </DropdownMenu.Item>
          )}

          <DropdownMenu.Separator className="h-px bg-white/5 my-1" />

          <DropdownMenu.Item
            disabled={isDownloaded}
            className={clsx(
              "flex items-center gap-3 px-3 py-2 text-sm rounded-lg outline-none transition-colors",
              isDownloaded
                ? "text-brand-400 cursor-default"
                : "text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
            )}
            onClick={(e) => { e.stopPropagation(); handleDownload(); setOpen(false); }}
          >
            {isDownloaded ? <Check size={16} /> : <Download size={16} className={isDownloading ? 'animate-bounce text-brand-400' : 'text-white/50'} />}
            {isDownloaded ? 'Available offline' : isDownloading ? 'Downloading...' : 'Download'}
          </DropdownMenu.Item>

        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
    </div>
  );
}
