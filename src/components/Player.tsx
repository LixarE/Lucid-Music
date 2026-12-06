import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX,
  Shuffle, Repeat, Repeat1, Heart, Download, ListMusic,
  Mic2, ChevronDown, Plus, CheckCircle2, X, Trash2, Info, Timer, History, Loader2
} from 'lucide-react';
import { MobileCredits } from './MobileCredits';
import { MarqueeText } from './MarqueeText';
import { SleepTimerModal } from './SleepTimerModal';
import { useTimerStore, formatTimerBadge, formatTimerDisplay } from '@/store/timerStore';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useDownloadStore } from '@/store/downloadStore';
import { getLyrics, type Lyrics } from '@/api/lyrics';
import { clsx } from 'clsx';
import { decodeHtml } from '@/utils/text';
import { FALLBACK_ART } from '@/lib/imageUtils';

function formatTime(s: number) {
  if (!isFinite(s) || isNaN(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

const MobileQueue = () => {
  const { queue, queueIndex, shuffle, shuffledQueue, playAtIndex, removeFromQueue, clearQueue, currentSong } = usePlayerStore();
  const displayQueue = shuffle ? shuffledQueue : queue;
  const [showPrevious, setShowPrevious] = useState(false);

  if (displayQueue.length === 0 && !currentSong) return null;

  const currentIdx = Math.max(0, queueIndex);
  const currentItem = displayQueue[currentIdx] || currentSong;
  const previousSongs = currentIdx > 0 ? displayQueue.slice(0, currentIdx) : [];
  const upcomingSongs = displayQueue.slice(currentIdx + 1);

  return (
    <div className="px-6 pb-12 pt-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <ListMusic size={20} className="text-brand-400" />
          <h3 className="font-bold text-white text-lg">Queue</h3>
          <span className="text-xs text-white/40 font-normal">
            ({upcomingSongs.length} upcoming)
          </span>
        </div>
        <button
          onClick={clearQueue}
          className="btn-icon text-white/40 hover:text-white flex items-center gap-1 px-2 py-1 rounded-lg text-xs hover:bg-white/5 transition-colors"
          title="Clear queue (keeps currently playing song)"
        >
          <Trash2 size={15} />
          <span>Clear</span>
        </button>
      </div>

      {/* Previous songs (collapsible) */}
      {previousSongs.length > 0 && (
        <div className="mb-4">
          <button
            onClick={() => setShowPrevious(!showPrevious)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/8 text-xs text-white/60 font-medium transition-all"
          >
            <div className="flex items-center gap-2">
              <History size={14} className="text-white/40" />
              <span>Previous Songs ({previousSongs.length})</span>
            </div>
            <ChevronDown size={16} className={clsx('transition-transform duration-200', showPrevious && 'rotate-180')} />
          </button>
          <AnimatePresence>
            {showPrevious && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden space-y-1.5 pt-2"
              >
                {previousSongs.map((song, i) => (
                  <div
                    key={`prev-${song.id}-${i}`}
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/8 text-white/50 hover:text-white cursor-pointer transition-colors"
                    onClick={() => playAtIndex(i)}
                  >
                    <img src={song.albumArt || FALLBACK_ART} alt={song.title} className="w-9 h-9 rounded-lg object-cover opacity-60 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium truncate">{decodeHtml(song.title)}</div>
                      <div className="text-[11px] text-white/40 truncate">{decodeHtml(song.artist)}</div>
                    </div>
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Currently Playing song */}
      {currentItem && (
        <div className="mb-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-brand-400 mb-2 block">
            Now Playing
          </span>
          <div className="flex items-center gap-3 p-3 rounded-xl bg-brand-500/15 border border-brand-500/30">
            <div className="relative flex-shrink-0">
              <img src={currentItem.albumArt || FALLBACK_ART} alt={currentItem.title} className="w-12 h-12 rounded-lg object-cover" />
              <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/40">
                <div className="flex gap-0.5 items-end">
                  {[1, 2, 3].map(i => (
                    <div key={i} className="w-0.5 bg-brand-400 animate-bounce rounded-full" style={{ height: `${6 + i * 3}px`, animationDelay: `${i * 0.15}s` }} />
                  ))}
                </div>
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-brand-300 truncate">{decodeHtml(currentItem.title)}</div>
              <div className="text-xs text-white/60 truncate">{decodeHtml(currentItem.artist)}</div>
            </div>
          </div>
        </div>
      )}

      {/* Next in Queue */}
      <div>
        <span className="text-[11px] font-bold uppercase tracking-wider text-white/40 mb-2 block">
          Next in Queue
        </span>
        {upcomingSongs.length === 0 ? (
          <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 text-center text-xs text-white/40">
            No upcoming songs in queue
          </div>
        ) : (
          <div className="space-y-1.5">
            {upcomingSongs.map((song, i) => {
              const actualIdx = currentIdx + 1 + i;
              return (
                <div
                  key={`${song.id}-${actualIdx}`}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 cursor-pointer transition-colors"
                  onClick={() => playAtIndex(actualIdx)}
                >
                  <img src={song.albumArt || FALLBACK_ART} alt={song.title} className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-white truncate">{decodeHtml(song.title)}</div>
                    <div className="text-xs text-white/50 truncate">{decodeHtml(song.artist)}</div>
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); removeFromQueue(actualIdx); }}
                    className="p-2 text-white/30 hover:text-red-400 active:scale-95 transition-all"
                    aria-label="Remove from queue"
                  >
                    <X size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const MobileLyrics = ({ currentSong, currentTime }: { currentSong: any, currentTime: number }) => {
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeLine, setActiveLine] = useState(-1);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentSong) return;
    setLyrics(null);
    setLoading(true);
    getLyrics(currentSong.title, currentSong.artist, currentSong.album, currentSong.duration)
      .then(data => { setLyrics(data); setLoading(false); })
      .catch(() => setLoading(false));
  }, [currentSong.id]);

  useEffect(() => {
    if (!lyrics?.lines?.length) return;
    const idx = lyrics.lines.reduce((best, line, i) => line.time <= currentTime ? i : best, -1);
    if (idx !== activeLine) {
      setActiveLine(idx);
      const el = lineRefs.current[idx];
      const container = containerRef.current;
      if (el && container && container.clientHeight > 0) {
        const containerRect = container.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const targetScrollTop = container.scrollTop + (elRect.top - containerRect.top) - (container.clientHeight / 2) + (el.clientHeight / 2);
        container.scrollTo({
          top: targetScrollTop,
          behavior: 'smooth'
        });
      }
    }
  }, [currentTime, lyrics]);

  return (
    <div className="relative w-full h-full flex flex-col rounded-3xl overflow-hidden shadow-2xl bg-surface-0/50">
      <div 
        className="absolute inset-0 bg-cover bg-center opacity-70 blur-md scale-110" 
        style={{ backgroundImage: `url("${currentSong.albumArt || FALLBACK_ART}")` }} 
      />
      <div className="absolute inset-0 bg-black/40" />

      {/* Loading / Empty States */}
      {(loading || (!loading && (!lyrics || (!lyrics.lines.length && !lyrics.plainLyrics && !lyrics.instrumental))) || (!loading && lyrics?.instrumental)) && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center">
          {loading && <div className="text-white/90 text-sm font-medium drop-shadow-md">Loading lyrics...</div>}
          {!loading && (!lyrics || (!lyrics.lines.length && !lyrics.plainLyrics && !lyrics.instrumental)) && <div className="text-white/90 text-sm font-medium drop-shadow-md">No lyrics found for this track.</div>}
          {!loading && lyrics?.instrumental && <div className="text-white/90 text-sm font-medium drop-shadow-md">🎵 Instrumental</div>}
        </div>
      )}

      {/* Lyrics Content */}
      <div ref={containerRef} className="relative z-10 flex-1 overflow-y-auto p-6 space-y-4 no-scrollbar no-scrollbar mask-image-y">
        {!loading && lyrics && lyrics.lines.length > 0 && (
          <div className="py-[50%] space-y-6">
            {lyrics.lines.map((line, idx) => (
              <div
                key={idx}
                ref={el => { if (el) lineRefs.current[idx] = el; }}
                onClick={() => usePlayerStore.getState().seek(line.time)}
                className={clsx(
                  'text-center transition-all duration-300 font-bold cursor-pointer',
                  idx === activeLine ? 'text-white text-2xl scale-105 drop-shadow-lg' : 'text-white/60 text-lg blur-[0.5px]'
                )}
              >
                {line.text}
              </div>
            ))}
          </div>
        )}
        
        {!loading && lyrics && !lyrics.lines.length && lyrics.plainLyrics && (
          <div className="py-6 h-full flex items-center">
            <pre className="text-white/80 text-base text-center whitespace-pre-wrap font-sans leading-relaxed font-semibold drop-shadow-md w-full">
              {lyrics.plainLyrics}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};

export function Player() {
  const {
    currentSong, isPlaying, currentTime, duration, volume, isMuted,
    shuffle, repeat, isLoading, isBuffering,
    togglePlay, playNext, playPrev, seek, setVolume, toggleMute,
    toggleShuffle, cycleRepeat, toggleLyrics, toggleQueue, showLyrics, showQueue, setSongToAdd,
    toggleCredits, showCredits, toggleInlineCredits, showInlineCredits, showFullPlayer, setShowFullPlayer
  } = usePlayerStore();

  const { toggleLike, isLiked } = useLibraryStore();
  const {
    downloadedIds,
    isDownloading: isStoreDownloading,
    currentSong: downloadingSong,
    queue: downloadQueue,
    progress: downloadProgress,
    addToQueue: addDownloadQueue,
  } = useDownloadStore();

  const isCurrentDownloaded = currentSong ? downloadedIds.has(currentSong.id) : false;
  const isCurrentActiveDownloading = currentSong ? (isStoreDownloading && downloadingSong?.id === currentSong.id) : false;
  const isCurrentInDownloadQueue = currentSong ? downloadQueue.some(s => s.id === currentSong.id) : false;

  const handleDownload = () => {
    if (!currentSong || isCurrentDownloaded || isCurrentActiveDownloading || isCurrentInDownloadQueue) return;
    addDownloadQueue(currentSong);
  };

  const [showVolumeSlider, setShowVolumeSlider] = useState(false);

  const progressRef = useRef<HTMLDivElement>(null);
  const fullProgressRef = useRef<HTMLDivElement>(null);
  const volumeRef = useRef<HTMLDivElement>(null);

  const liked = currentSong ? isLiked(currentSong.id) : false;
  const {
    isActive: isTimerActive,
    remainingSeconds: timerRemaining,
    stopAtEndOfTrack,
    setShowTimerModal,
  } = useTimerStore();

  const [isDraggingProgress, setIsDraggingProgress] = useState(false);
  const [dragProgressRatio, setDragProgressRatio] = useState(0);
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, type: 'progress' | 'volume' | 'fullprogress') => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const ref = type === 'volume' ? volumeRef : type === 'fullprogress' ? fullProgressRef : progressRef;
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;

    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

    if (type === 'progress' || type === 'fullprogress') {
      setIsDraggingProgress(true);
      setDragProgressRatio(ratio);
    } else {
      setIsDraggingVolume(true);
      setVolume(ratio);
    }
  }, [setVolume]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>, type: 'progress' | 'volume' | 'fullprogress') => {
    if ((type === 'progress' || type === 'fullprogress') && !isDraggingProgress) return;
    if (type === 'volume' && !isDraggingVolume) return;

    const ref = type === 'volume' ? volumeRef : type === 'fullprogress' ? fullProgressRef : progressRef;
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;

    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

    if (type === 'progress' || type === 'fullprogress') {
      setDragProgressRatio(ratio);
    } else {
      setVolume(ratio);
    }
  }, [isDraggingProgress, isDraggingVolume, setVolume]);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>, type: 'progress' | 'volume' | 'fullprogress') => {
    e.currentTarget.releasePointerCapture(e.pointerId);

    if ((type === 'progress' || type === 'fullprogress') && isDraggingProgress) {
      setIsDraggingProgress(false);
      if (duration) seek(dragProgressRatio * duration);
    } else if (type === 'volume' && isDraggingVolume) {
      setIsDraggingVolume(false);
    }
  }, [isDraggingProgress, isDraggingVolume, dragProgressRatio, duration, seek]);



  useEffect(() => {
    if (showFullPlayer) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [showFullPlayer]);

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
    <>
      {/* ─────────────────────────────────────────────────────────── */}
      {/* DESKTOP PLAYER — hidden on mobile, untouched               */}
      {/* ─────────────────────────────────────────────────────────── */}
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="glass-player relative hidden lg:block"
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
                src={currentSong.albumArt || FALLBACK_ART}
                alt={currentSong.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  const step = target.dataset.triedFallback || '0';
                  if (step === '0' && currentSong?.id && !target.src.includes('i.ytimg.com')) {
                    target.dataset.triedFallback = '1';
                    target.src = `https://i.ytimg.com/vi/${currentSong.id}/hqdefault.jpg`;
                  } else if (step === '1' && currentSong?.id && !target.src.includes('image-proxy')) {
                    target.dataset.triedFallback = '2';
                    target.src = `http://localhost:3001/api/ytmusic/image-proxy?url=${encodeURIComponent(currentSong.albumArt || '')}&id=${currentSong.id}`;
                  } else {
                    target.dataset.triedFallback = '3';
                    target.src = FALLBACK_ART;
                  }
                }}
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
            <div className="min-w-0 max-w-[200px] xl:max-w-[280px]">
              <MarqueeText text={currentSong.title} className="text-white font-semibold text-sm" />
              <MarqueeText text={currentSong.artist} className="text-white/50 text-xs mt-0.5" />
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
              disabled={isCurrentDownloaded || isCurrentActiveDownloading || isCurrentInDownloadQueue}
              className={clsx(
                'btn-icon w-8 h-8 relative',
                isCurrentDownloaded
                  ? 'text-green-400 cursor-default'
                  : isCurrentActiveDownloading
                  ? 'text-brand-400'
                  : isCurrentInDownloadQueue
                  ? 'text-brand-300'
                  : 'text-white/40 hover:text-white'
              )}
              title={
                isCurrentDownloaded
                  ? 'Downloaded'
                  : isCurrentActiveDownloading
                  ? `Downloading (${Math.round(downloadProgress)}%)`
                  : isCurrentInDownloadQueue
                  ? 'Queued for download'
                  : 'Download'
              }
            >
              {isCurrentDownloaded ? (
                <CheckCircle2 size={16} />
              ) : isCurrentActiveDownloading ? (
                <Loader2 size={16} className="animate-spin text-brand-400" />
              ) : (
                <Download size={16} />
              )}
            </button>

            {/* Lyrics */}
            <button
              onClick={() => {
                toggleLyrics();
                if (!showLyrics && showQueue) toggleQueue();
              }}
              className={clsx('btn-icon w-8 h-8', showLyrics ? 'text-brand-400' : 'text-white/40')}
              title="Lyrics"
            >
              <Mic2 size={16} />
            </button>

            {/* Queue */}
            <button
              onClick={() => {
                toggleQueue();
                if (!showQueue && showLyrics) toggleLyrics();
              }}
              className={clsx('btn-icon w-8 h-8', showQueue ? 'text-brand-400' : 'text-white/40')}
              title="Queue"
            >
              <ListMusic size={16} />
            </button>

            {/* Sleep Timer */}
            <button
              onClick={() => setShowTimerModal(true)}
              className={clsx('btn-icon w-8 h-8 relative', isTimerActive ? 'text-brand-400' : 'text-white/40')}
              title={isTimerActive ? `Timer: ${formatTimerDisplay(timerRemaining, stopAtEndOfTrack)}` : "Sleep Timer"}
            >
              <Timer size={16} />
              {isTimerActive && (
                <span className="absolute -top-1 -right-1 bg-brand-500 text-black text-[7px] font-black px-1 rounded-full leading-none shadow">
                  {formatTimerBadge(timerRemaining, stopAtEndOfTrack)}
                </span>
              )}
            </button>

            {/* Credits */}
            <button
              onClick={() => toggleCredits()}
              className={clsx('btn-icon w-8 h-8', showCredits ? 'text-brand-400' : 'text-white/40')}
              title="Song Credits"
            >
              <Info size={16} />
            </button>
          </div>
        </div>
      </motion.div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* MOBILE MINI PLAYER — visible only on mobile               */}
      {/* ─────────────────────────────────────────────────────────── */}
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="glass-player relative lg:hidden"
        style={{ height: 'var(--player-height)' }}
      >
        {/* Ambient album art background */}
        {currentSong.albumArt && (
          <div
            className="absolute inset-0 opacity-15 bg-cover bg-center"
            style={{ backgroundImage: `url(${currentSong.albumArt})`, filter: 'blur(40px)' }}
          />
        )}

        {/* Thin progress bar at top */}
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-white/10 z-10">
          <div
            className="h-full bg-gradient-to-r from-brand-400 to-purple-500 transition-all duration-300"
            style={{ width: `${displayProgress}%` }}
          />
        </div>

        {/* Mini player content */}
        <div className="relative z-10 flex items-center gap-3 px-4 h-full">
          {/* LEFT: Album Art + Title — entire left area opens full player */}
          <button
            className="flex items-center gap-3 flex-1 min-w-0 text-left"
            onClick={() => setShowFullPlayer(true)}
            aria-label="Open full player"
          >
            <div className="relative flex-shrink-0">
              <img
                src={currentSong.albumArt || FALLBACK_ART}
                alt={currentSong.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  const step = target.dataset.triedFallback || '0';
                  if (step === '0' && currentSong?.id && !target.src.includes('i.ytimg.com')) {
                    target.dataset.triedFallback = '1';
                    target.src = `https://i.ytimg.com/vi/${currentSong.id}/hqdefault.jpg`;
                  } else if (step === '1' && currentSong?.id && !target.src.includes('image-proxy')) {
                    target.dataset.triedFallback = '2';
                    target.src = `http://localhost:3001/api/ytmusic/image-proxy?url=${encodeURIComponent(currentSong.albumArt || '')}&id=${currentSong.id}`;
                  } else {
                    target.dataset.triedFallback = '3';
                    target.src = FALLBACK_ART;
                  }
                }}
                className={clsx(
                  'w-12 h-12 rounded-xl object-cover shadow-lg',
                  isPlaying ? 'art-spinning' : 'art-spinning paused'
                )}
                style={{ animationDuration: '20s' }}
              />
              {(isLoading || isBuffering) && (
                <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/50">
                  <div className="w-4 h-4 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0 overflow-hidden">
              <MarqueeText text={currentSong.title} className="text-white font-semibold text-sm leading-tight" />
              <MarqueeText text={currentSong.artist} className="text-white/50 text-xs mt-0.5" />
            </div>
          </button>

          {/* RIGHT: Action buttons — these do NOT open full player */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Previous */}
            <button
              onClick={playPrev}
              className="mobile-icon-btn text-white/70"
              aria-label="Previous"
            >
              <SkipBack size={20} />
            </button>

            {/* Play/Pause */}
            <button
              onClick={togglePlay}
              className="w-11 h-11 rounded-full flex items-center justify-center bg-white text-surface-0 active:scale-90 transition-transform shadow-glow-sm flex-shrink-0"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause size={20} /> : <Play size={20} className="translate-x-0.5" />}
            </button>

            {/* Next */}
            <button
              onClick={playNext}
              className="mobile-icon-btn text-white/70"
              aria-label="Next"
            >
              <SkipForward size={20} />
            </button>

            {/* Like */}
            <button
              onClick={() => currentSong && toggleLike(currentSong)}
              className={clsx('mobile-icon-btn', liked ? 'text-red-400' : 'text-white/50')}
              aria-label="Like"
            >
              <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>
      </motion.div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* MOBILE FULL SCREEN PLAYER — slide-up sheet                */}
      {/* ─────────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showFullPlayer && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'tween', ease: 'easeOut', duration: 0.3 }}
            className="fixed inset-0 z-[200] lg:hidden overflow-y-auto overscroll-none bg-black no-scrollbar"
          >
            {/* Ambient glow from album art - fixed to background */}
            {currentSong.albumArt && (
              <div
                className="fixed inset-0 opacity-20 bg-cover bg-top pointer-events-none"
                style={{ backgroundImage: `url(${currentSong.albumArt})`, filter: 'blur(80px)', transform: 'scale(1.1)' }}
              />
            )}

            <div className="relative z-10 flex flex-col min-h-[100dvh] safe-area-insets pb-12">
              {/* Header: drag handle + close */}
              <div className="flex items-center justify-between px-6 pt-4 pb-2">
                <button
                  onClick={() => setShowFullPlayer(false)}
                  className="w-10 h-10 flex items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20 transition-colors"
                  aria-label="Close player"
                >
                  <ChevronDown size={22} />
                </button>
                <div className="flex flex-col items-center">
                  <div className="w-10 h-1 rounded-full bg-white/20 mb-1" />
                  <span className="text-white/40 text-xs font-medium uppercase tracking-widest">Now Playing</span>
                </div>
                <button
                  onClick={() => currentSong && setSongToAdd(currentSong)}
                  className="w-10 h-10 flex items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20 transition-colors"
                  aria-label="Add to playlist"
                >
                  <Plus size={20} />
                </button>
              </div>

              {/* Album Art / Lyrics */}
              <div className="flex-1 flex flex-col items-center justify-center px-6 py-6 min-h-[50vh]">
                <AnimatePresence mode="wait">
                  {showLyrics ? (
                    <motion.div
                      key="lyrics"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="w-full max-w-xs aspect-square"
                    >
                      <MobileLyrics currentSong={currentSong} currentTime={currentTime} />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="art"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: isPlaying ? 1 : 0.90 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={{ duration: 0.4, ease: 'easeOut' }}
                      className="w-full max-w-xs aspect-square"
                    >
                      <img
                        src={currentSong.albumArt || FALLBACK_ART}
                        alt={currentSong.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          const step = target.dataset.triedFallback || '0';
                          if (step === '0' && currentSong?.id && !target.src.includes('i.ytimg.com')) {
                            target.dataset.triedFallback = '1';
                            target.src = `https://i.ytimg.com/vi/${currentSong.id}/hqdefault.jpg`;
                          } else if (step === '1' && currentSong?.id && !target.src.includes('image-proxy')) {
                            target.dataset.triedFallback = '2';
                            target.src = `http://localhost:3001/api/ytmusic/image-proxy?url=${encodeURIComponent(currentSong.albumArt || '')}&id=${currentSong.id}`;
                          } else {
                            target.dataset.triedFallback = '3';
                            target.src = FALLBACK_ART;
                          }
                        }}
                        className="w-full h-full rounded-3xl object-cover shadow-2xl"
                        style={{
                          boxShadow: '0 20px 80px rgba(0,0,0,0.8), 0 0 40px rgba(61,94,255,0.2)',
                        }}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Song Info + Like */}
              <div className="px-8 pb-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0 overflow-hidden">
                    <MarqueeText text={currentSong.title} className="text-white font-bold text-2xl leading-tight" speed={32} />
                    <MarqueeText text={currentSong.artist} className="text-white/50 text-base mt-1" speed={28} />
                  </div>
                  <button
                    onClick={() => currentSong && toggleLike(currentSong)}
                    className={clsx(
                      'w-12 h-12 flex items-center justify-center rounded-full flex-shrink-0 mt-1 active:scale-90 transition-transform',
                      liked ? 'bg-red-500/20 text-red-400' : 'bg-white/10 text-white/50'
                    )}
                    aria-label="Like"
                  >
                    <Heart size={22} fill={liked ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="px-8 pb-2">
                <div
                  className="relative h-11 flex items-center cursor-pointer touch-none"
                  onPointerDown={(e) => handlePointerDown(e, 'fullprogress')}
                  onPointerMove={(e) => handlePointerMove(e, 'fullprogress')}
                  onPointerUp={(e) => handlePointerUp(e, 'fullprogress')}
                >
                  <div ref={fullProgressRef} className="w-full h-1.5 bg-white/15 rounded-full relative">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full"
                      style={{
                        width: `${displayProgress}%`,
                        background: 'linear-gradient(90deg, #3d5eff, #7c3aed)',
                      }}
                    />
                    {/* Thumb */}
                    <div
                      className="absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white shadow-lg"
                      style={{ left: `calc(${displayProgress}% - 10px)` }}
                    />
                  </div>
                </div>
                {/* Time */}
                <div className="flex justify-between mt-1">
                  <span className="text-white/40 text-xs">{formatTime(displayTime)}</span>
                  <span className="text-white/40 text-xs">{formatTime(duration)}</span>
                </div>
              </div>

              {/* Main Controls */}
              <div className="px-8 pb-4">
                <div className="flex items-center justify-between">
                  <button
                    onClick={toggleShuffle}
                    className={clsx(
                      'w-12 h-12 flex items-center justify-center rounded-full active:scale-90 transition-transform',
                      shuffle ? 'text-brand-400 bg-brand-500/10' : 'text-white/40'
                    )}
                    aria-label="Shuffle"
                  >
                    <Shuffle size={22} />
                  </button>

                  <button
                    onClick={playPrev}
                    className="w-14 h-14 flex items-center justify-center rounded-full text-white active:scale-90 transition-transform"
                    aria-label="Previous"
                  >
                    <SkipBack size={28} />
                  </button>

                  <button
                    onClick={togglePlay}
                    className="w-18 h-18 rounded-full flex items-center justify-center bg-white text-surface-0 active:scale-90 transition-transform shadow-glow"
                    style={{ width: 72, height: 72 }}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isLoading || isBuffering ? (
                      <div className="w-6 h-6 border-2 border-surface-0 border-t-transparent rounded-full animate-spin" />
                    ) : isPlaying ? (
                      <Pause size={30} />
                    ) : (
                      <Play size={30} className="translate-x-0.5" />
                    )}
                  </button>

                  <button
                    onClick={playNext}
                    className="w-14 h-14 flex items-center justify-center rounded-full text-white active:scale-90 transition-transform"
                    aria-label="Next"
                  >
                    <SkipForward size={28} />
                  </button>

                  <button
                    onClick={cycleRepeat}
                    className={clsx(
                      'w-12 h-12 flex items-center justify-center rounded-full active:scale-90 transition-transform',
                      repeat !== 'off' ? 'text-brand-400 bg-brand-500/10' : 'text-white/40'
                    )}
                    aria-label={`Repeat: ${repeat}`}
                  >
                    {repeat === 'one' ? <Repeat1 size={22} /> : <Repeat size={22} />}
                  </button>
                </div>
              </div>

              {/* Secondary Controls */}
              <div
                className="px-4 sm:px-8 pb-8"
                style={{ paddingBottom: 'max(2rem, calc(env(safe-area-inset-bottom, 0px) + 2rem))' }}
              >
                <div className="flex items-center justify-between bg-white/5 rounded-2xl border border-white/8 py-2.5 px-2 gap-1">
                  {/* Lyrics */}
                  <button
                    onClick={toggleLyrics}
                    className={clsx(
                      'flex flex-col items-center gap-1 py-1 px-0.5 rounded-xl active:scale-90 transition-transform flex-1 min-w-0 text-center',
                      showLyrics ? 'text-brand-400 bg-brand-500/10' : 'text-white/40 hover:bg-white/5'
                    )}
                    aria-label="Lyrics"
                  >
                    <Mic2 size={20} />
                    <span className="text-[10px] font-medium truncate max-w-full">Lyrics</span>
                  </button>

                  {/* Queue */}
                  <button
                    onClick={toggleQueue}
                    className={clsx(
                      'flex flex-col items-center gap-1 py-1 px-0.5 rounded-xl active:scale-90 transition-transform flex-1 min-w-0 text-center',
                      showQueue ? 'text-brand-400 bg-brand-500/10' : 'text-white/40 hover:bg-white/5'
                    )}
                    aria-label="Queue"
                  >
                    <ListMusic size={20} />
                    <span className="text-[10px] font-medium truncate max-w-full">Queue</span>
                  </button>

                  {/* Timer */}
                  <button
                    onClick={() => setShowTimerModal(true)}
                    className={clsx(
                      'flex flex-col items-center gap-1 py-1 px-0.5 rounded-xl active:scale-90 transition-transform flex-1 min-w-0 text-center',
                      isTimerActive ? 'text-brand-400 bg-brand-500/10' : 'text-white/40 hover:bg-white/5'
                    )}
                    aria-label="Sleep Timer"
                  >
                    <div className="relative flex items-center justify-center">
                      <Timer size={20} className={isTimerActive ? 'text-brand-400 animate-pulse' : ''} />
                      {isTimerActive && (
                        <span className="absolute -top-1.5 -right-3.5 bg-brand-500 text-black font-extrabold text-[8px] px-1 py-0.5 rounded-full leading-none shadow min-w-[15px] text-center">
                          {formatTimerBadge(timerRemaining, stopAtEndOfTrack)}
                        </span>
                      )}
                    </div>
                    <span className={clsx(
                      'text-[10px] font-medium truncate max-w-full',
                      isTimerActive && 'text-brand-300 font-bold font-mono tracking-tight'
                    )}>
                      {isTimerActive ? formatTimerDisplay(timerRemaining, stopAtEndOfTrack) : 'Timer'}
                    </span>
                  </button>

                  {/* Download */}
                  <button
                    onClick={handleDownload}
                    disabled={isCurrentDownloaded || isCurrentActiveDownloading || isCurrentInDownloadQueue}
                    className={clsx(
                      'flex flex-col items-center gap-1 py-1 px-0.5 rounded-xl active:scale-90 transition-transform flex-1 min-w-0 text-center',
                      isCurrentDownloaded
                        ? 'text-green-400'
                        : isCurrentActiveDownloading
                        ? 'text-brand-400'
                        : isCurrentInDownloadQueue
                        ? 'text-brand-300'
                        : 'text-white/40 hover:bg-white/5'
                    )}
                    aria-label="Download"
                  >
                    {isCurrentDownloaded ? (
                      <CheckCircle2 size={20} />
                    ) : isCurrentActiveDownloading ? (
                      <Loader2 size={20} className="animate-spin text-brand-400" />
                    ) : (
                      <Download size={20} />
                    )}
                    <span className="text-[10px] font-medium truncate max-w-full">
                      {isCurrentDownloaded
                        ? 'Saved'
                        : isCurrentActiveDownloading
                        ? `${Math.round(downloadProgress)}%`
                        : isCurrentInDownloadQueue
                        ? 'Queued'
                        : 'Download'}
                    </span>
                  </button>

                  {/* Credits */}
                  <button
                    onClick={() => toggleInlineCredits()}
                    className={clsx(
                      'flex flex-col items-center gap-1 py-1 px-0.5 rounded-xl active:scale-90 transition-transform flex-1 min-w-0 text-center',
                      showInlineCredits ? 'text-brand-400 bg-brand-500/10' : 'text-white/40 hover:bg-white/5'
                    )}
                    aria-label="Credits"
                  >
                    <Info size={20} />
                    <span className="text-[10px] font-medium truncate max-w-full">Credits</span>
                  </button>
                </div>
              </div>

              {/* Queue List */}
              <AnimatePresence>
                {showQueue && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <MobileQueue />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Credits Section */}
              <AnimatePresence>
                {showInlineCredits && currentSong && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="overflow-hidden"
                  >
                    <MobileCredits currentSong={currentSong} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <SleepTimerModal />
    </>
  );
}
