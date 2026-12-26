require('../intl-polyfill');
const express = require('express');
const { getDownloadsDir } = require('../database');
const { hasYtDlp, pipeYtDlpAudio, downloadYtDlpAudio } = require('../services/ytDlp');
const {
  getYT,
  getCachedStream,
  setCachedStream,
  deleteCachedStream,
  clearCachedStreams,
  resolveStreamUrl,
  resolveVideoInfo,
  pipeStreamUrl,
} = require('../services/ytStreamResolver');
const {
  normalizeImageUrl,
  extractChannelImage,
  parseVideoItem,
  resolveChannelId,
  toChannelEntry,
  parseSearchResults,
  fetchChannelPayload,
} = require('../utils/youtubeHelpers');
const { generateYouTubeRecommendations } = require('../services/ytRecommendationService');
const {
  getCachedSearch,
  setCachedSearch,
  noteUserSearch,
  noteRateLimit,
} = require('../services/ytRateLimiter');
const {
  YOUTUBE_MEDIA_DOMAINS,
  validateUpstreamUrl,
  isValidYouTubeId,
  isValidId,
  resolveSafePathInDir,
} = require('../utils/security');

const router = express.Router();

function setCorsStreamHeaders(res) {
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
}

// ─── Search YouTube ───────────────────────────────────────────────────────────
router.get('/search', async (req, res) => {
  try {
    const { q, limit = 20 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query required' });

    const maxVideos = Math.max(1, Number(limit) || 20);
    const cached = getCachedSearch(q, maxVideos);
    if (cached) {
      return res.json(cached);
    }

    noteUserSearch();
    const youtube = await getYT();
    const r = await youtube.search(q);
    const { videos, channels, playlists } = parseSearchResults(r.results || []);

    // Only issue a secondary channel search when primary search returned nothing at all
    if (channels.length === 0 && videos.length === 0) {
      try {
        const chSearch = await youtube.search(q, { type: 'channel' });
        for (const ch of (chSearch.results || []).slice(0, 5)) {
          if (ch.id) {
            const name = ch.author?.name || ch.author?.toString() || ch.title?.text || ch.title?.toString() || '';
            channels.push(toChannelEntry(ch, name));
          }
        }
      } catch (err) {
        const chMsg = String(err?.message || '');
        if (/\b(403|429)\b/.test(chMsg)) {
          noteRateLimit();
        }
        console.warn('[YouTube] Channel search fallback failed:', chMsg);
      }
    }

    const payload = {
      results: {
        videos: videos.slice(0, maxVideos),
        channels: channels.slice(0, 10),
        playlists: playlists.slice(0, 10),
      },
    };
    setCachedSearch(q, maxVideos, payload);
    res.json(payload);
  } catch (err) {
    const msg = String(err?.message || '');
    const isRateLimited = /\b(403|429)\b/.test(msg);
    console.error('YouTube search error:', msg);
    if (isRateLimited) {
      noteRateLimit();
      return res.status(429).json({
        error: 'YouTube temporarily blocked search requests from this network (rate limit / automated-query check). Please wait a while and try again.',
        code: 'YOUTUBE_RATE_LIMITED',
      });
    }
    res.status(500).json({ error: msg });
  }
});

// ─── YouTube Music Search ─────────────────────────────────────────────────────
router.get('/music/search', async (req, res) => {
  try {
    const { q, limit = 20 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query required' });

    const maxItems = Math.max(1, Number(limit) || 20);
    const youtube = await getYT();
    const r = await youtube.music.search(q, { type: 'song' });

    const songs = [];
    for (const shelf of r.contents || []) {
      const items = shelf.contents || shelf.results || [];
      for (const item of items) {
        if (!item.id) continue;
        songs.push({
          id: item.id,
          source: 'youtube',
          title: item.title || '',
          artist: item.artists?.map((a) => a.name).join(', ') || item.author || 'Unknown',
          album: item.album?.name || '',
          albumArt: item.thumbnail?.[0]?.url || `https://img.youtube.com/vi/${item.id}/maxresdefault.jpg`,
          duration: item.duration?.seconds || 0,
          type: 'music',
          viewCount: '',
        });
        if (songs.length >= maxItems) break;
      }
      if (songs.length >= maxItems) break;
    }

    res.json({ songs });
  } catch (err) {
    console.warn('[YouTube] Music search failed:', err.message);
    res.status(500).json({ error: err.message, songs: [] });
  }
});

// ─── YouTube Personalized Video Recommendations ───────────────────────────────
router.post('/recommendations', async (req, res) => {
  try {
    const payload = await generateYouTubeRecommendations(req.body || {});
    res.json(payload);
  } catch (err) {
    console.error('[YouTube] Recommendations error:', err.message);
    res.status(500).json({ error: err.message, videos: [] });
  }
});

// ─── YouTube trending music ───────────────────────────────────────────────────
router.get('/trending', async (req, res) => {
  try {
    const youtube = await getYT();
    const r = await youtube.search('trending music');
    const videos = [];
    for (const item of r.results || []) {
      const parsed = parseVideoItem(item);
      if (parsed) {
        videos.push(parsed);
        if (videos.length >= 20) break;
      }
    }
    res.json({ videos });
  } catch (err) {
    console.warn('[YouTube] Trending fetch failed:', err.message);
    res.status(500).json({ error: err.message, videos: [] });
  }
});

// ─── Channel videos ───────────────────────────────────────────────────────────
router.get('/channel/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isValidId(id)) return res.status(400).json({ error: 'Valid Channel ID required' });

    const youtube = await getYT();
    const payload = await fetchChannelPayload(id, youtube);
    if (!payload) return res.status(404).json({ error: 'Channel not found or unavailable' });
    res.json(payload);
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
      .map((v) => parseVideoItem(v, playlist.info?.author?.name || title))
      .filter(Boolean)
      .slice(0, 100);

    res.json({ id, title, image, songs: videos });
  } catch (err) {
    console.error('YouTube playlist error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Stream URL endpoint ──────────────────────────────────────────────────────
router.options('/stream', (req, res) => {
  setCorsStreamHeaders(res);
  res.sendStatus(204);
});

router.get('/stream', async (req, res) => {
  try {
    const { videoId, title, artist } = req.query;
    if (!isValidYouTubeId(videoId)) return res.status(400).json({ error: 'Valid videoId required' });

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

    const streamResult = await resolveStreamUrl(videoId);
    if (!streamResult) {
      return res.status(404).json({ error: 'No audio stream available. YouTube may have blocked this video.' });
    }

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
router.all('/proxy', async (req, res) => {
  if (req.method === 'OPTIONS') {
    setCorsStreamHeaders(res);
    return res.sendStatus(204);
  }

  try {
    const { videoId, url: legacyUrl } = req.query;

    if (legacyUrl) {
      const validLegacy = validateUpstreamUrl(legacyUrl, YOUTUBE_MEDIA_DOMAINS, { requireHttps: true });
      if (!validLegacy) return res.status(403).send('Disallowed proxy URL');
      return pipeStreamUrl(validLegacy.toString(), req, res);
    }

    if (!isValidYouTubeId(videoId)) return res.status(400).send('Valid videoId required');

    let entry = getCachedStream(videoId);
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

    if (entry?.url && (entry.url.startsWith('http://') || entry.url.startsWith('https://'))) {
      return pipeStreamUrl(entry.url, req, res, 0, videoId);
    }

    res.status(500).send('Invalid stream URL in cache');
  } catch (err) {
    console.error('YouTube proxy error:', err.message);
    if (!res.headersSent) res.status(500).send(`Proxy error: ${err.message}`);
  }
});

// ─── Direct yt-dlp / resolver stream pipe ─────────────────────────────────────
router.options('/pipe', (req, res) => {
  setCorsStreamHeaders(res);
  res.sendStatus(204);
});

router.get('/pipe', async (req, res) => {
  const { videoId } = req.query;
  if (!isValidYouTubeId(videoId)) return res.status(400).send('Valid videoId required');

  if (hasYtDlp()) {
    return pipeYtDlpAudio(videoId, req, res, {
      logPrefix: '[yt-dlp pipe]',
      headers: { 'Accept-Ranges': 'none' },
    });
  }

  try {
    const streamInfo = await resolveStreamUrl(videoId);
    if (!streamInfo?.url) return res.status(404).send('Stream not available');
    return pipeStreamUrl(streamInfo.url, req, res, 0, videoId);
  } catch (err) {
    if (!res.headersSent) res.status(500).send(`Pipe error: ${err.message}`);
  }
});

// ─── Video info ───────────────────────────────────────────────────────────────
router.get('/info', async (req, res) => {
  try {
    const { videoId } = req.query;
    if (!isValidYouTubeId(videoId)) return res.status(400).json({ error: 'Valid videoId required' });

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

// ─── Download audio to disk via yt-dlp ────────────────────────────────────────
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

    await downloadYtDlpAudio(videoId, safeOutPath);
    res.json({ success: true, outputPath: safeOutPath });
  } catch (err) {
    console.error('YouTube download error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Cache flush ──────────────────────────────────────────────────────────────
router.delete('/cache', (req, res) => {
  const { videoId } = req.query;
  if (videoId) {
    deleteCachedStream(videoId);
    res.json({ cleared: videoId });
  } else {
    clearCachedStreams();
    res.json({ cleared: 'all' });
  }
});

router.getYT = getYT;
router.normalizeImageUrl = normalizeImageUrl;
router.extractChannelImage = extractChannelImage;
router.resolveChannelId = resolveChannelId;

module.exports = router;
