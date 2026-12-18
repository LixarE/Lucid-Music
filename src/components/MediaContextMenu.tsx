import React, { useId, useRef } from 'react';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { MoreHorizontal, Play, Plus, Heart, Download, Check, ListMusic, Trash2, Info } from 'lucide-react';
import { clsx } from 'clsx';
import type { Song } from '@/api/jiosaavn';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useDownloadStore } from '@/store/downloadStore';
import { useToastStore } from '@/store/toastStore';
import { decodeHtml } from '@/utils/text';

interface MediaContextMenuProps {
  song: Song;
  onAddToPlaylist?: () => void;
  onRemoveFromPlaylist?: () => void;
}

const ITEM_CLASS =
  'flex items-center gap-3 px-3 py-2 text-sm text-white/80 rounded-lg cursor-pointer outline-none transition-colors data-[highlighted]:bg-white/10 data-[highlighted]:text-white';

interface ActiveMenuStore {
  activeMenuId: string | null;
  openMenu: (id: string) => void;
  closeMenu: (id: string) => void;
}

const useActiveMenuStore = create<ActiveMenuStore>(set => ({
  activeMenuId: null,
  openMenu: (id) => set({ activeMenuId: id }),
  closeMenu: (id) => set(state => (state.activeMenuId === id ? { activeMenuId: null } : state)),
}));

export function MediaContextMenu({ song, onAddToPlaylist, onRemoveFromPlaylist }: MediaContextMenuProps) {
  const { addNextToQueue, addToQueue, setSongToAdd, openCredits } = usePlayerStore(
    useShallow(s => ({
      addNextToQueue: s.addNextToQueue,
      addToQueue: s.addToQueue,
      setSongToAdd: s.setSongToAdd,
      openCredits: s.openCredits,
    }))
  );
  const { toggleLike, isLiked } = useLibraryStore();

  const addDownloadQueue = useDownloadStore(s => s.addToQueue);
  const isDownloaded = useDownloadStore(s => s.downloadedIds.has(song.id));
  const isDownloading = useDownloadStore(
    s => (s.isDownloading && s.currentSong?.id === song.id) || s.queue.some(q => q.id === song.id)
  );

  const liked = isLiked(song.id);
  const menuId = useId();
  const open = useActiveMenuStore(s => s.activeMenuId === menuId);
  const openMenu = useActiveMenuStore(s => s.openMenu);
  const closeMenu = useActiveMenuStore(s => s.closeMenu);
  const ignoreTouchPointerOpenRef = useRef(false);
  const openedViaMousePointerDownRef = useRef(false);

  const handleDownload = () => {
    if (isDownloaded || isDownloading) return;
    addDownloadQueue(song);
    useToastStore.getState().showToast(`Downloading ${decodeHtml(song.title)}...`, 'info');
  };

  return (
    <div className="relative flex items-center justify-center">
      <DropdownMenu.Root
        modal={false}
        open={open}
        onOpenChange={(nextOpen) => {
          if (nextOpen && ignoreTouchPointerOpenRef.current) {
            ignoreTouchPointerOpenRef.current = false;
            return;
          }
          if (nextOpen) {
            openMenu(menuId);
          } else {
            closeMenu(menuId);
          }
        }}
      >
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            aria-label="More options"
            onPointerDown={(e) => {
              if (e.pointerType !== 'mouse') {
                e.preventDefault();
                openedViaMousePointerDownRef.current = false;
                ignoreTouchPointerOpenRef.current = true;
              } else {
                ignoreTouchPointerOpenRef.current = false;
                openedViaMousePointerDownRef.current = true;
              }
            }}
            onPointerCancel={() => {
              ignoreTouchPointerOpenRef.current = false;
              openedViaMousePointerDownRef.current = false;
            }}
            onClick={(e) => {
              e.stopPropagation();
              ignoreTouchPointerOpenRef.current = false;
              if (openedViaMousePointerDownRef.current) {
                openedViaMousePointerDownRef.current = false;
                return;
              }
              if (open) {
                closeMenu(menuId);
              } else {
                openMenu(menuId);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
              }
            }}
            className="btn-icon w-9 h-9 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 always-visible-touch transition-opacity bg-black/40 hover:bg-black/60 rounded-full flex items-center justify-center text-white focus-visible:ring-2 focus-visible:ring-brand-500/70 focus:outline-none"
          >
            <MoreHorizontal size={18} aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            sideOffset={5}
            align="end"
            style={{ transformOrigin: 'var(--radix-dropdown-menu-content-transform-origin)' }}
            className="z-[200] w-[260px] bg-[#1a1b26] border border-white/10 rounded-xl shadow-2xl p-1 radix-popover-content overscroll-contain"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <DropdownMenu.Label className="px-3 py-2 border-b border-white/10 mb-1 cursor-default max-w-full overflow-hidden">
              <div className="text-sm font-semibold text-white truncate w-full">
                {decodeHtml(song.title)}
              </div>
              <div className="text-xs text-white/55 truncate w-full">
                {decodeHtml(song.artist)}
              </div>
            </DropdownMenu.Label>

            {/* Options */}
            <DropdownMenu.Item
              className={ITEM_CLASS}
              onSelect={() => addNextToQueue(song)}
            >
              <Play size={16} className="text-brand-400 shrink-0" aria-hidden="true" />
              Play next
            </DropdownMenu.Item>

            <DropdownMenu.Item
              className={ITEM_CLASS}
              onSelect={() => addToQueue(song)}
            >
              <ListMusic size={16} className="text-brand-400 shrink-0" aria-hidden="true" />
              Add to queue
            </DropdownMenu.Item>

            <DropdownMenu.Item
              className={ITEM_CLASS}
              onSelect={() => openCredits(song)}
            >
              <Info size={16} className="text-brand-400 shrink-0" aria-hidden="true" />
              View credits
            </DropdownMenu.Item>

            <DropdownMenu.Separator className="h-px bg-white/10 my-1" />

            <DropdownMenu.Item
              className={ITEM_CLASS}
              onSelect={() => toggleLike(song)}
            >
              <Heart
                size={16}
                className={clsx('shrink-0', liked ? 'text-red-400' : 'text-white/55')}
                fill={liked ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              {liked ? 'Remove from favorites' : 'Add to favorites'}
            </DropdownMenu.Item>

            <DropdownMenu.Item
              className={ITEM_CLASS}
              onSelect={() => {
                if (onAddToPlaylist) onAddToPlaylist();
                else setSongToAdd(song);
              }}
            >
              <Plus size={16} className="text-white/55 shrink-0" aria-hidden="true" />
              Add to playlist
            </DropdownMenu.Item>

            {onRemoveFromPlaylist && (
              <DropdownMenu.Item
                className="flex items-center gap-3 px-3 py-2 text-sm text-red-400 rounded-lg cursor-pointer outline-none transition-colors data-[highlighted]:bg-red-500/15 data-[highlighted]:text-red-300"
                onSelect={() => onRemoveFromPlaylist()}
              >
                <Trash2 size={16} className="shrink-0" aria-hidden="true" />
                Remove from playlist
              </DropdownMenu.Item>
            )}

            <DropdownMenu.Separator className="h-px bg-white/10 my-1" />

            <DropdownMenu.Item
              disabled={isDownloaded}
              className={clsx(
                'flex items-center gap-3 px-3 py-2 text-sm rounded-lg outline-none transition-colors',
                isDownloaded
                  ? 'text-brand-400 cursor-default opacity-90'
                  : 'text-white/80 cursor-pointer data-[highlighted]:bg-white/10 data-[highlighted]:text-white'
              )}
              onSelect={() => handleDownload()}
            >
              {isDownloaded ? (
                <Check size={16} className="shrink-0" aria-hidden="true" />
              ) : (
                <Download
                  size={16}
                  className={clsx('shrink-0', isDownloading ? 'text-brand-400' : 'text-white/55')}
                  aria-hidden="true"
                />
              )}
              {isDownloaded ? 'Available offline' : isDownloading ? 'Downloading...' : 'Save offline'}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
