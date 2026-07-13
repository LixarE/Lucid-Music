import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX,
  Shuffle, Repeat, Repeat1, Heart, Download, ListMusic,
  Mic2, ChevronDown, MoreHorizontal, Plus, CheckCircle2
} from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { downloadJioSaavn, downloadYouTube, getDownloadStatus } from '@/api/downloads';
import { clsx } from 'clsx';

function formatTime(s: number) {
  if (!isFinite(s) || isNaN(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

export function Player() {
  const {
    currentSong, isPlaying, currentTime, duration, volume, isMuted,
    shuffle, repeat, isLoading, isBuffering,
    togglePlay, playNext, playPrev, seek, setVolume, toggleMute,
    toggleShuffle, cycleRepeat, toggleLyrics, toggleQueue, showLyrics, showQueue, setSongToAdd
  } = usePlayerStore();

  const { toggleLike, isLiked } = useLibraryStore();
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const progressRef = useRef<HTMLDivElement>(null);
  const volumeRef = useRef<HTMLDivElement>(null);

  const liked = currentSong ? isLiked(currentSong.id) : false;

  const [isDraggingProgress, setIsDraggingProgress] = useState(false);
  const [dragProgressRatio, setDragProgressRatio] = useState(0);
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, type: 'progress' | 'volume') => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = (type === 'progress' ? progressRef : volumeRef).current?.getBoundingClientRect();
    if (!rect) return;
    
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    
    if (type === 'progress') {
      setIsDraggingProgress(true);
      setDragProgressRatio(ratio);
    } else {
      setIsDraggingVolume(true);
      setVolume(ratio);
    }
  }, [setVolume]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>, type: 'progress' | 'volume') => {
    if (type === 'progress' && !isDraggingProgress) return;
    if (type === 'volume' && !isDraggingVolume) return;
    
    const rect = (type === 'progress' ? progressRef : volumeRef).current?.getBoundingClientRect();
    if (!rect) return;
    
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    
    if (type === 'progress') {
      setDragProgressRatio(ratio);
    } else {
      setVolume(ratio);
    }
  }, [isDraggingProgress, isDraggingVolume, setVolume]);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>, type: 'progress' | 'volume') => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    
    if (type === 'progress' && isDraggingProgress) {
      setIsDraggingProgress(false);
      if (duration) seek(dragProgressRatio * duration);
    } else if (type === 'volume' && isDraggingVolume) {
      setIsDraggingVolume(false);
    }
  }, [isDraggingProgress, isDraggingVolume, dragProgressRatio, duration, seek]);

  // Check download status whenever song changes
  useEffect(() => {
    setIsDownloaded(false);
    if (!currentSong) return;
    getDownloadStatus(currentSong.id).then(status => {
      setIsDownloaded(!!status?.downloaded);
    }).catch(() => {});
  }, [currentSong?.id]);

  const handleDownload = async () => {
    if (!currentSong || isDownloading || isDownloaded) return;
    setIsDownloading(true);
    try {
      if (currentSong.source === 'jiosaavn') await downloadJioSaavn(currentSong);
      else await downloadYouTube(currentSong);
      setIsDownloaded(true);
    } finally {
      setTimeout(() => setIsDownloading(false), 2000);
    }
  };

  if (!currentSong) {
    return (
      <div className="glass-player flex items-center justify-center h-[var(--player-height)] text-white/20 text-sm">
        <Mic2 size={16} className="mr-2" />
        No song playing
      </div>
    );
  }

  const displayProgress = isDraggingProgress ? (dragProgressRatio * 100) : (duration > 0 ? (currentTime / duration) * 100 : 0);
  const displayTime = isDraggingProgress ? (dragProgressRatio * duration) : currentTime;

  return (
    <motion.div
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="glass-player relative"
    >
      {/* Blurred background from album art */}
      {currentSong.albumArt && (
        <div
          className="absolute inset-0 opacity-10 bg-cover bg-center"
          style={{ backgroundImage: `url(${currentSong.albumArt})`, filter: 'blur(60px)' }}
        />
      )}

      {/* Progress bar container (larger hit area) */}
      <div
        className="absolute -top-2 left-0 right-0 h-5 cursor-pointer group z-20 flex items-center"
        onPointerDown={(e) => handlePointerDown(e, 'progress')}
        onPointerMove={(e) => handlePointerMove(e, 'progress')}
        onPointerUp={(e) => handlePointerUp(e, 'progress')}
      >
        <div ref={progressRef} className="w-full bg-white/20 h-1 relative overflow-visible">
          <div className="absolute top-0 left-0 bottom-0 bg-brand-400" style={{ width: `${displayProgress}%` }} />
          {/* Thumb */}
          <div
            className={clsx(
              "absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-glow-sm transition-opacity",
              isDraggingProgress ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            )}
            style={{ left: `calc(${displayProgress}% - 6px)` }}
          />
        </div>
      </div>

      <div className="relative px-4 h-[var(--player-height)] flex items-center gap-4">
        {/* Album Art + Info */}
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="relative flex-shrink-0">
            <img
              src={currentSong.albumArt || '/placeholder-art.svg'}
              alt={currentSong.title}
              className={clsx(
                'w-14 h-14 rounded-xl object-cover shadow-card',
                isPlaying ? 'art-spinning' : 'art-spinning paused'
              )}
              style={{ animationDuration: '20s' }}
            />
            {isLoading || isBuffering ? (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/40">
                <div className="w-4 h-4 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : null}
          </div>
          <div className="min-w-0">
            <div className="text-white font-semibold text-sm truncate">{currentSong.title}</div>
            <div className="text-white/50 text-xs truncate">{currentSong.artist}</div>
          </div>
          <button
            onClick={() => currentSong && toggleLike(currentSong)}
            className={clsx('btn-icon w-8 h-8 flex-shrink-0', liked ? 'text-red-400' : 'text-white/40')}
          >
            <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
          </button>
          <button 
            onClick={() => currentSong && setSongToAdd(currentSong)} 
            className="btn-icon w-8 h-8 flex-shrink-0 text-white/40 hover:text-white"
          >
            <Plus size={16} />
          </button>
        </div>

        {/* Main Controls */}
        <div className="flex items-center gap-3 flex-shrink-0">
          <button
            onClick={toggleShuffle}
            className={clsx('btn-icon w-8 h-8', shuffle ? 'text-brand-400' : 'text-white/40')}
            title="Shuffle"
          >
            <Shuffle size={16} />
          </button>
          <button onClick={playPrev} className="btn-icon w-9 h-9 text-white/70">
            <SkipBack size={20} />
          </button>
          <button
            onClick={togglePlay}
            className="w-12 h-12 rounded-full flex items-center justify-center bg-white text-surface-0 hover:scale-105 active:scale-95 transition-all shadow-glow-sm"
          >
            {isPlaying ? <Pause size={22} /> : <Play size={22} className="translate-x-0.5" />}
          </button>
          <button onClick={playNext} className="btn-icon w-9 h-9 text-white/70">
            <SkipForward size={20} />
          </button>
          <button
            onClick={cycleRepeat}
            className={clsx('btn-icon w-8 h-8', repeat !== 'off' ? 'text-brand-400' : 'text-white/40')}
            title={`Repeat: ${repeat}`}
          >
            {repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 flex-1 justify-end min-w-0">
          {/* Time */}
          <span className="text-white/30 text-xs hidden lg:block">
            {formatTime(displayTime)} / {formatTime(duration)}
          </span>

          {/* Volume */}
          <div
            className="relative hidden md:flex items-center gap-2"
            onMouseEnter={() => setShowVolumeSlider(true)}
            onMouseLeave={() => setShowVolumeSlider(false)}
          >
            <button onClick={toggleMute} className="btn-icon w-8 h-8 text-white/60">
              {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <AnimatePresence>
              {showVolumeSlider && (
                <motion.div
                  initial={{ width: 0, opacity: 0 }}
                  animate={{ width: 80, opacity: 1 }}
                  exit={{ width: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div
                    className="h-6 flex items-center cursor-pointer group touch-none"
                    onPointerDown={(e) => handlePointerDown(e, 'volume')}
                    onPointerMove={(e) => handlePointerMove(e, 'volume')}
                    onPointerUp={(e) => handlePointerUp(e, 'volume')}
                  >
                    <div ref={volumeRef} className="w-20 bg-white/20 h-1.5 rounded-full relative overflow-visible">
                      <div className="absolute top-0 left-0 bottom-0 bg-brand-400 group-hover:bg-brand-300 transition-colors" style={{ width: `${(isMuted ? 0 : volume) * 100}%` }} />
                      {/* Thumb */}
                      <div
                        className={clsx(
                          "absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-sm transition-opacity",
                          isDraggingVolume ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                        )}
                        style={{ left: `calc(${(isMuted ? 0 : volume) * 100}% - 5px)` }}
                      />
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Download */}
          <button
            onClick={handleDownload}
            disabled={isDownloading || isDownloaded}
            className={clsx(
              'btn-icon w-8 h-8',
              isDownloaded ? 'text-green-400 cursor-default' : isDownloading ? 'text-brand-400 animate-pulse' : 'text-white/40'
            )}
            title={isDownloaded ? 'Downloaded' : 'Download'}
          >
            {isDownloaded ? <CheckCircle2 size={16} /> : <Download size={16} />}
          </button>

          {/* Lyrics */}
          <button
            onClick={toggleLyrics}
            className={clsx('btn-icon w-8 h-8', showLyrics ? 'text-brand-400' : 'text-white/40')}
            title="Lyrics"
          >
            <Mic2 size={16} />
          </button>

          {/* Queue */}
          <button
            onClick={toggleQueue}
            className={clsx('btn-icon w-8 h-8', showQueue ? 'text-brand-400' : 'text-white/40')}
            title="Queue"
          >
            <ListMusic size={16} />
          </button>
        </div>
      </div>
    </motion.div>
  );
}
