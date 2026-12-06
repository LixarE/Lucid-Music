require('../intl-polyfill');
const express = require('express');
const { Innertube, Utils, ClientType } = require('youtubei.js');
const { sharedCache } = require('../safe-cache');
const { VISIONOS_UA, getVisionOsStream, invalidateVisitorData } = require('../services/ytStream');
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const fetch = require('node-fetch');
const CryptoJS = require('crypto-js');
const { getDownloadsDir } = require('../database');
const {
  YOUTUBE_MEDIA_DOMAINS,
  validateUpstreamUrl,
  isValidYouTubeId,
  isValidId,
  resolveSafePathInDir,
} = require('../utils/security');
const router = express.Router();

// ─── yt-dlp binary resolution ────────────────────────────────────────────────
function hasYtDlp() {
  const isWin = process.platform === 'win32';
  const binaryName = isWin ? 'yt-dlp.exe' : 'yt-dlp';
  const local = path.join(__dirname, '..', binaryName);
  if (fs.existsSync(local)) return true;
  const here = path.join(__dirname, binaryName);
  if (fs.existsSync(here)) return true;
  return false;
}

function getYtDlpBinary() {
  const isWin = process.platform === 'win32';
  const binaryName = isWin ? 'yt-dlp.exe' : 'yt-dlp';
  const local = path.join(__dirname, '..', binaryName);
  if (fs.existsSync(local)) return local;
  const here = path.join(__dirname, binaryName);
  if (fs.existsSync(here)) return here;
  return isWin ? 'yt-dlp.exe' : 'yt-dlp';
}

// Execute yt-dlp to get direct audio URL  
async function getYtDlpUrl(videoId, timeout = 20000) {
  if (!hasYtDlp() || !isValidYouTubeId(videoId)) return null;
  const ytDlpPath = getYtDlpBinary();
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

  return new Promise((resolve) => {
    const args = [
      '-f', 'ba[format_id*=-original]/ba[format_note*=original]/ba[format_note*=default]/bestaudio[ext=m4a]/bestaudio/best',
      '-g',
      '--no-playlist',
      '--no-warnings',
      '--',
      url,
    ];

    const timer = setTimeout(() => {
      proc.kill();
      console.warn(`yt-dlp timed out for ${videoId}`);
      resolve(null);
    }, timeout);

    const proc = execFile(ytDlpPath, args, { timeout: timeout + 2000 }, (err, stdout) => {
      clearTimeout(timer);
      if (err) {
        console.warn('yt-dlp error:', err.message?.slice(0, 200));
        return resolve(null);
      }
      const lines = stdout.trim().split('\n').filter(Boolean);
      resolve(lines[0] || null);
    });
  });
}

// yt-dlp metadata (title, artist, duration, thumbnail)
async function getYtDlpInfo(videoId, timeout = 15000) {
  if (!hasYtDlp() || !isValidYouTubeId(videoId)) return null;
  const ytDlpPath = getYtDlpBinary();
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  return new Promise((resolve) => {
    const args = [
      '--print', '%(title)s\n%(uploader)s\n%(duration)s\n%(thumbnail)s',
      '--no-playlist',
      '--no-warnings',
      '--',
      url,
    ];
    const timer = setTimeout(() => { proc.kill(); resolve(null); }, timeout);
    const proc = execFile(ytDlpPath, args, { timeout: timeout + 2000 }, (err, stdout) => {
      clearTimeout(timer);
      if (err) return resolve(null);
      const lines = stdout.trim().split('\n');
      if (lines.length < 2) return resolve(null);
      resolve({
        title: lines[0] || '',
        artist: lines[1] || '',
        duration: parseInt(lines[2] || '0', 10),
        thumbnail: lines[3] || '',
      });
    });
  });
}

// ─── youtubei.js Innertube client ─────────────────────────────────────────────
let yt;
async function getYT() {
  if (!yt) {
    yt = await Innertube.create({ cache: sharedCache, timezone: 'UTC' });
  }
  return yt;
}

// iOS Innertube client (extracts non-ciphered, direct audio streams without bot blocking)
let ytIos;
async function getYtIos() {
  if (!ytIos) {
    ytIos = await Innertube.create({ client_type: ClientType.IOS, cache: sharedCache, timezone: 'UTC' });
  }
  return ytIos;
}

// Pre-warm Innertube clients in background
getYT().catch(() => {});
getYtIos().catch(() => {});

async function getIosStreamUrl(videoId) {
  try {
    const ytClient = await getYtIos();
    const info = await ytClient.getBasicInfo(videoId);
    const formats = info.streaming_data?.adaptive_formats || [];
    const audio = formats.filter(f => f.has_audio && !f.has_video && f.url);
    if (!audio.length) return null;

    // Filter for original / default audio track
    const originalAudio = audio.filter(f =>
      !f.audio_track ||
      f.audio_track.audio_is_default === true ||
      f.audio_track.display_name?.toLowerCase().includes('original')
    );
    const pool = originalAudio.length > 0 ? originalAudio : audio;
    pool.sort((a, b) => (b.average_bitrate || b.bitrate || 0) - (a.average_bitrate || a.bitrate || 0));

    if (pool.length > 0 && pool[0].url) {
      console.log(`[YouTube] iOS Innertube resolved stream for ${videoId} (${pool[0].audio_track?.display_name || 'original'})`);
      return {
        url: pool[0].url,
        mimeType: pool[0].mime_type,
        bitrate: pool[0].bitrate,
        filesize: pool[0].content_length,
        method: 'ios',
        title: info.basic_info?.title || '',
        artist: info.basic_info?.author || info.basic_info?.channel?.name || '',
        duration: info.basic_info?.duration || 0,
        thumbnail: info.basic_info?.thumbnail?.[0]?.url || `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
      };
    }
  } catch (err) {
    console.warn('[YouTube] iOS client stream resolution error:', err.message);
  }
  return null;
}

// ─── In-memory stream URL cache (TTL: 4 hours, bounded LRU) ───────────────────────────────
const STREAM_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
const MAX_STREAM_CACHE_SIZE = 150;
const streamCache = new Map();

function getCachedStream(videoId) {
  const entry = streamCache.get(videoId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { streamCache.delete(videoId); return null; }
  // Refresh LRU recency
  streamCache.delete(videoId);
  streamCache.set(videoId, entry);
  return entry;
}

function setCachedStream(videoId, data) {
  if (streamCache.size >= MAX_STREAM_CACHE_SIZE) {
    const oldestKey = streamCache.keys().next().value;
    if (oldestKey) streamCache.delete(oldestKey);
  }
  streamCache.set(videoId, { ...data, expiresAt: Date.now() + STREAM_CACHE_TTL_MS });
}

// ─── Resolve best audio format from youtubei.js ──────────────────────────────
function chooseBestAudioFormat(info) {
  const formats = info.streaming_data?.adaptive_formats || [];
  const audios = formats.filter(f => f.has_audio && !f.has_video);
  if (!audios.length) return null;

  const originalAudios = audios.filter(f =>
    !f.audio_track ||
    f.audio_track.audio_is_default === true ||
    f.audio_track.display_name?.toLowerCase().includes('original')
  );
  const pool = originalAudios.length > 0 ? originalAudios : audios;
  const mp4 = pool.filter(f =>
    (f.mime_type?.includes('mp4') || f.mime_type?.includes('m4a') || f.mime_type?.includes('aac'))
  );
  mp4.sort((a, b) => (b.average_bitrate || b.bitrate || 0) - (a.average_bitrate || a.bitrate || 0));
  if (mp4.length > 0) return mp4[0];
  pool.sort((a, b) => (b.average_bitrate || b.bitrate || 0) - (a.average_bitrate || a.bitrate || 0));
  return pool[0] || null;
}

// ─── Invidious resolver (extracts streams with PO-token, bypasses SABR) ──────
const INVIDIOUS_INSTANCES = [
  'https://invidious.f5.si',
  'https://yewtu.be',
  'https://iv.ggtyler.dev',
  'https://invidious.nerdvpn.de',
];

async function resolveViaInvidious(videoId) {
  for (let i = 0; i < INVIDIOUS_INSTANCES.length; i++) {
    const inst = INVIDIOUS_INSTANCES[i];
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`${inst}/api/v1/videos/${videoId}`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const audios = data.adaptiveFormats?.filter(f => f.type?.includes('audio') && f.url) || [];
        if (!audios.length) continue;

        const originalAudios = audios.filter(f =>
          !f.audioTrack ||
          f.audioTrack?.isDefault === true ||
          f.audioTrack?.displayName?.toLowerCase().includes('original')
        );
        const pool = originalAudios.length > 0 ? originalAudios : audios;
        pool.sort((a, b) => parseInt(b.bitrate || '0') - parseInt(a.bitrate || '0'));

        if (pool[0]?.url) {
          if (i > 0) {
            INVIDIOUS_INSTANCES.splice(i, 1);
            INVIDIOUS_INSTANCES.unshift(inst);
          }
          console.log(`[YouTube] Invidious (${inst}) resolved stream for ${videoId}`);
          return {
            url: pool[0].url,
            mimeType: pool[0].type || 'audio/mp4',
            bitrate: pool[0].bitrate,
            method: 'invidious'
          };
        }
      }
    } catch (e) {}
  }
  return null;
}

// ─── Unified stream resolution: VISIONOS first (~250ms, no 403/PO-token wall), yt-dlp second, iOS/web fallback ──
async function resolveStreamUrl(videoId) {
  // 1. Primary (Android & Desktop): Direct VISIONOS Innertube API (~250ms, full-length unthrottled audio, no 403)
  try {
    const visionStream = await getVisionOsStream(videoId);
    if (visionStream?.url) {
      return visionStream;
    }
  } catch (e) {
    console.warn('[YouTube] VISIONOS Innertube failed, trying fallbacks:', e.message);
  }

  // 2. Desktop fallback: yt-dlp if available
  if (hasYtDlp()) {
    try {
      const ytdlpUrl = await getYtDlpUrl(videoId);
      if (ytdlpUrl) {
        console.log(`[YouTube] yt-dlp resolved stream for ${videoId}`);
        return { url: ytdlpUrl, method: 'ytdlp' };
      }
    } catch (e) {
      console.warn('[YouTube] yt-dlp failed, trying iOS/web fallback:', e.message);
    }
  }

  // 3. Fallback: iOS Innertube client
  try {
    const iosStream = await getIosStreamUrl(videoId);
    if (iosStream?.url) {
      return iosStream;
    }
  } catch (e) {
    console.warn('[YouTube] iOS Innertube failed, trying web fallback:', e.message);
  }

  // 4. Fallback: youtubei.js web native extraction
  try {
    const youtube = await getYT();
    const info = await youtube.getBasicInfo(videoId);
    const format = chooseBestAudioFormat(info);
    if (format) {
      let url = format.url;
      try {
        if (format.signature_cipher || format.cipher) {
          url = await format.decipher(youtube.session.player);
        }
      } catch (e) { url = null; }
      if (url) {
        console.log(`[YouTube] youtubei.js web resolved stream for ${videoId}`);
        return {
          url,
          method: 'youtubei',
          title: info.basic_info?.title || '',
          artist: info.basic_info?.author || info.basic_info?.channel?.name || '',
          duration: info.basic_info?.duration || 0,
          thumbnail: info.basic_info?.thumbnail?.[0]?.url || `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
        };
      }
    }
  } catch (e) {
    console.warn('[YouTube] youtubei.js web also failed:', e.message);
  }

  return null;
}

// ─── Get video metadata (yt-dlp preferred, youtubei fallback) ────────────────
async function resolveVideoInfo(videoId) {
  // Try yt-dlp metadata first (faster and more reliable for basic info)
  const ytdlpInfo = await getYtDlpInfo(videoId).catch(() => null);
  if (ytdlpInfo) return ytdlpInfo;

  // Fallback to youtubei
  try {
    const youtube = await getYT();
    const info = await youtube.getBasicInfo(videoId);
    return {
      title: info.basic_info.title || '',
      artist: info.basic_info.author || info.basic_info.channel?.name || '',
      duration: info.basic_info.duration || 0,
      thumbnail: info.basic_info.thumbnail?.[0]?.url || `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
    };
  } catch (e) {
    return {
      title: videoId,
      artist: 'YouTube',
      duration: 0,
      thumbnail: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
    };
  }
}

// ─── Helpers for parsing YouTube items & durations ───────────────────────────
function normalizeImageUrl(url) {
  if (!url) return '';
  if (typeof url !== 'string') {
    if (typeof url.url === 'string') url = url.url;
    else return '';
  }
  url = url.trim();
  if (url.startsWith('//')) return `https:${url}`;
  return url;
}

function extractChannelImage(item) {
  if (!item) return '';
  const candidates = [
    item.author?.thumbnails?.[0],
    item.author?.thumbnails?.[item.author?.thumbnails?.length - 1],
    item.thumbnails?.[0],
    item.avatar?.[0],
    item.thumbnail?.[0],
    item.content_image?.primary_thumbnail?.image?.[0],
    item.content_image?.image?.[0],
    item.content_image?.primary_thumbnail?.image,
    item.image,
  ];
  for (const candidate of candidates) {
    const norm = normalizeImageUrl(candidate);
    if (norm) return norm;
  }
  return '';
}

function parseDuration(text) {
  if (!text) return 0;
  if (typeof text === 'number') return text;
  const parts = String(text).trim().split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function parseVideoItem(v, fallbackArtist = '') {
  const id = v.id || v.content_id || v.videoId;
  if (!id) return null;

  // Title extraction across LockupView, Video, CompactVideo, PlaylistVideo
  let title = v.title?.text || v.title?.toString() || v.metadata?.title?.text || v.metadata?.title?.toString() || '';
  if (!title && typeof v.title === 'string') title = v.title;

  // Artist extraction
  let artist = v.author?.name || v.author?.toString() || v.artists?.map(a => a.name).join(', ') || '';
  if (!artist && fallbackArtist) {
    artist = fallbackArtist;
  }
  if (!artist && v.metadata?.metadata?.metadata_rows?.length) {
    const parts = v.metadata.metadata.metadata_rows[0]?.metadata_parts || [];
    const text = parts.map(p => p.text?.text || p.text?.toString() || '').filter(Boolean).join(' ');
    if (text && !text.includes('views') && !text.includes('ago')) {
      artist = text;
    }
  }
  if (!artist) artist = fallbackArtist || 'Unknown';

  // Thumbnail extraction
  const rawThumbnail = 
    v.thumbnails?.[0]?.url ||
    v.thumbnail?.[0]?.url ||
    v.content_image?.image?.[0]?.url ||
    v.content_image?.primary_thumbnail?.image?.[0]?.url ||
    `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
  const thumbnail = normalizeImageUrl(rawThumbnail);

  // Duration extraction
  let duration = v.duration?.seconds || 0;
  if (!duration) {
    const badgeText = v.content_image?.overlays?.[0]?.badges?.[0]?.text;
    if (badgeText) duration = parseDuration(badgeText);
  }

  const viewCount = v.views?.text || v.short_view_count?.text || v.view_count?.text || '';

  const channelId = v.author?.id || v.channel_id || '';
  const channelTitle = v.author?.name || fallbackArtist || '';
  const channelAvatar = normalizeImageUrl(
    v.author?.thumbnails?.[0]?.url ||
    v.author?.thumbnails?.[v.author?.thumbnails?.length - 1]?.url ||
    extractChannelImage(v) ||
    ''
  );

  return {
    id,
    source: 'youtube',
    title: String(title).trim(),
    artist: String(artist).trim(),
    channelId,
    channelTitle: channelTitle || String(artist).trim(),
    channelAvatar,
    album: '',
    albumArt: thumbnail,
    duration,
    viewCount,
    type: 'video',
  };
}

async function resolveChannelId(id, youtube) {
  if (typeof id === 'string' && id.startsWith('UC') && id.length >= 20) return id;
  try {
    const handleUrl = id.startsWith('@') ? `https://www.youtube.com/${id}` : `https://www.youtube.com/@${id}`;
    const endpoint = await youtube.resolveURL(handleUrl);
    if (endpoint?.payload?.browseId) return endpoint.payload.browseId;
  } catch (e) {}

  try {
    const searchRes = await youtube.search(id, { type: 'channel' });
    const first = searchRes.results?.[0];
    if (first?.id) return first.id;
  } catch (e) {}

  return id;
}

// ─── Search YouTube ───────────────────────────────────────────────────────────
router.get('/search', async (req, res) => {
  try {
    const { q, limit = 20 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query required' });

    const youtube = await getYT();
    const r = await youtube.search(q);

    const videos = [];
    const channels = [];
    const playlists = [];

    const resultsArray = r.results || [];
    for (const item of resultsArray) {
      if (item.type === 'Video' || item.type === 'CompactVideo') {
        const parsed = parseVideoItem(item);
        if (parsed) videos.push(parsed);
      } else if (item.type === 'Playlist') {
        playlists.push({
          id: item.id,
          title: item.title?.text || item.title?.toString() || '',
          artist: item.author?.name || item.author?.toString() || 'Unknown',
          image: normalizeImageUrl(item.thumbnails?.[0]?.url || item.thumbnail?.[0]?.url || ''),
          songCount: item.video_count || 0,
          type: 'playlist',
          source: 'youtube',
        });
      } else if (item.type === 'Channel') {
        const name = item.author?.name || item.author?.toString() || item.title?.text || item.title?.toString() || '';
        const image = extractChannelImage(item);
        channels.push({
          id: item.id,
          name,
          title: name,
          image,
          thumbnail: image,
          avatar: image,
          type: 'channel',
          source: 'youtube',
        });
      } else if (item.type === 'LockupView') {
        const title = item.metadata?.title?.text || item.metadata?.title?.toString() || '';
        const image = normalizeImageUrl(item.content_image?.primary_thumbnail?.image?.[0]?.url || item.content_image?.image?.[0]?.url || extractChannelImage(item));
        if (item.content_type === 'PLAYLIST') {
          playlists.push({ id: item.content_id, title, artist: 'Unknown', image, songCount: 0, type: 'playlist', source: 'youtube' });
        } else if (item.content_type === 'CHANNEL') {
          channels.push({ id: item.content_id, name: title, title, image, thumbnail: image, avatar: image, type: 'channel', source: 'youtube' });
        } else if (item.content_type === 'VIDEO') {
          const parsed = parseVideoItem(item);
          if (parsed) videos.push(parsed);
        }
      }
    }

    // If no channels detected in general search, query channels specifically
    if (channels.length === 0) {
      try {
        const chSearch = await youtube.search(q, { type: 'channel' });
        for (const ch of (chSearch.results || []).slice(0, 5)) {
          if (ch.id) {
            const name = ch.author?.name || ch.author?.toString() || ch.title?.text || ch.title?.toString() || '';
            const image = extractChannelImage(ch);
            channels.push({
              id: ch.id,
              name,
              title: name,
              image,
              thumbnail: image,
              avatar: image,
              type: 'channel',
              source: 'youtube',
            });
          }
        }
      } catch (e) {}
    }

    res.json({
      results: {
        videos: videos.slice(0, Number(limit)),
        channels: channels.slice(0, 10),
        playlists: playlists.slice(0, 10),
      },
    });
  } catch (err) {
    console.error('YouTube search error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── YouTube Music Search (music.youtube.com via youtubei Music filter) ───────
router.get('/music/search', async (req, res) => {
  try {
    const { q, limit = 20 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query required' });

    const youtube = await getYT();
    const r = await youtube.music.search(q, { type: 'song' });

    const songs = [];
    const contents = r.contents || [];
    for (const shelf of contents) {
      const items = shelf.contents || shelf.results || [];
      for (const item of items) {
        if (!item.id) continue;
        songs.push({
          id: item.id,
          source: 'youtube',
          title: item.title || '',
          artist: item.artists?.map(a => a.name).join(', ') || item.author || 'Unknown',
          album: item.album?.name || '',
          albumArt: item.thumbnail?.[0]?.url || `https://img.youtube.com/vi/${item.id}/maxresdefault.jpg`,
          duration: item.duration?.seconds || 0,
          type: 'music',
          viewCount: '',
        });
        if (songs.length >= Number(limit)) break;
      }
      if (songs.length >= Number(limit)) break;
    }

    res.json({ songs });
  } catch (err) {
    console.error('YouTube Music search error:', err.message);
    res.json({ songs: [] });
  }
});

// ─── YouTube trending music ───────────────────────────────────────────────────
router.get('/trending', async (req, res) => {
  try {
    const youtube = await getYT();
    const r = await youtube.search('trending music');
    const videos = [];
    const resultsArray = r.results || [];
    for (const item of resultsArray) {
      const parsed = parseVideoItem(item);
      if (parsed) {
        videos.push(parsed);
        if (videos.length >= 20) break;
      }
    }

    res.json({ videos });
  } catch (err) {
    console.error('YouTube trending error:', err.message);
    res.json({ videos: [] });
  }
});

// ─── Channel videos ───────────────────────────────────────────────────────────
router.get('/channel/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isValidId(id)) return res.status(400).json({ error: 'Valid Channel ID required' });

    const youtube = await getYT();
    const resolvedId = await resolveChannelId(id, youtube);
    let channel = null;

    try {
      channel = await youtube.getChannel(resolvedId);
    } catch (chErr) {
      console.warn(`[YouTube] getChannel(${resolvedId}) failed:`, chErr.message);
      try {
        const searchRes = await youtube.search(id, { type: 'channel' });
        const first = searchRes.results?.find(r => r.id && r.id !== resolvedId);
        if (first?.id) {
          channel = await youtube.getChannel(first.id);
        }
      } catch (e) {}
    }

    if (channel) {
      const channelName =
        channel.metadata?.title ||
        channel.header?.page_title ||
        channel.header?.title?.text ||
        channel.header?.title?.toString() ||
        channel.header?.author?.name ||
        channel.metadata?.music_artist_name ||
        'YouTube Channel';

      const channelImage = normalizeImageUrl(
        channel.metadata?.avatar?.[0]?.url ||
        channel.metadata?.thumbnail?.[0]?.url ||
        channel.header?.author?.thumbnails?.[0]?.url ||
        channel.header?.avatar?.[0]?.url ||
        extractChannelImage(channel) ||
        ''
      );

      let rawVideos = [];
      try {
        const channelVideos = await channel.getVideos();
        rawVideos = channelVideos.videos || [];
      } catch (e) {
        console.warn('[YouTube] channel.getVideos() error:', e.message);
      }

      if (rawVideos.length === 0) {
        try {
          const searchFallback = await youtube.search(channelName);
          rawVideos = searchFallback.results || [];
        } catch (e) {}
      }

      const videos = rawVideos
        .map(v => parseVideoItem(v, channelName))
        .filter(Boolean)
        .slice(0, 50);

      return res.json({
        id: resolvedId,
        name: channelName,
        image: channelImage,
        videos,
      });
    }

    // Fallback: If channel could not be retrieved, search for videos related to the ID/query
    try {
      const searchFallback = await youtube.search(id);
      const results = searchFallback.results || [];
      if (results.length > 0) {
        const first = results[0];
        const channelName = first.author?.name || first.channelTitle || 'YouTube Channel';
        const channelImage = normalizeImageUrl(extractChannelImage(first) || '');
        const videos = results.map(v => parseVideoItem(v, channelName)).filter(Boolean).slice(0, 50);
        return res.json({
          id: resolvedId,
          name: channelName,
          image: channelImage,
          videos,
        });
      }
    } catch (e) {}

    return res.status(404).json({ error: 'Channel not found or unavailable' });
  } catch (err) {
    console.error('YouTube channel error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Playlist videos ──────────────────────────────────────────────────────────
router.get('/playlist/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isValidId(id)) return res.status(400).json({ error: 'Valid Playlist ID required' });

    const youtube = await getYT();
    const playlist = await youtube.getPlaylist(id);

    const title = playlist.info?.title || 'YouTube Playlist';
    const image = normalizeImageUrl(
      playlist.info?.thumbnails?.[0]?.url ||
      playlist.info?.thumbnail?.[0]?.url ||
      playlist.info?.thumbnails?.[playlist.info?.thumbnails?.length - 1]?.url ||
      ''
    );

    const videos = (playlist.items || [])
      .map(v => parseVideoItem(v, playlist.info?.author?.name || title))
      .filter(Boolean)
      .slice(0, 100);

    res.json({
      id,
      title,
      image,
      songs: videos,
    });
  } catch (err) {
    console.error('YouTube playlist error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Stream URL endpoint ──────────────────────────────────────────────────────
// Returns a localhost proxy URL that Android WebView & Desktop can stream from reliably
router.options('/stream', (req, res) => {
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.sendStatus(204);
});

router.get('/stream', async (req, res) => {
  try {
    const { videoId, title, artist } = req.query;
    if (!isValidYouTubeId(videoId)) return res.status(400).json({ error: 'Valid videoId required' });

    // Check cache first (skip if force-refresh)
    const cached = !req.query._bust ? getCachedStream(videoId) : null;
    if (cached) {
      return res.json({
        id: videoId,
        title: cached.title,
        artist: cached.artist,
        duration: cached.duration,
        thumbnail: cached.thumbnail,
        streamUrl: `/api/youtube/proxy?videoId=${encodeURIComponent(videoId)}`,
        method: cached.method || 'cached',
      });
    }

    // Resolve stream URL
    const streamResult = await resolveStreamUrl(videoId);
    if (!streamResult) {
      return res.status(404).json({ error: 'No audio stream available. YouTube may have blocked this video.' });
    }

    // Get metadata from streamResult if available, avoiding slow secondary network calls
    let metaTitle = streamResult.title || title || '';
    let metaArtist = streamResult.artist || artist || '';
    let metaDuration = streamResult.duration || 0;
    let metaThumbnail = streamResult.thumbnail || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

    if (!metaTitle) {
      const meta = await resolveVideoInfo(videoId);
      metaTitle = meta.title || videoId;
      metaArtist = meta.artist || 'YouTube';
      metaDuration = meta.duration || 0;
      metaThumbnail = meta.thumbnail || metaThumbnail;
    }

    setCachedStream(videoId, {
      url: streamResult.url,
      method: streamResult.method,
      title: metaTitle,
      artist: metaArtist,
      duration: metaDuration,
      thumbnail: metaThumbnail,
    });

    res.json({
      id: videoId,
      title: metaTitle,
      artist: metaArtist,
      duration: metaDuration,
      thumbnail: metaThumbnail,
      streamUrl: `/api/youtube/proxy?videoId=${encodeURIComponent(videoId)}`,
      method: streamResult.method,
    });
  } catch (err) {
    console.error('YouTube stream error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Range-aware proxy ────────────────────────────────────────────────────────
// For videoId: checks cache → resolves fresh if needed → pipes to client.
router.all('/proxy', async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    return res.sendStatus(204);
  }

  try {
    const { videoId, url: legacyUrl } = req.query;

    if (legacyUrl) {
      const validLegacy = validateUpstreamUrl(legacyUrl, YOUTUBE_MEDIA_DOMAINS, { requireHttps: true });
      if (!validLegacy) return res.status(403).send('Disallowed proxy URL');
      return pipeUrl(validLegacy.toString(), req, res);
    }

    if (!isValidYouTubeId(videoId)) return res.status(400).send('Valid videoId required');

    // Check cache
    let entry = getCachedStream(videoId);

    // If not cached, resolve fresh
    if (!entry) {
      const streamResult = await resolveStreamUrl(videoId);
      if (!streamResult) return res.status(404).send('No audio stream available');

      const meta = await resolveVideoInfo(videoId);
      setCachedStream(videoId, {
        url: streamResult.url,
        method: streamResult.method,
        title: streamResult.title || meta.title,
        artist: streamResult.artist || meta.artist,
        duration: streamResult.duration || meta.duration,
        thumbnail: streamResult.thumbnail || meta.thumbnail,
      });
      entry = getCachedStream(videoId);
    }

    // Pipe the audio stream URL
    if (entry && entry.url && (entry.url.startsWith('http://') || entry.url.startsWith('https://'))) {
      return pipeUrl(entry.url, req, res, 0, videoId);
    }

    res.status(500).send('Invalid stream URL in cache');
  } catch (err) {
    console.error('YouTube proxy error:', err.message);
    if (!res.headersSent) res.status(500).send('Proxy error: ' + err.message);
  }
});

// ─── Direct yt-dlp / iOS stream proxy ─────────────────────────────────────────
// GET /api/youtube/pipe?videoId=xxx  — streams audio directly
router.options('/pipe', (req, res) => {
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.sendStatus(204);
});

router.get('/pipe', async (req, res) => {
  const { videoId } = req.query;
  if (!isValidYouTubeId(videoId)) return res.status(400).send('Valid videoId required');

  if (hasYtDlp()) {
    const ytDlpPath = getYtDlpBinary();
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

    const args = [
      '-f', 'ba[format_id*=-original]/ba[format_note*=original]/ba[format_note*=default]/bestaudio[ext=m4a]/bestaudio/best',
      '-o', '-',
      '--no-playlist',
      '--no-warnings',
      '--no-progress',
      '--',
      url,
    ];

    res.setHeader('Content-Type', 'audio/mp4');
    res.setHeader('Accept-Ranges', 'none');
    res.setHeader('Transfer-Encoding', 'chunked');

    const proc = spawn(ytDlpPath, args);
    proc.stdout.pipe(res);

    proc.stderr.on('data', d => {
      const msg = d.toString().trim();
      if (msg) console.warn('[yt-dlp pipe]', msg.slice(0, 200));
    });
    proc.on('error', (err) => {
      console.error('[yt-dlp pipe] spawn error:', err.message);
      if (!res.headersSent) res.status(500).send('yt-dlp unavailable');
    });
    proc.on('close', (code) => {
      if (code !== 0) console.warn(`[yt-dlp pipe] exited with code ${code}`);
    });

    req.on('close', () => proc.kill());
    return;
  }

  // Fallback for Android / systems without yt-dlp
  try {
    const streamInfo = await resolveStreamUrl(videoId);
    if (!streamInfo?.url) return res.status(404).send('Stream not available');
    return pipeUrl(streamInfo.url, req, res, 0, videoId);
  } catch (err) {
    if (!res.headersSent) res.status(500).send('Pipe error: ' + err.message);
  }
});

// ─── Helper: pipe a remote URL to the response ───────────────────────────────
function pipeUrl(streamUrl, req, res, redirects = 0, videoId = null) {
  if (redirects > 5) {
    if (!res.headersSent) res.status(502).send('Too many redirects');
    return;
  }

  const parsedUrl = validateUpstreamUrl(streamUrl, YOUTUBE_MEDIA_DOMAINS, { requireHttps: true });
  if (!parsedUrl) {
    if (!res.headersSent) res.status(403).send('Disallowed upstream media URL');
    return;
  }

  let ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  const lowerUrl = streamUrl.toLowerCase();
  if (lowerUrl.includes('c=visionos')) {
    ua = VISIONOS_UA;
  } else if (lowerUrl.includes('c=ios')) {
    ua = 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU OS 17_5 like Mac OS X; en_US)';
  } else if (lowerUrl.includes('c=android')) {
    ua = 'com.google.android.youtube/19.29.35 (Linux; U; Android 11)';
  }

  const upstreamHeaders = {
    'User-Agent': ua,
    'Accept': '*/*',
    'Accept-Encoding': 'identity',
    'Connection': 'keep-alive',
  };
  if (req.headers.range) upstreamHeaders['Range'] = req.headers.range;

  const lib = https;
  const method = req.method === 'HEAD' ? 'HEAD' : 'GET';

  const proxyReq = lib.request(parsedUrl.toString(), { method, headers: upstreamHeaders }, async (proxyRes) => {
    // Follow HTTP redirects (301, 302, 307, 308) strictly within allowed YouTube domains
    if (proxyRes.statusCode >= 300 && proxyRes.statusCode < 400 && proxyRes.headers.location) {
      proxyRes.resume();
      const nextUrl = validateUpstreamUrl(proxyRes.headers.location, YOUTUBE_MEDIA_DOMAINS, { requireHttps: true });
      if (!nextUrl) {
        if (!res.headersSent) res.status(403).send('Disallowed upstream redirect');
        return;
      }
      return pipeUrl(nextUrl.toString(), req, res, redirects + 1, videoId);
    }

    // Auto-heal 403 Forbidden (token expired or IP changed): invalidate cache + visitorData and retry fresh
    if (proxyRes.statusCode === 403 && videoId && redirects === 0) {
      proxyRes.resume();
      console.warn(`[YouTube proxy] Upstream returned 403 for ${videoId}. Invalidating cache and retrying...`);
      streamCache.delete(videoId);
      invalidateVisitorData();

      try {
        const fresh = await resolveStreamUrl(videoId);
        if (fresh?.url) {
          setCachedStream(videoId, {
            url: fresh.url,
            method: fresh.method,
            title: fresh.title || '',
            artist: fresh.artist || '',
            duration: fresh.duration || 0,
            thumbnail: fresh.thumbnail || '',
          });
          return pipeUrl(fresh.url, req, res, 1, null);
        }
      } catch (err) {
        console.error('[YouTube proxy] 403 recovery failed:', err.message);
      }

      // Desktop last-resort fallback: pipe via direct yt-dlp
      if (hasYtDlp() && isValidYouTubeId(videoId)) {
        try {
          console.log(`[YouTube proxy] Falling back to direct yt-dlp pipe for ${videoId}`);
          const ytDlpPath = getYtDlpBinary();
          const targetUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
          const args = [
            '-f', 'ba[format_id*=-original]/ba[format_note*=original]/ba[format_note*=default]/bestaudio[ext=m4a]/bestaudio/best',
            '-o', '-',
            '--no-playlist',
            '--no-warnings',
            '--no-progress',
            '--',
            targetUrl,
          ];
          res.setHeader('Content-Type', 'audio/mp4');
          res.setHeader('Accept-Ranges', 'none');
          res.setHeader('Transfer-Encoding', 'chunked');
          const proc = spawn(ytDlpPath, args);
          proc.stdout.pipe(res);
          req.on('close', () => proc.kill());
          return;
        } catch (pipeErr) {
          console.warn('[YouTube proxy] yt-dlp fallback pipe error:', pipeErr.message);
        }
      }
    }

    const fwdHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control'];
    const responseHeaders = {
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    };
    for (const h of fwdHeaders) {
      if (proxyRes.headers[h]) responseHeaders[h] = proxyRes.headers[h];
    }
    if (!responseHeaders['accept-ranges']) responseHeaders['accept-ranges'] = 'bytes';
    if (!responseHeaders['content-type'] || responseHeaders['content-type'] === 'application/octet-stream') {
      responseHeaders['content-type'] = 'audio/mp4';
    }

    res.writeHead(proxyRes.statusCode, responseHeaders);
    if (method === 'HEAD') {
      res.end();
      return;
    }
    proxyRes.pipe(res, { end: true });
  });

  proxyReq.on('error', (e) => {
    console.error('YouTube proxy upstream error:', e.message);
    if (!res.headersSent) res.status(502).send('Upstream error');
  });

  req.on('close', () => proxyReq.destroy());
  proxyReq.end();
}

// ─── Video info ───────────────────────────────────────────────────────────────
router.get('/info', async (req, res) => {
  try {
    const { videoId } = req.query;
    if (!isValidYouTubeId(videoId)) return res.status(400).json({ error: 'Valid videoId required' });

    // Check cache first for metadata
    const cached = getCachedStream(videoId);
    if (cached) {
      return res.json({
        id: videoId,
        title: cached.title,
        artist: cached.artist,
        duration: cached.duration,
        thumbnail: cached.thumbnail,
      });
    }

    const meta = await resolveVideoInfo(videoId);
    res.json({ id: videoId, ...meta });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Download audio to disk via yt-dlp (confined to downloads directory) ─────
router.post('/download', async (req, res) => {
  try {
    const { videoId, outputPath } = req.body || {};
    if (!isValidYouTubeId(videoId) || !outputPath) {
      return res.status(400).json({ error: 'Valid videoId and outputPath filename required' });
    }

    const safeOutPath = resolveSafePathInDir(getDownloadsDir(), String(outputPath));
    if (!safeOutPath) {
      return res.status(400).json({ error: 'Invalid output filename (must reside in downloads directory)' });
    }

    const ytDlpPath = getYtDlpBinary();
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const args = [
      '-f', 'bestaudio[ext=m4a]/bestaudio',
      '--extractor-args', 'youtube:player_client=ios',
      '-o', safeOutPath,
      '--no-playlist',
      '--',
      url,
    ];

    await new Promise((resolve, reject) => {
      execFile(ytDlpPath, args, { timeout: 120000 }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    res.json({ success: true, outputPath: safeOutPath });
  } catch (err) {
    console.error('YouTube download error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Cache flush (useful for debugging) ──────────────────────────────────────
router.delete('/cache', (req, res) => {
  const { videoId } = req.query;
  if (videoId) {
    streamCache.delete(videoId);
    res.json({ cleared: videoId });
  } else {
    streamCache.clear();
    res.json({ cleared: 'all' });
  }
});

router.getYT = getYT;
router.normalizeImageUrl = normalizeImageUrl;
router.extractChannelImage = extractChannelImage;
router.resolveChannelId = resolveChannelId;

module.exports = router;
