const express = require('express');
const https = require('https');
const {
  IMAGE_PROXY_DOMAINS,
  validateUpstreamUrl,
  isValidYouTubeId,
  isValidId,
} = require('../utils/security');
const {
  getYTMusic,
  normalizeImage,
  transformSong,
  transformAlbum,
  transformArtist,
  transformPlaylist,
  getAlbumDetails,
  getArtistDetails,
  getPlaylistDetails,
} = require('../services/ytmusicClient');

const router = express.Router();

const FALLBACK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" fill="none">' +
  '<rect width="200" height="200" rx="20" fill="#111128"/>' +
  '<circle cx="100" cy="100" r="50" stroke="#3d5eff" stroke-width="4" fill="none"/>' +
  '<circle cx="100" cy="100" r="15" fill="#3d5eff"/>' +
  '<circle cx="100" cy="100" r="6" fill="white"/></svg>';

// ─── Search ───────────────────────────────────────────────────────────────────
router.get('/search', async (req, res) => {
  try {
    const { q, type = 'all' } = req.query;
    if (!q) return res.status(400).json({ error: 'Query required' });

    const ytm = await getYTMusic();

    if (type === 'songs') {
      const results = await ytm.searchSongs(q);
      return res.json({ songs: results.map(transformSong).filter(Boolean) });
    }
    if (type === 'albums') {
      const results = await ytm.searchAlbums(q);
      return res.json({ albums: results.map(transformAlbum).filter(Boolean) });
    }
    if (type === 'artists') {
      const results = await ytm.searchArtists(q);
      return res.json({ artists: results.map(transformArtist).filter(Boolean) });
    }
    if (type === 'playlists') {
      const results = await ytm.searchPlaylists(q);
      return res.json({ playlists: results.map(transformPlaylist).filter(Boolean) });
    }

    const [songs, albums, artists, playlists] = await Promise.all([
      ytm.searchSongs(q).catch(() => []),
      ytm.searchAlbums(q).catch(() => []),
      ytm.searchArtists(q).catch(() => []),
      ytm.searchPlaylists(q).catch(() => []),
    ]);

    res.json({
      songs: songs.slice(0, 20).map(transformSong).filter(Boolean),
      albums: albums.slice(0, 15).map(transformAlbum).filter(Boolean),
      artists: artists.slice(0, 15).map(transformArtist).filter(Boolean),
      playlists: playlists.slice(0, 15).map(transformPlaylist).filter(Boolean),
    });
  } catch (err) {
    console.error('[YTMusic] search error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Search Suggestions ───────────────────────────────────────────────────────
router.get('/suggestions', async (req, res) => {
  try {
    const { q } = req.query;
    if (!q) return res.json({ suggestions: [] });
    const ytm = await getYTMusic();
    const suggestions = await ytm.getSearchSuggestions(q);
    res.json({ suggestions: suggestions.slice(0, 8) });
  } catch (err) {
    console.warn('[YTMusic] suggestions error:', err.message);
    res.json({ suggestions: [] });
  }
});

// ─── Home / Recommendations ───────────────────────────────────────────────────
router.get('/home', async (req, res) => {
  try {
    const ytm = await getYTMusic();
    const [topSongs, topAlbums, newReleases] = await Promise.all([
      ytm.search('top songs 2024', 'song').catch(() => []),
      ytm.search('best albums 2024', 'album').catch(() => []),
      ytm.search('new releases 2024', 'album').catch(() => []),
    ]);

    res.json({
      trending: topSongs.slice(0, 20).map(transformSong).filter(Boolean),
      albums: topAlbums.slice(0, 10).map(transformAlbum).filter(Boolean),
      newReleases: newReleases.slice(0, 10).map(transformAlbum).filter(Boolean),
    });
  } catch (err) {
    console.error('[YTMusic] home error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Album, Artist, Playlist, Song Details ────────────────────────────────────
router.get('/album/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid album id' });
    res.json(await getAlbumDetails(id));
  } catch (err) {
    console.error('[YTMusic] album error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get('/artist/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid artist id' });
    res.json(await getArtistDetails(id));
  } catch (err) {
    console.error('[YTMusic] artist error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get('/playlist/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid playlist id' });
    res.json(await getPlaylistDetails(id));
  } catch (err) {
    console.error('[YTMusic] playlist error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get('/song/:videoId', async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!isValidYouTubeId(videoId)) return res.status(400).json({ error: 'Invalid videoId' });
    const ytm = await getYTMusic();
    const song = await ytm.getSong(videoId);
    const transformed = transformSong(song);
    if (!transformed) return res.status(404).json({ error: 'Song not found' });
    res.json(transformed);
  } catch (err) {
    console.error('[YTMusic] song error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Health check ─────────────────────────────────────────────────────────────
router.get('/status', async (req, res) => {
  try {
    await getYTMusic();
    res.json({ status: 'ready', provider: 'ytmusic-api' });
  } catch (err) {
    res.status(503).json({ status: 'unavailable', error: err.message });
  }
});

// ─── Image Proxy ──────────────────────────────────────────────────────────────
function sendFallbackSvg(res) {
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(FALLBACK_SVG);
}

router.get('/image-proxy', async (req, res) => {
  const { url, id } = req.query;
  if (id && !isValidYouTubeId(id)) {
    return res.status(400).send('Invalid id');
  }
  const targetUrl = url || (id ? `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` : null);
  if (!targetUrl) return res.status(400).send('url or id required');

  const validUrl = validateUpstreamUrl(targetUrl, IMAGE_PROXY_DOMAINS, { requireHttps: true });
  if (!validUrl) {
    return res.status(403).send('Disallowed image URL host or scheme');
  }

  const fetchImage = (currentUrl, redirectsLeft = 3) => {
    const proxyReq = https.request(currentUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'Referer': 'https://music.youtube.com/',
      },
    }, (proxyRes) => {
      if (proxyRes.statusCode >= 300 && proxyRes.statusCode < 400 && proxyRes.headers.location && redirectsLeft > 0) {
        proxyRes.resume();
        const nextUrl = validateUpstreamUrl(proxyRes.headers.location, IMAGE_PROXY_DOMAINS, { requireHttps: true });
        if (!nextUrl) return sendFallbackSvg(res);
        return fetchImage(nextUrl, redirectsLeft - 1);
      }
      const ctype = proxyRes.headers['content-type'] || 'image/jpeg';
      if (!ctype.startsWith('image/') || ctype.includes('svg')) {
        proxyRes.resume();
        return sendFallbackSvg(res);
      }
      res.setHeader('Content-Type', ctype);
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      proxyRes.pipe(res);
    });
    proxyReq.on('error', () => {
      if (id && !currentUrl.hostname.endsWith('ytimg.com')) {
        return fetchImage(new URL(`https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`), 0);
      }
      sendFallbackSvg(res);
    });
    proxyReq.end();
  };

  try {
    fetchImage(validUrl);
  } catch (err) {
    console.warn('[YTMusic] image-proxy error:', err.message);
    sendFallbackSvg(res);
  }
});

router.getYTMusic = getYTMusic;
router.normalizeImage = normalizeImage;
module.exports = router;
