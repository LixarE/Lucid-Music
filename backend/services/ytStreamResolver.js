const https = require('https');
const fetch = require('node-fetch');
const { Innertube, ClientType } = require('youtubei.js');
const { sharedCache } = require('../safe-cache');
const { VISIONOS_UA, getVisionOsStream, invalidateVisitorData } = require('./ytStream');
const { hasYtDlp, getYtDlpUrl, getYtDlpInfo, pipeYtDlpAudio } = require('./ytDlp');
const { YOUTUBE_MEDIA_DOMAINS, validateUpstreamUrl, isValidYouTubeId } = require('../utils/security');

let yt = null;
let ytPromise = null;
let ytIos = null;
let ytIosPromise = null;

async function getYT() {
  if (yt) return yt;
  if (!ytPromise) {
    ytPromise = Innertube.create({ cache: sharedCache, timezone: 'UTC' })
      .then((client) => {
        yt = client;
        return client;
      })
      .catch((err) => {
        ytPromise = null;
        throw err;
      });
  }
  return ytPromise;
}

async function getYtIos() {
  if (ytIos) return ytIos;
  if (!ytIosPromise) {
    ytIosPromise = Innertube.create({ client_type: ClientType.IOS, cache: sharedCache, timezone: 'UTC' })
      .then((client) => {
        ytIos = client;
        return client;
      })
      .catch((err) => {
        ytIosPromise = null;
        throw err;
      });
  }
  return ytIosPromise;
}

// Pre-warm Innertube clients in background
getYT().catch((err) => console.warn('[YouTube] Innertube pre-warm failed:', err.message));
getYtIos().catch((err) => console.warn('[YouTube] iOS Innertube pre-warm failed:', err.message));

async function getIosStreamUrl(videoId) {
  try {
    const ytClient = await getYtIos();
    const info = await ytClient.getBasicInfo(videoId);
    const formats = info.streaming_data?.adaptive_formats || [];
    const audio = formats.filter((f) => f.has_audio && !f.has_video && f.url);
    if (!audio.length) return null;

    // Filter for original / default audio track
    const originalAudio = audio.filter(
      (f) =>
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

// ─── In-memory stream URL cache (TTL: 4 hours, bounded LRU) ──────────────────
const STREAM_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
const MAX_STREAM_CACHE_SIZE = 150;
const streamCache = new Map();

function getCachedStream(videoId) {
  const entry = streamCache.get(videoId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    streamCache.delete(videoId);
    return null;
  }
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

function deleteCachedStream(videoId) {
  return streamCache.delete(videoId);
}

function clearCachedStreams() {
  streamCache.clear();
}

function chooseBestAudioFormat(info) {
  const formats = info.streaming_data?.adaptive_formats || [];
  const audios = formats.filter((f) => f.has_audio && !f.has_video);
  if (!audios.length) return null;

  const originalAudios = audios.filter(
    (f) =>
      !f.audio_track ||
      f.audio_track.audio_is_default === true ||
      f.audio_track.display_name?.toLowerCase().includes('original')
  );
  const pool = originalAudios.length > 0 ? originalAudios : audios;
  const mp4 = pool.filter(
    (f) => f.mime_type?.includes('mp4') || f.mime_type?.includes('m4a') || f.mime_type?.includes('aac')
  );
  mp4.sort((a, b) => (b.average_bitrate || b.bitrate || 0) - (a.average_bitrate || a.bitrate || 0));
  if (mp4.length > 0) return mp4[0];
  pool.sort((a, b) => (b.average_bitrate || b.bitrate || 0) - (a.average_bitrate || a.bitrate || 0));
  return pool[0] || null;
}

async function resolveStreamUrl(videoId) {
  // 1. Primary (Android & Desktop): Direct VISIONOS Innertube API
  try {
    const visionStream = await getVisionOsStream(videoId);
    if (visionStream?.url) {
      return visionStream;
    }
  } catch (err) {
    console.warn('[YouTube] VISIONOS Innertube failed, trying fallbacks:', err.message);
  }

  // 2. Desktop fallback: yt-dlp if available
  if (hasYtDlp()) {
    try {
      const ytdlpUrl = await getYtDlpUrl(videoId);
      if (ytdlpUrl) {
        console.log(`[YouTube] yt-dlp resolved stream for ${videoId}`);
        return { url: ytdlpUrl, method: 'ytdlp' };
      }
    } catch (err) {
      console.warn('[YouTube] yt-dlp failed, trying iOS/web fallback:', err.message);
    }
  }

  // 3. Fallback: iOS Innertube client
  try {
    const iosStream = await getIosStreamUrl(videoId);
    if (iosStream?.url) {
      return iosStream;
    }
  } catch (err) {
    console.warn('[YouTube] iOS Innertube failed, trying web fallback:', err.message);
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
      } catch (err) {
        console.warn('[YouTube] youtubei.js decipher failed:', err.message);
        url = null;
      }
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
  } catch (err) {
    console.warn('[YouTube] youtubei.js web also failed:', err.message);
  }

  return null;
}

async function resolveVideoInfo(videoId) {
  const ytdlpInfo = await getYtDlpInfo(videoId).catch(() => null);
  if (ytdlpInfo) return ytdlpInfo;

  try {
    const youtube = await getYT();
    const info = await youtube.getBasicInfo(videoId);
    return {
      title: info.basic_info.title || '',
      artist: info.basic_info.author || info.basic_info.channel?.name || '',
      duration: info.basic_info.duration || 0,
      thumbnail: info.basic_info.thumbnail?.[0]?.url || `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
    };
  } catch (err) {
    console.warn(`[YouTube] resolveVideoInfo fallback failed for ${videoId}:`, err.message);
    return {
      title: videoId,
      artist: 'YouTube',
      duration: 0,
      thumbnail: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
    };
  }
}

async function fetchVisionOsAudioResponse(videoId) {
  let streamInfo = await getVisionOsStream(videoId);
  if (!streamInfo?.url) return null;

  let upstreamResponse = await fetch(streamInfo.url, {
    headers: {
      'User-Agent': VISIONOS_UA,
      'Range': 'bytes=0-',
    },
  });

  if (upstreamResponse.status === 403) {
    if (upstreamResponse.body?.destroy) upstreamResponse.body.destroy();
    console.warn(`[YouTube] VISIONOS upstream returned 403 for ${videoId}, refreshing visitorData and retrying...`);
    invalidateVisitorData();
    streamInfo = await getVisionOsStream(videoId, 1);
    if (!streamInfo?.url) return null;
    upstreamResponse = await fetch(streamInfo.url, {
      headers: {
        'User-Agent': VISIONOS_UA,
        'Range': 'bytes=0-',
      },
    });
  }

  if (!upstreamResponse.ok && upstreamResponse.status !== 206) {
    if (upstreamResponse.body?.destroy) upstreamResponse.body.destroy();
    console.warn(`[YouTube] VISIONOS upstream returned ${upstreamResponse.status} for ${videoId}`);
    return null;
  }

  return { streamInfo, upstreamResponse };
}

const USER_AGENTS = {
  visionos: VISIONOS_UA,
  ios: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU OS 17_5 like Mac OS X; en_US)',
  android: 'com.google.android.youtube/19.29.35 (Linux; U; Android 11)',
  default: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
};

function selectUpstreamUserAgent(streamUrl) {
  const lower = streamUrl.toLowerCase();
  if (lower.includes('c=visionos')) return USER_AGENTS.visionos;
  if (lower.includes('c=ios')) return USER_AGENTS.ios;
  if (lower.includes('c=android')) return USER_AGENTS.android;
  return USER_AGENTS.default;
}

function pipeStreamUrl(streamUrl, req, res, redirects = 0, videoId = null) {
  if (redirects > 5) {
    if (!res.headersSent) res.status(502).send('Too many redirects');
    return;
  }

  const parsedUrl = validateUpstreamUrl(streamUrl, YOUTUBE_MEDIA_DOMAINS, { requireHttps: true });
  if (!parsedUrl) {
    if (!res.headersSent) res.status(403).send('Disallowed upstream media URL');
    return;
  }

  const upstreamHeaders = {
    'User-Agent': selectUpstreamUserAgent(streamUrl),
    'Accept': '*/*',
    'Accept-Encoding': 'identity',
    'Connection': 'keep-alive',
  };
  if (req.headers.range) upstreamHeaders['Range'] = req.headers.range;

  const method = req.method === 'HEAD' ? 'HEAD' : 'GET';

  const proxyReq = https.request(parsedUrl.toString(), { method, headers: upstreamHeaders }, async (proxyRes) => {
    if (proxyRes.statusCode >= 300 && proxyRes.statusCode < 400 && proxyRes.headers.location) {
      proxyRes.resume();
      const nextUrl = validateUpstreamUrl(proxyRes.headers.location, YOUTUBE_MEDIA_DOMAINS, { requireHttps: true });
      if (!nextUrl) {
        if (!res.headersSent) res.status(403).send('Disallowed upstream redirect');
        return;
      }
      return pipeStreamUrl(nextUrl.toString(), req, res, redirects + 1, videoId);
    }

    if (proxyRes.statusCode === 403 && videoId && redirects === 0) {
      proxyRes.resume();
      console.warn(`[YouTube proxy] Upstream returned 403 for ${videoId}. Invalidating cache and retrying...`);
      deleteCachedStream(videoId);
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
          return pipeStreamUrl(fresh.url, req, res, 1, null);
        }
      } catch (err) {
        console.error('[YouTube proxy] 403 recovery failed:', err.message);
      }

      if (hasYtDlp() && isValidYouTubeId(videoId)) {
        console.log(`[YouTube proxy] Falling back to direct yt-dlp pipe for ${videoId}`);
        return pipeYtDlpAudio(videoId, req, res, {
          logPrefix: '[yt-dlp proxy fallback]',
          headers: { 'Accept-Ranges': 'none' },
        });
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

  proxyReq.on('error', (err) => {
    console.error('YouTube proxy upstream error:', err.message);
    if (!res.headersSent) res.status(502).send('Upstream error');
  });

  req.on('close', () => proxyReq.destroy());
  proxyReq.end();
}

module.exports = {
  getYT,
  getYtIos,
  getIosStreamUrl,
  getCachedStream,
  setCachedStream,
  deleteCachedStream,
  clearCachedStreams,
  chooseBestAudioFormat,
  resolveStreamUrl,
  resolveVideoInfo,
  fetchVisionOsAudioResponse,
  pipeStreamUrl,
};
