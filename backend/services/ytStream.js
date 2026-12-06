/**
 * Direct YouTube VISIONOS Innertube Audio Stream Resolver
 * Pure JS (node-fetch) — works identically on Windows Desktop and Android (nodejs-mobile).
 * Resolves full-length unthrottled audio streams (~250ms) with no PO-Token 1MB cutoff.
 */

const fetch = require('node-fetch');

const VISIONOS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const VISITOR_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

let cachedVisitorData = null;
let visitorFetchedAt = 0;
let visitorPromise = null;

async function getVisitorData(forceRefresh = false) {
  if (!forceRefresh && cachedVisitorData && (Date.now() - visitorFetchedAt < VISITOR_TTL_MS)) {
    return cachedVisitorData;
  }
  if (!forceRefresh && visitorPromise) {
    return visitorPromise;
  }

  visitorPromise = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch('https://www.youtube.com/sw.js_data', {
        headers: { 'User-Agent': VISIONOS_UA },
        signal: controller.signal,
      });
      clearTimeout(timer);
      const text = await res.text();
      // Extract visitorData token (starts with Cg)
      const match = text.match(/"(Cg[a-zA-Z0-9_%-]{10,})"/);
      let token = match ? match[1] : null;
      if (!token) {
        try {
          const json = JSON.parse(text.replace(/^\)\]\}'\s*/, ''));
          token = json?.[0]?.[2]?.[0]?.[0]?.[13] || null;
        } catch {}
      }
      if (token) {
        cachedVisitorData = token;
        visitorFetchedAt = Date.now();
        console.log('[YTStream] Fetched fresh YouTube visitorData');
        return token;
      }
    } catch (err) {
      console.warn('[YTStream] Failed to fetch visitorData:', err.message);
    } finally {
      visitorPromise = null;
    }
    return cachedVisitorData || '';
  })();

  return visitorPromise;
}

function invalidateVisitorData() {
  cachedVisitorData = null;
  visitorFetchedAt = 0;
}

// Pre-warm visitorData on startup (non-blocking)
getVisitorData().catch(() => {});

function pickBestAudioFormat(formats) {
  const audios = (formats || []).filter(f => f.mimeType && f.mimeType.startsWith('audio/') && f.url);
  if (!audios.length) return null;

  // Prefer original / default audio track (avoids auto-dubbed tracks)
  const original = audios.filter(f =>
    !f.audioTrack ||
    f.audioTrack.audioIsDefault === true ||
    f.audioTrack.displayName?.toLowerCase().includes('original')
  );
  const pool = original.length > 0 ? original : audios;

  // Prefer audio/mp4 (m4a/aac, e.g. itag 140) for universal Android WebView, desktop, and .m4a download compatibility
  const mp4 = pool.filter(f =>
    f.mimeType.includes('audio/mp4') || f.mimeType.includes('mp4a')
  );
  if (mp4.length > 0) {
    mp4.sort((a, b) => (b.averageBitrate || b.bitrate || 0) - (a.averageBitrate || a.bitrate || 0));
    return mp4[0];
  }

  pool.sort((a, b) => (b.averageBitrate || b.bitrate || 0) - (a.averageBitrate || a.bitrate || 0));
  return pool[0];
}

async function fetchVisionOsPlayer(videoId, visitorData) {
  const body = {
    context: {
      client: {
        clientName: 'VISIONOS',
        clientVersion: '1.02',
        deviceMake: 'Apple',
        deviceModel: 'RealityDevice17,1',
        userAgent: VISIONOS_UA,
        osName: 'visionOS',
        osVersion: '26.5.23O471',
        hl: 'en',
        timeZone: 'UTC',
        utcOffsetMinutes: 0,
        ...(visitorData ? { visitorData } : {}),
      },
    },
    videoId,
    playbackContext: {
      contentPlaybackContext: {
        html5Preference: 'HTML5_PREF_WANTS',
      },
    },
    contentCheckOk: true,
    racyCheckOk: true,
  };

  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': VISIONOS_UA,
    'X-YouTube-Client-Name': '101',
    'X-YouTube-Client-Version': '1.02',
    'Origin': 'https://www.youtube.com',
  };
  if (visitorData) {
    headers['X-Goog-Visitor-Id'] = visitorData;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      throw new Error(`Player API HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function getVisionOsStream(videoId, retryCount = 0) {
  try {
    const visitorData = await getVisitorData(retryCount > 0);
    const data = await fetchVisionOsPlayer(videoId, visitorData);
    const status = data?.playabilityStatus?.status;

    if (status !== 'OK') {
      const reason = data?.playabilityStatus?.reason || status || 'UNKNOWN';
      // If bot check / stale visitorData, refresh visitorData once and retry
      if (retryCount === 0 && (status === 'UNPLAYABLE' || status === 'LOGIN_REQUIRED')) {
        console.warn(`[YTStream] VISIONOS ${videoId} returned ${status} (${reason}); refreshing visitorData and retrying...`);
        invalidateVisitorData();
        return getVisionOsStream(videoId, 1);
      }
      console.warn(`[YTStream] VISIONOS ${videoId} unplayable: ${status} (${reason})`);
      return null;
    }

    const best = pickBestAudioFormat(data.streamingData?.adaptiveFormats);
    if (!best || !best.url) {
      console.warn(`[YTStream] VISIONOS ${videoId}: no direct audio formats found`);
      return null;
    }

    const details = data.videoDetails || {};
    const thumbs = details.thumbnail?.thumbnails || [];
    const thumbnail = thumbs[thumbs.length - 1]?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
    const cleanMime = (best.mimeType || 'audio/mp4').split(';')[0].trim();

    console.log(`[YTStream] VISIONOS resolved ${videoId} (itag=${best.itag}, mime=${cleanMime})`);
    return {
      url: best.url,
      mimeType: cleanMime,
      bitrate: best.averageBitrate || best.bitrate || 0,
      filesize: Number(best.contentLength || best.url.match(/[?&]clen=(\d+)/)?.[1] || 0) || undefined,
      method: 'visionos',
      title: details.title || '',
      artist: details.author || '',
      duration: parseInt(details.lengthSeconds || '0', 10) || 0,
      thumbnail,
    };
  } catch (err) {
    console.warn(`[YTStream] VISIONOS error for ${videoId}:`, err.message);
    return null;
  }
}

module.exports = {
  VISIONOS_UA,
  getVisitorData,
  invalidateVisitorData,
  getVisionOsStream,
};
