import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePlayerStore } from '@/store/playerStore';
import { useTrackerStore } from '@/store/trackerStore';
import { getYouTubeStream } from '@/api/youtube';
import { getDownloadStatus } from '@/api/downloads';
import { Capacitor } from '@capacitor/core';
import { MediaSession } from '@capgo/capacitor-media-session';

export function AudioEngine() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const {
    currentSong, isPlaying, volume, isMuted, currentTime, repeat,
    setIsPlaying, setCurrentTime, setDuration, setIsLoading, setIsBuffering,
    playNext, seek,
  } = usePlayerStore(useShallow(s => ({
    currentSong: s.currentSong,
    isPlaying: s.isPlaying,
    volume: s.volume,
    isMuted: s.isMuted,
    currentTime: s.currentTime,
    repeat: s.repeat,
    setIsPlaying: s.setIsPlaying,
    setCurrentTime: s.setCurrentTime,
    setDuration: s.setDuration,
    setIsLoading: s.setIsLoading,
    setIsBuffering: s.setIsBuffering,
    playNext: s.playNext,
    seek: s.seek,
  })));
  const logPlay = useTrackerStore(s => s.logPlay);

  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const retryCountRef = useRef(0);

  // Tracking
  const listenTimeRef = useRef(0);
  const lastSongRef = useRef(currentSong);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isPlaying && currentSong) {
      interval = setInterval(() => {
        listenTimeRef.current += 1;
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isPlaying, currentSong]);

  useEffect(() => {
    if (lastSongRef.current && lastSongRef.current.id !== currentSong?.id) {
      if (listenTimeRef.current > 0) {
        logPlay({
          songId: lastSongRef.current.id,
          title: lastSongRef.current.title,
          artist: lastSongRef.current.artist,
          albumArt: lastSongRef.current.albumArt,
          listenDuration: listenTimeRef.current,
          source: lastSongRef.current.source,
        });
        listenTimeRef.current = 0;
      }
    }
    lastSongRef.current = currentSong;
    
    // Also handle unmount
    return () => {
      // We don't want to log on every re-render cleanup, so we skip the unmount log for simplicity, 
      // or we just trust the song change. We can skip unmount to avoid duplicate logs in React StrictMode.
    };
  }, [currentSong?.id, logPlay]);

  // Resolve stream URL when song changes
  useEffect(() => {
    // Immediately stop the old song from playing while we resolve the new URL
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }

    if (!currentSong) return;
    setIsLoading(true);
    setResolvedUrl(null);
    retryCountRef.current = 0; // reset retry counter on new song

    const resolve = async () => {
      try {
        // Check if downloaded locally first
        try {
          const status = await getDownloadStatus(currentSong.id);
          if (status.downloaded && status.download) {
            const filename = status.download.file_path ? status.download.file_path.split(/[\\/]/).pop() : `${currentSong.id}.m4a`;
            setResolvedUrl(`/files/${filename}`);
            return;
          }
        } catch (downloadErr) {
          console.warn('Failed to check download status, falling back to stream', downloadErr);
        }

        // JioSaavn has direct stream URL
        if (currentSong.source === 'jiosaavn') {
          if (currentSong.streamUrl) {
            setResolvedUrl(currentSong.streamUrl);
            return;
          } else {
            const res = await fetch(`/api/jiosaavn/song/${currentSong.id}`);
            const data = await res.json();
            if (data.streamUrl) {
              setResolvedUrl(data.streamUrl);
              return;
            }
          }
        }

        // YouTube: resolve through backend (which handles caching + format selection)
        if (currentSong.source === 'youtube') {
          try {
            const streamData = await getYouTubeStream(currentSong.id);
            setResolvedUrl(streamData.streamUrl);
            return;
          } catch (ytErr: any) {
            if (ytErr.response?.status === 404) {
              alert(`Cannot play "${currentSong.title}".\n\nYouTube has recently blocked native stream extraction, and the JioSaavn fallback has been disabled as requested. (Playback may still work on the Windows PC version).`);
            }
            throw ytErr;
          }
        }

        console.warn('No stream URL available for:', currentSong.id);
      } catch (err) {
        console.error('Stream URL resolution failed:', err);
        setIsLoading(false);
      }
    };

    resolve();
  }, [currentSong?.id]);

  // Load audio when URL resolved
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !resolvedUrl) return;

    audio.src = resolvedUrl;
    audio.load();

    // Play as soon as the browser has enough data — avoids the race between
    // load() and play() which can cause autoplay to silently fail.
    const onCanPlay = () => {
      if (usePlayerStore.getState().isPlaying) {
        audio.play().catch(err => {
          console.warn('Autoplay blocked:', err);
          setIsPlaying(false);
        });
      }
      audio.removeEventListener('canplay', onCanPlay);
    };
    audio.addEventListener('canplay', onCanPlay);

    return () => {
      audio.removeEventListener('canplay', onCanPlay);
    };
  }, [resolvedUrl]);

  // Play/pause control — only call play() if audio is already buffered.
  // For new song loads, the 'canplay' listener above handles starting playback
  // so we don't race against load() and corrupt isPlaying on AbortError.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !resolvedUrl) return;

    if (isPlaying) {
      // readyState >= 2 (HAVE_CURRENT_DATA) means the browser has data to play.
      // If not ready yet, the canplay listener will fire and start playback.
      if (audio.readyState >= 2) {
        audio.play().catch(e => console.error('Play error', e));
      }
    } else {
      audio.pause();
    }

    try {
      if (currentSong) {
        if (Capacitor.isNativePlatform()) {
          MediaSession.setPlaybackState({ playbackState: isPlaying ? 'playing' : 'paused' });
          MediaSession.setPositionState({
            duration: audio.duration || 0,
            playbackRate: audio.playbackRate || 1,
            position: audio.currentTime || 0
          });
        } else if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
          navigator.mediaSession.setPositionState?.({
            duration: audio.duration || 0,
            playbackRate: audio.playbackRate || 1,
            position: audio.currentTime || 0
          });
        }
      }
    } catch (e) {
      console.error('MediaSession state error', e);
    }
  }, [isPlaying, resolvedUrl]);

  // Volume
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume));
  }, [volume, isMuted]);

  // Seek from store
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !resolvedUrl) return;
    if (Math.abs(audio.currentTime - currentTime) > 1.5) {
      audio.currentTime = currentTime;
      
      try {
        if (Capacitor.isNativePlatform()) {
          MediaSession.setPositionState({
            duration: audio.duration || 0,
            playbackRate: audio.playbackRate || 1,
            position: audio.currentTime || 0
          });
        } else if ('mediaSession' in navigator) {
          navigator.mediaSession.setPositionState?.({
            duration: audio.duration || 0,
            playbackRate: audio.playbackRate || 1,
            position: audio.currentTime || 0
          });
        }
      } catch(e) {}
    }
  }, [currentTime]);

  // MediaSession API
  useEffect(() => {
    if (!currentSong) return;

    const handleSeek = (details: any) => {
      const time = details.seekTime || details.seekOffset;
      if (time !== undefined && time !== null) {
        setCurrentTime(time);
      }
    };

    try {
      if (Capacitor.isNativePlatform()) {
        MediaSession.setMetadata({
          title: currentSong.title,
          artist: currentSong.artist || 'Unknown',
          album: currentSong.album || 'Unknown',
          artwork: currentSong.albumArt ? [{ src: currentSong.albumArt, sizes: '512x512', type: 'image/jpeg' }] : [],
        });
        
        MediaSession.setActionHandler({ action: 'play' }, () => setIsPlaying(true));
        MediaSession.setActionHandler({ action: 'pause' }, () => setIsPlaying(false));
        MediaSession.setActionHandler({ action: 'nexttrack' }, playNext);
        MediaSession.setActionHandler({ action: 'previoustrack' }, () => usePlayerStore.getState().playPrev());
        MediaSession.setActionHandler({ action: 'seekto' }, handleSeek);
      } else if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentSong.title,
          artist: currentSong.artist,
          album: currentSong.album,
          artwork: currentSong.albumArt ? [{ src: currentSong.albumArt, sizes: '512x512', type: 'image/jpeg' }] : [],
        });
        navigator.mediaSession.setActionHandler('play', () => setIsPlaying(true));
        navigator.mediaSession.setActionHandler('pause', () => setIsPlaying(false));
        navigator.mediaSession.setActionHandler('nexttrack', playNext);
        navigator.mediaSession.setActionHandler('previoustrack', () => usePlayerStore.getState().playPrev());
        navigator.mediaSession.setActionHandler('seekto', handleSeek);
      }
    } catch (e) {
      console.error('MediaSession metadata error', e);
    }
  }, [currentSong]);

  const onTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (audio) setCurrentTime(audio.currentTime);
  }, []);

  const onLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      setDuration(audio.duration);
      setIsLoading(false);
      
      try {
        if (Capacitor.isNativePlatform()) {
          MediaSession.setPositionState({
            duration: audio.duration || 0,
            playbackRate: audio.playbackRate || 1,
            position: audio.currentTime || 0
          });
        } else if ('mediaSession' in navigator) {
          navigator.mediaSession.setPositionState?.({
            duration: audio.duration || 0,
            playbackRate: audio.playbackRate || 1,
            position: audio.currentTime || 0
          });
        }
      } catch(e) {}
    }
  }, []);

  const onEnded = useCallback(() => {
    if (repeat === 'one') {
      const audio = audioRef.current;
      if (audio) { audio.currentTime = 0; audio.play(); }
    } else {
      playNext();
    }
  }, [repeat, playNext]);

  const onWaiting = useCallback(() => setIsBuffering(true), []);
  const onCanPlay = useCallback(() => { setIsBuffering(false); setIsLoading(false); }, []);
  
  // On error: for YouTube songs, retry with a fresh stream URL (handles expired signed URLs)
  const onError = useCallback(() => {
    const song = usePlayerStore.getState().currentSong;
    if (song?.source === 'youtube' && retryCountRef.current < 2) {
      retryCountRef.current += 1;
      console.warn(`YouTube stream error — retrying (attempt ${retryCountRef.current})...`);
      setIsLoading(true);
      setResolvedUrl(null);
      // Bust the backend cache by appending a cache-buster, then re-fetch
      getYouTubeStream(song.id, true).then(data => {
        setResolvedUrl(data.streamUrl);
      }).catch(() => {
        setIsLoading(false);
        setIsBuffering(false);
      });
    } else {
      setIsLoading(false);
      setIsBuffering(false);
    }
  }, []);

  return (
    <audio
      ref={audioRef}
      onTimeUpdate={onTimeUpdate}
      onLoadedMetadata={onLoadedMetadata}
      onEnded={onEnded}
      onWaiting={onWaiting}
      onCanPlay={onCanPlay}
      onError={onError}
    />
  );
}
