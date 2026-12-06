import { useSettingsStore } from '@/store/settingsStore';
import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePlayerStore } from '@/store/playerStore';
import { useTrackerStore } from '@/store/trackerStore';
import { useDownloadStore } from '@/store/downloadStore';
import { getYouTubeStream } from '@/api/youtube';
import { getDownloadStatus } from '@/api/downloads';
import { getLocalSongAudioUrl } from '@/lib/localFS';
import { Capacitor } from '@capacitor/core';
import { MediaSession } from '@capgo/capacitor-media-session';
import { ForegroundService } from '@capawesome-team/capacitor-android-foreground-service';
import { decodeHtml } from '@/utils/text';
import { useTimerStore } from '@/store/timerStore';

const isAndroid = Capacitor.getPlatform() === 'android';

export function AudioEngine() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const {
    currentSong, isPlaying, volume, isMuted, repeat,
    setIsPlaying, setCurrentTime, setDuration, setIsLoading, setIsBuffering,
    playNext, seek, seekTarget,
  } = usePlayerStore(useShallow(s => ({
    currentSong: s.currentSong,
    isPlaying: s.isPlaying,
    volume: s.volume,
    isMuted: s.isMuted,
    repeat: s.repeat,
    setIsPlaying: s.setIsPlaying,
    setCurrentTime: s.setCurrentTime,
    setDuration: s.setDuration,
    setIsLoading: s.setIsLoading,
    setIsBuffering: s.setIsBuffering,
    playNext: s.playNext,
    seek: s.seek,
    seekTarget: s.seekTarget,
  })));
  const logPlay = useTrackerStore(s => s.logPlay);

  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const retryCountRef = useRef(0);

  // Tracking
  const listenTimeRef = useRef(0);
  const lastSongRef = useRef(currentSong);
  const currentSongRef = useRef(currentSong);
  currentSongRef.current = currentSong;
  const playSessionIdRef = useRef<string>(crypto.randomUUID());

  const flushListenTime = useCallback((
    targetSong?: Song | null,
    reason: 'checkpoint' | 'ended' | 'switch' = 'checkpoint'
  ) => {
    const song = targetSong || lastSongRef.current || currentSongRef.current;
    if (song && listenTimeRef.current >= 5) {
      const duration = listenTimeRef.current;
      listenTimeRef.current = 0;
      logPlay({
        songId: song.id,
        title: song.title,
        artist: song.artist,
        albumArt: song.albumArt,
        listenDuration: duration,
        source: song.source || (song.id?.length === 11 ? 'ytmusic' : 'jiosaavn'),
        sessionId: playSessionIdRef.current,
      });

      // Only record skip/play search interaction when a listen actually finishes or switches tracks
      if (reason === 'ended' || reason === 'switch') {
        fetch('http://localhost:3001/api/search/interaction', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            songId: song.id,
            type: duration < 30 ? 'skip' : 'play',
          }),
        }).catch(() => {});
      }
    } else {
      listenTimeRef.current = 0;
    }

    if (reason === 'ended' || reason === 'switch') {
      playSessionIdRef.current = crypto.randomUUID();
    }
  }, [logPlay]);

  // Revoke blob URL on unmount
  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  // Flush listen time on tab hidden, pagehide, or window unload (keeps same sessionId)
  useEffect(() => {
    const handleUnload = () => flushListenTime(undefined, 'checkpoint');
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushListenTime(undefined, 'checkpoint');
    };
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      flushListenTime(undefined, 'checkpoint');
    };
  }, [flushListenTime]);

  // Track listening seconds while playing
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isPlaying && currentSong) {
      interval = setInterval(() => {
        listenTimeRef.current += 1;
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isPlaying, currentSong]);

  // Android Foreground Service: promote notification when playing, dismiss when stopped
  useEffect(() => {
    if (!isAndroid) return;
    if (currentSong && isPlaying) {
      ForegroundService.startForegroundService({
        id: 123,
        title: decodeHtml(currentSong.title),
        body: decodeHtml(currentSong.artist || 'Playing'),
        smallIcon: 'ic_launcher',
      }).catch(() => {});
    } else if (!isPlaying) {
      ForegroundService.stopForegroundService().catch(() => {});
    }
  }, [currentSong?.id, isPlaying]);

  useEffect(() => {
    if (lastSongRef.current && lastSongRef.current !== currentSong) {
      flushListenTime(lastSongRef.current, 'switch');
    } else if (lastSongRef.current !== currentSong) {
      playSessionIdRef.current = crypto.randomUUID();
    }
    lastSongRef.current = currentSong;
  }, [currentSong, flushListenTime]);

  // Resolve stream URL when song changes
  useEffect(() => {
    let isCurrent = true;
    const songToResolve = currentSong;

    // Revoke previous blob URL to prevent memory leaks
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }

    // Immediately stop and detach the old song from playing while we resolve the new URL
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }

    if (!songToResolve) {
      setResolvedUrl(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setResolvedUrl(null);
    retryCountRef.current = 0; // reset retry counter on new song

    const resolve = async () => {
      try {
        const isDownloaded = useDownloadStore.getState().downloadedIds.has(songToResolve.id);

        // 1. Fast-path: Check if song is downloaded locally
        if (isDownloaded) {
          try {
            const localAudioUrl = await getLocalSongAudioUrl(songToResolve.id);
            if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
            if (localAudioUrl) {
              if (localAudioUrl.startsWith('blob:')) {
                blobUrlRef.current = localAudioUrl;
              }
              setResolvedUrl(localAudioUrl);
              return;
            }
          } catch (localErr) {
            console.warn('Failed to check local song audio URL:', localErr);
          }
        }

        if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;

        // 2. Check if currentSong.streamUrl or streamLocalUrl is a direct local file or valid blob
        const directLocalUrl = (songToResolve as any).streamLocalUrl || songToResolve.streamUrl;
        if (directLocalUrl && (
          directLocalUrl.startsWith('blob:') ||
          directLocalUrl.startsWith('file://') ||
          directLocalUrl.startsWith('http://localhost:3001/files/')
        )) {
          setResolvedUrl(directLocalUrl);
          return;
        }

        // 3. Fallback check for legacy backend download status only if marked as downloaded
        if (isDownloaded) {
          try {
            const status = await getDownloadStatus(songToResolve.id);
            if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
            if (status?.downloaded && status?.download) {
              const filename = status.download.file_path ? status.download.file_path.split(/[\\/]/).pop() : `${songToResolve.id}.m4a`;
              setResolvedUrl(`http://localhost:3001/files/${filename}`);
              return;
            }
          } catch (downloadErr) {
            console.warn('Failed to check download status, falling back to stream', downloadErr);
          }
        }

        if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;

        // 4. JioSaavn has direct stream URL
        if (songToResolve.source === 'jiosaavn') {
          if (songToResolve.streamUrl && !songToResolve.streamUrl.includes('_capacitor_file_')) {
            setResolvedUrl(songToResolve.streamUrl);
            return;
          } else {
            const res = await fetch(`http://localhost:3001/api/jiosaavn/song/${songToResolve.id}`);
            const data = await res.json();
            if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
            if (data.streamUrl) {
              setResolvedUrl(data.streamUrl);
              return;
            }
          }
        }

        if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;

        // 5. YouTube: resolve through backend
        const isYouTubeSong = songToResolve.source === 'youtube' || songToResolve.source === 'ytmusic' ||
          (songToResolve as any).type === 'video' ||
          (songToResolve as any).channelId !== undefined ||
          (Boolean(songToResolve.id) && songToResolve.id.length === 11 && !songToResolve.streamUrl && songToResolve.source !== 'jiosaavn');

        if (isYouTubeSong) {
          try {
            const streamData = await getYouTubeStream(songToResolve.id, false, songToResolve.title, songToResolve.artist);
            if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
            if (streamData?.streamUrl) {
              setResolvedUrl(streamData.streamUrl);
              return;
            }
          } catch (ytErr: any) {
            console.warn('[AudioEngine] YouTube stream API resolution failed, trying direct pipe fallback:', ytErr?.message);
          }

          // Fallback: direct backend /pipe streaming
          if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
          const qTitle = encodeURIComponent(songToResolve.title || '');
          const qArtist = encodeURIComponent(songToResolve.artist || '');
          const pipeUrl = `http://localhost:3001/api/youtube/pipe?videoId=${encodeURIComponent(songToResolve.id)}&title=${qTitle}&artist=${qArtist}`;
          console.log('[AudioEngine] Setting resolvedUrl to pipe fallback:', pipeUrl);
          setResolvedUrl(pipeUrl);
          return;
        }

        console.warn('No stream URL available for:', songToResolve.id);
      } catch (err) {
        if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
        console.error('Stream URL resolution failed:', err);
        setIsLoading(false);
      }
    };

    resolve();

    return () => {
      isCurrent = false;
    };
  }, [currentSong?.id]);

  // Load audio when URL resolved
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !resolvedUrl) return;

    audio.src = resolvedUrl;
    audio.load();

    // Play as soon as the browser has enough data — avoids the race between
    // load() and play() which can cause autoplay to silently fail.
    let started = false;
    const startPlayback = () => {
      if (started) return;
      started = true;
      const state = usePlayerStore.getState();
      setIsLoading(false);
      setIsBuffering(false);
      if (state.isPlaying) {
        audio.play().catch(err => {
          if (err.name !== 'AbortError') {
            console.warn('[AudioEngine] Playback error:', err);
          }
        });
      }
      audio.removeEventListener('canplay', startPlayback);
      audio.removeEventListener('loadeddata', startPlayback);
    };

    audio.addEventListener('canplay', startPlayback);
    audio.addEventListener('loadeddata', startPlayback);

    if (audio.readyState >= 2) {
      startPlayback();
    }

    return () => {
      audio.removeEventListener('canplay', startPlayback);
      audio.removeEventListener('loadeddata', startPlayback);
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

  // Seek from store via dedicated seekTarget (instant, accurate to millisecond)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !seekTarget) return;

    audio.currentTime = seekTarget.time;
    
    try {
      if (Capacitor.isNativePlatform()) {
        MediaSession.setPositionState({
          duration: audio.duration || 0,
          playbackRate: audio.playbackRate || 1,
          position: seekTarget.time
        });
      } else if ('mediaSession' in navigator) {
        navigator.mediaSession.setPositionState?.({
          duration: audio.duration || 0,
          playbackRate: audio.playbackRate || 1,
          position: seekTarget.time
        });
      }
    } catch(e) {}
  }, [seekTarget]);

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
      const safeTitle = decodeHtml(currentSong.title);
      const safeArtist = decodeHtml(currentSong.artist) || 'Unknown';
      const safeAlbum = decodeHtml(currentSong.album) || 'Unknown';

      if (Capacitor.isNativePlatform()) {
        MediaSession.setMetadata({
          title: safeTitle,
          artist: safeArtist,
          album: safeAlbum,
          artwork: currentSong.albumArt ? [{ src: currentSong.albumArt, sizes: '512x512', type: 'image/jpeg' }] : [],
        });
        
        MediaSession.setActionHandler({ action: 'play' }, () => setIsPlaying(true));
        MediaSession.setActionHandler({ action: 'pause' }, () => setIsPlaying(false));
        MediaSession.setActionHandler({ action: 'nexttrack' }, playNext);
        MediaSession.setActionHandler({ action: 'previoustrack' }, () => usePlayerStore.getState().playPrev());
        MediaSession.setActionHandler({ action: 'seekto' }, handleSeek);
      } else if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: safeTitle,
          artist: safeArtist,
          album: safeAlbum,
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
    const audio = audioRef.current;
    const song = usePlayerStore.getState().currentSong;
    const loading = usePlayerStore.getState().isLoading;

    // Do NOT trigger playNext if:
    // 1. Audio element has no src or no active song
    // 2. We are in the middle of resolving/loading a new song
    // 3. resolvedUrl is not active
    if (!audio || !song || loading || !resolvedUrl) {
      return;
    }

    // Guard against premature 'ended' events (e.g. from interrupted/severed streams)
    if (audio.duration && isFinite(audio.duration) && audio.currentTime < Math.max(1, audio.duration - 3)) {
      console.warn('[AudioEngine] onEnded ignored: ended event fired prematurely at', audio.currentTime, 'of', audio.duration);
      return;
    }

    // Always flush listen time when track ends and start a fresh session ID for any subsequent replay
    flushListenTime(currentSongRef.current, 'ended');

    if (useTimerStore.getState().stopAtEndOfTrack) {
      setIsPlaying(false);
      useTimerStore.getState().clearTimer();
      return;
    }

    if (repeat === 'one') {
      if (audio) { audio.currentTime = 0; audio.play().catch(() => {}); }
    } else {
      const autoplay = useSettingsStore.getState().autoplay;
      if (repeat === 'all' || autoplay) {
        playNext();
      } else {
        setIsPlaying(false);
      }
    }
  }, [repeat, playNext, currentSong, flushListenTime, resolvedUrl]);

  const onWaiting = useCallback(() => setIsBuffering(true), []);
  const onCanPlay = useCallback(() => { setIsBuffering(false); setIsLoading(false); }, []);
  
  // On error: for YouTube songs, retry with force-refresh first, then fall back to /pipe endpoint
  const onError = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // Ignore if there is no src or if resolvedUrl is not active yet
    if (!audio.src || !resolvedUrl) return;

    const mediaError = audio.error;
    // If no media error object, or if code is MEDIA_ERR_ABORTED (1), ignore
    if (!mediaError || mediaError.code === 1) {
      return;
    }

    console.warn(`[AudioEngine] onError: code=${mediaError.code}, msg=${mediaError.message}, url=${audio.src}`);

    // If local audio playback failed, don't trigger online YouTube retries
    if (resolvedUrl.startsWith('blob:') || resolvedUrl.startsWith('file:') || resolvedUrl.includes('/files/')) {
      console.warn('Local audio playback error for URL:', resolvedUrl);
      setIsLoading(false);
      setIsBuffering(false);
      return;
    }

    const song = usePlayerStore.getState().currentSong;
    const songId = song?.id;
    if (!song || !songId) return;

    const isYt = song.source === 'youtube' || song.source === 'ytmusic' || (song as any)?.type === 'video' || (Boolean(songId) && songId.length === 11);

    if (isYt) {
      if (retryCountRef.current < 1) {
        // Attempt 1: bust the cache and re-resolve
        retryCountRef.current += 1;
        console.warn(`[AudioEngine] YouTube stream error — retrying with fresh URL (attempt ${retryCountRef.current})...`);
        setIsLoading(true);
        getYouTubeStream(songId, true, song.title, song.artist).then(data => {
          if (usePlayerStore.getState().currentSong?.id === songId) {
            setResolvedUrl(data.streamUrl);
          }
        }).catch(() => {
          if (usePlayerStore.getState().currentSong?.id === songId) {
            setIsLoading(false);
            setIsBuffering(false);
          }
        });
      } else if (retryCountRef.current < 2) {
        // Attempt 2: fallback to /pipe endpoint
        retryCountRef.current += 1;
        console.warn(`[AudioEngine] YouTube stream error — falling back to /pipe endpoint (attempt ${retryCountRef.current})...`);
        setIsLoading(true);
        if (usePlayerStore.getState().currentSong?.id === songId) {
          const qTitle = encodeURIComponent(song.title || '');
          const qArtist = encodeURIComponent(song.artist || '');
          setResolvedUrl(`http://localhost:3001/api/youtube/pipe?videoId=${encodeURIComponent(songId)}&title=${qTitle}&artist=${qArtist}`);
        }
      } else {
        console.error('[AudioEngine] YouTube stream exhausted all retry attempts');
        setIsLoading(false);
        setIsBuffering(false);
      }
    } else {
      setIsLoading(false);
      setIsBuffering(false);
    }
  }, [resolvedUrl]);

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
