import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Capacitor } from '@capacitor/core';
import { MediaSession } from '@capgo/capacitor-media-session';
import { ForegroundService } from '@capawesome-team/capacitor-android-foreground-service';
import { useSettingsStore } from '@/store/settingsStore';
import { usePlayerStore } from '@/store/playerStore';
import { useTrackerStore } from '@/store/trackerStore';
import { useDownloadStore } from '@/store/downloadStore';
import { useTimerStore } from '@/store/timerStore';
import { getYouTubeStream } from '@/api/youtube';
import { getDownloadStatus } from '@/api/downloads';
import { getLocalSongAudioUrl } from '@/lib/localFS';
import {
  API_BASE_URL,
  apiClient,
  getFileServeUrl,
  getYouTubePipeUrl,
  isLocalBackendFileUrl,
} from '@/lib/apiConfig';
import { decodeHtml } from '@/utils/text';
import { recordShortSkip, clearSkipPenalty } from '@/lib/tasteProfile';
import type { Song } from '@/types/media';

const isAndroid = Capacitor.getPlatform() === 'android';

export function AudioEngine() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const {
    currentSong,
    isPlaying,
    volume,
    isMuted,
    repeat,
    setIsPlaying,
    setCurrentTime,
    setDuration,
    setIsLoading,
    setIsBuffering,
    playNext,
    seekTarget,
  } = usePlayerStore(
    useShallow(s => ({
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
      seekTarget: s.seekTarget,
    }))
  );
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

  const flushListenTime = useCallback(
    (targetSong?: Song | null, reason: 'checkpoint' | 'ended' | 'switch' = 'checkpoint') => {
      const song = targetSong || lastSongRef.current || currentSongRef.current;
      const listenSeconds = listenTimeRef.current;
      if (song && listenSeconds >= 5) {
        listenTimeRef.current = 0;
        logPlay({
          songId: song.id,
          title: song.title,
          artist: song.artist,
          albumArt: song.albumArt,
          listenDuration: listenSeconds,
          trackDuration: song.duration || undefined,
          language: song.language || undefined,
          source: song.source || (song.id?.length === 11 ? 'ytmusic' : 'jiosaavn'),
          sessionId: playSessionIdRef.current,
        });

        if (reason === 'ended' || reason === 'switch') {
          apiClient
            .post('/search/interaction', {
              songId: song.id,
              type: listenSeconds < 30 ? 'skip' : 'play',
            })
            .catch(() => {});
        }
      } else {
        listenTimeRef.current = 0;
      }

      if (song && song.id && (reason === 'switch' || reason === 'ended')) {
        const trackDuration = Number(song.duration) || 0;
        const hasDuration = trackDuration > 10;
        const ratio = hasDuration ? listenSeconds / trackDuration : 0;
        const isShortSkipped = hasDuration ? ratio < 0.25 : listenSeconds < 15;
        const isCompletedWell = hasDuration
          ? listenSeconds >= 30 || ratio >= 0.75
          : listenSeconds >= 45 || listenSeconds >= 30;

        if (reason === 'switch' && listenSeconds >= 1 && isShortSkipped) {
          recordShortSkip(song.id);
        } else if (isCompletedWell || (reason === 'ended' && !isShortSkipped)) {
          clearSkipPenalty(song.id);
        }
      }

      if (reason === 'ended' || reason === 'switch') {
        playSessionIdRef.current = crypto.randomUUID();
      }
    },
    [logPlay]
  );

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
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isPlaying && currentSong) {
      interval = setInterval(() => {
        listenTimeRef.current += 1;
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isPlaying, currentSong]);

  // Android Foreground Service: promote notification when playing, dismiss when stopped
  const currentSongId = currentSong?.id;
  const currentSongTitle = currentSong?.title;
  const currentSongArtist = currentSong?.artist;

  useEffect(() => {
    if (!isAndroid) return;
    if (currentSongId && isPlaying) {
      ForegroundService.startForegroundService({
        id: 123,
        title: decodeHtml(currentSongTitle || ''),
        body: decodeHtml(currentSongArtist || 'Playing'),
        smallIcon: 'ic_launcher',
      }).catch(() => {});
    } else if (!isPlaying) {
      ForegroundService.stopForegroundService().catch(() => {});
    }
  }, [currentSongId, currentSongTitle, currentSongArtist, isPlaying]);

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
    const songToResolve = currentSongRef.current;

    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }

    if (!songToResolve || !currentSongId) {
      setResolvedUrl(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setResolvedUrl(null);
    retryCountRef.current = 0;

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

        // 2. Check if streamLocalUrl or streamUrl is a direct local file or valid blob
        const directLocalUrl = songToResolve.streamLocalUrl || songToResolve.streamUrl;
        if (
          directLocalUrl &&
          (directLocalUrl.startsWith('blob:') ||
            directLocalUrl.startsWith('file://') ||
            isLocalBackendFileUrl(directLocalUrl))
        ) {
          setResolvedUrl(directLocalUrl);
          return;
        }

        // 3. Fallback check for legacy backend download status only if marked as downloaded
        if (isDownloaded) {
          try {
            const status = await getDownloadStatus(songToResolve.id);
            if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
            if (status?.downloaded && status?.download) {
              const filename = status.download.file_path
                ? status.download.file_path.split(/[\\/]/).pop() || `${songToResolve.id}.m4a`
                : `${songToResolve.id}.m4a`;
              setResolvedUrl(getFileServeUrl(filename));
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
            const res = await fetch(`${API_BASE_URL}/jiosaavn/song/${songToResolve.id}`);
            const data = (await res.json()) as { streamUrl?: string };
            if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
            if (data.streamUrl) {
              setResolvedUrl(data.streamUrl);
              return;
            }
          }
        }

        if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;

        // 5. YouTube: resolve through backend
        const isYouTubeSong =
          songToResolve.source === 'youtube' ||
          songToResolve.source === 'ytmusic' ||
          songToResolve.type === 'video' ||
          songToResolve.channelId !== undefined ||
          (Boolean(songToResolve.id) &&
            songToResolve.id.length === 11 &&
            !songToResolve.streamUrl &&
            songToResolve.source !== 'jiosaavn');

        if (isYouTubeSong) {
          try {
            const streamData = await getYouTubeStream(
              songToResolve.id,
              false,
              songToResolve.title,
              songToResolve.artist
            );
            if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
            if (streamData?.streamUrl) {
              setResolvedUrl(streamData.streamUrl);
              return;
            }
          } catch (ytErr: unknown) {
            const msg = ytErr instanceof Error ? ytErr.message : String(ytErr);
            console.warn('[AudioEngine] YouTube stream API resolution failed, trying direct pipe fallback:', msg);
          }

          // Fallback: direct backend /pipe streaming
          if (!isCurrent || usePlayerStore.getState().currentSong?.id !== songToResolve.id) return;
          const pipeUrl = getYouTubePipeUrl(
            songToResolve.id,
            songToResolve.title || '',
            songToResolve.artist || ''
          );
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
  }, [currentSongId, setIsLoading]);

  // Load audio when URL resolved
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !resolvedUrl) return;

    audio.src = resolvedUrl;
    audio.load();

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
  }, [resolvedUrl, setIsLoading, setIsBuffering]);

  // Play/pause control
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !resolvedUrl) return;

    if (isPlaying) {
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
            position: audio.currentTime || 0,
          });
        } else if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
          navigator.mediaSession.setPositionState?.({
            duration: audio.duration || 0,
            playbackRate: audio.playbackRate || 1,
            position: audio.currentTime || 0,
          });
        }
      }
    } catch (e) {
      console.error('MediaSession state error', e);
    }
  }, [isPlaying, resolvedUrl, currentSong]);

  // Volume
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume));
  }, [volume, isMuted]);

  // Seek from store via dedicated seekTarget
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !seekTarget) return;

    audio.currentTime = seekTarget.time;

    try {
      if (Capacitor.isNativePlatform()) {
        MediaSession.setPositionState({
          duration: audio.duration || 0,
          playbackRate: audio.playbackRate || 1,
          position: seekTarget.time,
        });
      } else if ('mediaSession' in navigator) {
        navigator.mediaSession.setPositionState?.({
          duration: audio.duration || 0,
          playbackRate: audio.playbackRate || 1,
          position: seekTarget.time,
        });
      }
    } catch {
      // ignore unsupported MediaSession position updates
    }
  }, [seekTarget]);

  // MediaSession API
  useEffect(() => {
    if (!currentSong) return;

    const handleSeek = (details: { seekTime?: number | null; seekOffset?: number | null }) => {
      const time = details.seekTime ?? details.seekOffset;
      if (time !== undefined && time !== null) {
        setCurrentTime(time);
      }
    };

    try {
      const safeTitle = decodeHtml(currentSong.title);
      const safeArtist = decodeHtml(currentSong.artist) || 'Unknown';
      const safeAlbum = decodeHtml(currentSong.album) || 'Unknown';
      const artwork = currentSong.albumArt
        ? [{ src: currentSong.albumArt, sizes: '512x512', type: 'image/jpeg' }]
        : [];

      if (Capacitor.isNativePlatform()) {
        MediaSession.setMetadata({
          title: safeTitle,
          artist: safeArtist,
          album: safeAlbum,
          artwork,
        });

        MediaSession.setActionHandler({ action: 'play' }, () => setIsPlaying(true));
        MediaSession.setActionHandler({ action: 'pause' }, () => setIsPlaying(false));
        MediaSession.setActionHandler({ action: 'nexttrack' }, playNext);
        MediaSession.setActionHandler({ action: 'previoustrack' }, () =>
          usePlayerStore.getState().playPrev()
        );
        MediaSession.setActionHandler({ action: 'seekto' }, handleSeek);
      } else if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: safeTitle,
          artist: safeArtist,
          album: safeAlbum,
          artwork,
        });
        navigator.mediaSession.setActionHandler('play', () => setIsPlaying(true));
        navigator.mediaSession.setActionHandler('pause', () => setIsPlaying(false));
        navigator.mediaSession.setActionHandler('nexttrack', playNext);
        navigator.mediaSession.setActionHandler('previoustrack', () =>
          usePlayerStore.getState().playPrev()
        );
        navigator.mediaSession.setActionHandler('seekto', handleSeek);
      }
    } catch (e) {
      console.error('MediaSession metadata error', e);
    }
  }, [currentSong, playNext, setCurrentTime, setIsPlaying]);

  const onTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (audio) setCurrentTime(audio.currentTime);
  }, [setCurrentTime]);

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
            position: audio.currentTime || 0,
          });
        } else if ('mediaSession' in navigator) {
          navigator.mediaSession.setPositionState?.({
            duration: audio.duration || 0,
            playbackRate: audio.playbackRate || 1,
            position: audio.currentTime || 0,
          });
        }
      } catch {
        // ignore unsupported MediaSession position updates
      }
    }
  }, [setDuration, setIsLoading]);

  const onEnded = useCallback(() => {
    const audio = audioRef.current;
    const song = usePlayerStore.getState().currentSong;
    const loading = usePlayerStore.getState().isLoading;

    if (!audio || !song || loading || !resolvedUrl) {
      return;
    }

    if (audio.duration && isFinite(audio.duration) && audio.currentTime < Math.max(1, audio.duration - 3)) {
      console.warn(
        '[AudioEngine] onEnded ignored: ended event fired prematurely at',
        audio.currentTime,
        'of',
        audio.duration
      );
      return;
    }

    flushListenTime(currentSongRef.current, 'ended');

    if (useTimerStore.getState().stopAtEndOfTrack) {
      setIsPlaying(false);
      useTimerStore.getState().clearTimer();
      return;
    }

    if (repeat === 'one') {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } else {
      const autoplay = useSettingsStore.getState().autoplay;
      if (repeat === 'all' || autoplay) {
        playNext();
      } else {
        setIsPlaying(false);
      }
    }
  }, [repeat, playNext, setIsPlaying, flushListenTime, resolvedUrl]);

  const onWaiting = useCallback(() => setIsBuffering(true), [setIsBuffering]);
  const onCanPlay = useCallback(() => {
    setIsBuffering(false);
    setIsLoading(false);
  }, [setIsBuffering, setIsLoading]);

  const onError = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.src || !resolvedUrl) return;

    const mediaError = audio.error;
    if (!mediaError || mediaError.code === 1) {
      return;
    }

    console.warn(`[AudioEngine] onError: code=${mediaError.code}, msg=${mediaError.message}, url=${audio.src}`);

    if (
      resolvedUrl.startsWith('blob:') ||
      resolvedUrl.startsWith('file:') ||
      isLocalBackendFileUrl(resolvedUrl) ||
      resolvedUrl.includes('/files/')
    ) {
      console.warn('Local audio playback error for URL:', resolvedUrl);
      setIsLoading(false);
      setIsBuffering(false);
      return;
    }

    const song = usePlayerStore.getState().currentSong;
    const songId = song?.id;
    if (!song || !songId) return;

    const isYt =
      song.source === 'youtube' ||
      song.source === 'ytmusic' ||
      song.type === 'video' ||
      (Boolean(songId) && songId.length === 11);

    if (isYt) {
      if (retryCountRef.current < 1) {
        retryCountRef.current += 1;
        console.warn(`[AudioEngine] YouTube stream error — retrying with fresh URL (attempt ${retryCountRef.current})...`);
        setIsLoading(true);
        getYouTubeStream(songId, true, song.title, song.artist)
          .then(data => {
            if (usePlayerStore.getState().currentSong?.id === songId) {
              setResolvedUrl(data.streamUrl);
            }
          })
          .catch(() => {
            if (usePlayerStore.getState().currentSong?.id === songId) {
              setIsLoading(false);
              setIsBuffering(false);
            }
          });
      } else if (retryCountRef.current < 2) {
        retryCountRef.current += 1;
        console.warn(`[AudioEngine] YouTube stream error — falling back to /pipe endpoint (attempt ${retryCountRef.current})...`);
        setIsLoading(true);
        if (usePlayerStore.getState().currentSong?.id === songId) {
          setResolvedUrl(getYouTubePipeUrl(songId, song.title || '', song.artist || ''));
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
  }, [resolvedUrl, setIsLoading, setIsBuffering]);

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
