/**
 * YouTube Music API route — powered by ytmusic-api (unofficial YTMusic InnerTube scraper)
 * Provides: search, home, album, artist, playlist, song details
 * Streaming is handled by the existing /api/youtube/stream endpoint (youtubei.js / yt-dlp)
 */

const express = require('express');
const router = express.Router();
const https = require('https');
const {
  IMAGE_PROXY_DOMAINS,
  validateUpstreamUrl,
  isValidYouTubeId,
  isValidId,
} = require('../utils/security');

// ytmusic-api is an ESM package; require a CommonJS-compatible dynamic import wrapper
let ytmusicInstance = null;
let ytmusicInitPromise = null;

function decodeHtml(str) {
  if (!str || typeof str !== 'string') return str || '';
  let prev = '';
  let res = str;
  while (res !== prev && res.includes('&')) {
    prev = res;
    res = res
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }
  return res.trim();
}

const FALLBACK_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" fill="none"><rect width="200" height="200" rx="20" fill="#111128"/><circle cx="100" cy="100" r="50" stroke="#3d5eff" stroke-width="4" fill="none"/><circle cx="100" cy="100" r="15" fill="#3d5eff"/><circle cx="100" cy="100" r="6" fill="white"/></svg>';

function normalizeImage(thumbnails) {
  if (!thumbnails) return '';
  let url = '';
  if (typeof thumbnails === 'string') {
    url = thumbnails;
  } else if (Array.isArray(thumbnails) && thumbnails.length > 0) {
    // Pick the largest/highest resolution thumbnail provided by YouTube Music
    const sorted = [...thumbnails].sort((a, b) => (b.width || 0) - (a.width || 0));
    url = sorted[0]?.url || thumbnails[0]?.url || '';
  } else if (thumbnails.url) {
    url = thumbnails.url;
  }

  if (!url) return '';
  if (url.startsWith('//')) url = `https:${url}`;
  return url;
}

async function getYTMusic() {
  if (ytmusicInstance) return ytmusicInstance;
  if (ytmusicInitPromise) return ytmusicInitPromise;

  ytmusicInitPromise = (async () => {
    try {
      // ytmusic-api is ESM — use dynamic import
      const mod = await import('ytmusic-api');
      const YTMusic = mod.default || mod;
      const client = new YTMusic();
      await client.initialize();
      ytmusicInstance = client;
      console.log('[YTMusic] ytmusic-api client initialized');
      return client;
    } catch (err) {
      console.error('[YTMusic] Failed to initialize ytmusic-api:', err.message);
      ytmusicInitPromise = null;
      throw err;
    }
  })();

  return ytmusicInitPromise;
}

// Pre-warm the client on startup (non-blocking)
getYTMusic().catch(() => {});

// ─── Helper: transform a song/video result ───────────────────────────────────
function transformSong(item) {
  if (!item) return null;
  const videoId = item.videoId || item.id || '';
  if (!videoId) return null;

  const thumbnails = item.thumbnails || item.thumbnail;
  const albumArt = normalizeImage(thumbnails) ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const artists = item.artists || [];
  const fallbackArtist = typeof item.artist === 'string' ? item.artist : (item.artist?.name || item.author || 'Unknown');
  const artist = artists.map(a => decodeHtml(a.name || '')).filter(Boolean).join(', ')
    || decodeHtml(fallbackArtist);

  const albumName = item.album?.name || (typeof item.album === 'string' ? item.album : '');

  return {
    id: videoId,
    source: 'ytmusic',
    title: decodeHtml(item.name || item.title || ''),
    artist,
    album: decodeHtml(albumName),
    albumArt,
    duration: item.duration?.totalSeconds || item.duration || 0,
    type: 'music',
    // Extra YTM-specific fields
    albumId: item.album?.albumId || '',
    artistId: artists[0]?.artistId || item.artist?.artistId || '',
  };
}

function transformAlbum(item) {
  if (!item) return null;
  const id = item.albumId || item.id || '';
  const thumbnails = item.thumbnails || item.thumbnail;
  const image = normalizeImage(thumbnails);

  const artists = item.artists || [];
  const fallbackArtist = typeof item.artist === 'string' ? item.artist : (item.artist?.name || '');
  const artist = artists.map(a => decodeHtml(a.name || '')).filter(Boolean).join(', ')
    || decodeHtml(fallbackArtist);

  return {
    id,
    source: 'ytmusic',
    name: decodeHtml(item.name || item.title || ''),
    artist,
    coverArt: image,
    year: item.year ? String(item.year) : '',
    type: 'album',
  };
}

function transformArtist(item) {
  if (!item) return null;
  const id = item.artistId || item.id || '';
  const thumbnails = item.thumbnails || item.thumbnail;
  const image = normalizeImage(thumbnails);

  return {
    id,
    source: 'ytmusic',
    name: decodeHtml(item.name || item.title || ''),
    image,
    type: 'artist',
  };
}

function transformPlaylist(item) {
  if (!item) return null;
  const id = item.playlistId || item.id || '';
  const thumbnails = item.thumbnails || item.thumbnail;
  const image = normalizeImage(thumbnails);

  return {
    id,
    source: 'ytmusic',
    name: decodeHtml(item.name || item.title || ''),
    coverArt: image,
    songCount: item.trackCount || item.songCount || 0,
    type: 'playlist',
  };
}

// ─── Search ───────────────────────────────────────────────────────────────────
// GET /api/ytmusic/search?q=...&type=songs|albums|artists|playlists|all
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

    // 'all' — search all categories concurrently using dedicated methods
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
    res.json({ suggestions: [] });
  }
});

// ─── Home / Recommendations ───────────────────────────────────────────────────
router.get('/home', async (req, res) => {
  try {
    const ytm = await getYTMusic();

    // Use search for popular categories as a home-feed approximation
    // (unauthenticated home requires cookies; this gives consistent results)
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

// ─── Album details ────────────────────────────────────────────────────────────
router.get('/album/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid album id' });
    const ytm = await getYTMusic();
    const album = await ytm.getAlbum(id);

    const thumbnails = album.thumbnails || album.thumbnail;
    const image = normalizeImage(thumbnails);
    const artists = album.artists || [];
    const fallbackArtist = typeof album.artist === 'string' ? album.artist : (album.artist?.name || '');
    const artist = artists.map(a => decodeHtml(a.name || '')).filter(Boolean).join(', ') || decodeHtml(fallbackArtist) || '';
    const albumName = decodeHtml(album.name || album.title || '');

    const songs = (album.songs || album.tracks || [])
      .map(transformSong)
      .filter(Boolean)
      .map(s => ({
        ...s,
        album: s.album || albumName,
        albumId: s.albumId || id,
        albumArt: (!s.albumArt || s.albumArt.includes('i.ytimg.com')) && image ? image : s.albumArt,
        artist: (!s.artist || s.artist === 'Unknown') && artist ? artist : s.artist,
      }));

    res.json({
      id,
      source: 'ytmusic',
      name: albumName,
      artist,
      coverArt: image,
      year: album.year ? String(album.year) : '',
      songs,
      type: 'album',
    });
  } catch (err) {
    console.error('[YTMusic] album error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Artist details (fetches ALL songs + ALL albums/singles like JioSaavn) ───
const artistCache = new Map();
const ARTIST_CACHE_TTL_MS = 5 * 60 * 1000;

router.get('/artist/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid artist id' });
    const cached = artistCache.get(id);
    if (cached && (Date.now() - cached.ts < ARTIST_CACHE_TTL_MS)) {
      return res.json(cached.data);
    }

    const ytm = await getYTMusic();
    const [artist, allSongsRaw, allAlbumsRaw] = await Promise.all([
      ytm.getArtist(id),
      ytm.getArtistSongs(id).catch(err => {
        console.warn(`[YTMusic] getArtistSongs(${id}) warning:`, err.message);
        return [];
      }),
      ytm.getArtistAlbums(id).catch(err => {
        console.warn(`[YTMusic] getArtistAlbums(${id}) warning:`, err.message);
        return [];
      }),
    ]);

    const thumbnails = artist.thumbnails || artist.thumbnail;
    const image = normalizeImage(thumbnails);
    const artistName = decodeHtml(artist.name || '');

    // Merge all songs (getArtistSongs returns full catalog in popularity order; merge with topSongs as fallback)
    const songMap = new Map();
    const songSources = [
      ...(Array.isArray(allSongsRaw) ? allSongsRaw : []),
      ...(artist.topSongs || []),
      ...(artist.songs || []),
    ];
    for (const s of songSources) {
      const transformed = transformSong(s);
      if (transformed && !songMap.has(transformed.id)) {
        if (!transformed.artist || transformed.artist === 'Unknown') {
          transformed.artist = artistName;
        }
        songMap.set(transformed.id, transformed);
      }
    }
    const topSongs = Array.from(songMap.values());

    // Merge all albums + singles/EPs (deduplicated by albumId)
    const albumMap = new Map();
    const albumSources = [
      ...(Array.isArray(allAlbumsRaw) ? allAlbumsRaw : []),
      ...(artist.topAlbums || []),
      ...(artist.albums || []),
      ...(artist.topSingles || []),
    ];
    for (const a of albumSources) {
      const transformed = transformAlbum(a);
      if (transformed && transformed.id && !albumMap.has(transformed.id)) {
        if (!transformed.artist) {
          transformed.artist = artistName;
        }
        albumMap.set(transformed.id, transformed);
      }
    }
    const topAlbums = Array.from(albumMap.values());

    const payload = {
      id,
      source: 'ytmusic',
      name: artistName,
      image,
      bio: artist.description || '',
      topSongs,
      topAlbums,
      albums: topAlbums,
      type: 'artist',
    };

    if (artistCache.size >= 50) {
      const oldestKey = artistCache.keys().next().value;
      if (oldestKey) artistCache.delete(oldestKey);
    }
    artistCache.set(id, { ts: Date.now(), data: payload });

    console.log(`[YTMusic] Artist "${artistName}" (${id}): ${topSongs.length} songs, ${topAlbums.length} albums/singles`);
    res.json(payload);
  } catch (err) {
    console.error('[YTMusic] artist error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Playlist details ─────────────────────────────────────────────────────────
router.get('/playlist/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid playlist id' });
    const ytm = await getYTMusic();
    const [playlist, rawVideos] = await Promise.all([
      ytm.getPlaylist(id).catch(() => ({})),
      ytm.getPlaylistVideos(id).catch(() => []),
    ]);

    const thumbnails = playlist.thumbnails || playlist.thumbnail;
    const image = normalizeImage(thumbnails);

    const songs = (rawVideos.length > 0 ? rawVideos : (playlist.songs || playlist.tracks || []))
      .map(transformSong).filter(Boolean);

    res.json({
      id,
      source: 'ytmusic',
      name: decodeHtml(playlist.name || playlist.title || ''),
      title: decodeHtml(playlist.name || playlist.title || ''),
      coverArt: image,
      image,
      description: playlist.description || '',
      songCount: songs.length,
      songs,
      type: 'playlist',
    });
  } catch (err) {
    console.error('[YTMusic] playlist error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Song / Video details (via videoId) ──────────────────────────────────────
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

// ─── Image Proxy (handles Google/YT images with strict domain allowlist) ─────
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
    sendFallbackSvg(res);
  }
});

router.getYTMusic = getYTMusic;
router.normalizeImage = normalizeImage;
module.exports = router;
