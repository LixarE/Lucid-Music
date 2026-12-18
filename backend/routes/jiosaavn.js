const express = require('express');
const { isValidId } = require('../utils/security');
const { decodeHtml } = require('../utils/html');
const {
  saavnApi,
  parseImage,
  normalizeLanguages,
  toArray,
  transformSong,
  transformPlaylist,
  transformAlbum,
  getHomePayload,
} = require('../services/jiosaavnClient');

const router = express.Router();

function parseLanguagesQuery(raw) {
  if (!raw || typeof raw !== 'string') return undefined;
  const langs = normalizeLanguages(raw.split(','));
  return langs.length > 0 ? langs : undefined;
}

// Search
router.get('/search', async (req, res) => {
  try {
    const { q, type = 'all', page = 1, limit = 20 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query required' });
    const safePage = Math.max(1, Math.min(100, parseInt(page, 10) || 1));
    const safeLimit = Math.max(1, Math.min(50, parseInt(limit, 10) || 20));

    if (type === 'songs') {
      const data = await saavnApi('search.getResults', `&q=${encodeURIComponent(q)}&p=${safePage}&n=${safeLimit}`);
      const songs = (data.results || []).map(transformSong);
      return res.json({ songs, total: data.total || 0 });
    }

    const [songsData, albumsData, artistsData, playlistsData] = await Promise.all([
      saavnApi('search.getResults', `&q=${encodeURIComponent(q)}&p=1&n=15`).catch(() => ({})),
      saavnApi('search.getAlbumResults', `&q=${encodeURIComponent(q)}&p=1&n=15`).catch(() => ({})),
      saavnApi('search.getArtistResults', `&q=${encodeURIComponent(q)}&p=1&n=15`).catch(() => ({})),
      saavnApi('search.getPlaylistResults', `&q=${encodeURIComponent(q)}&p=1&n=15`).catch(() => ({})),
    ]);

    res.json({
      songs: (songsData.results || []).map(transformSong),
      albums: (albumsData.results || []).map(transformAlbum),
      playlists: (playlistsData.results || []).map(transformPlaylist),
      artists: (artistsData.results || []).map((a) => ({
        id: a.id,
        title: decodeHtml(a.title || a.name || a.role),
        image: parseImage(a.image),
        type: 'artist',
      })),
    });
  } catch (err) {
    console.error('JioSaavn search error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get song details
router.get('/song/:id', async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid song id' });
    const data = await saavnApi('song.getDetails', `&pids=${encodeURIComponent(req.params.id)}`);
    const songData = data[req.params.id] || data.songs?.[0];
    if (!songData) return res.status(404).json({ error: 'Song not found' });
    res.json(transformSong(songData));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Home/Discover data
router.get('/home', async (req, res) => {
  try {
    const languages = parseLanguagesQuery(req.query.languages);
    const payload = await getHomePayload(languages);
    res.json(payload);
  } catch (err) {
    console.error('JioSaavn home error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Trending
router.get('/trending', async (req, res) => {
  try {
    const languages = parseLanguagesQuery(req.query.languages);
    const data = await saavnApi(
      'webapi.getLaunchData',
      '',
      languages ? { languages } : {}
    );
    const trendingSongs = (data.new_trending || []).filter((i) => i.type === 'song').map(transformSong);
    res.json(trendingSongs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Album details
router.get('/album/:id', async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid album id' });
    const data = await saavnApi('content.getAlbumDetails', `&albumid=${encodeURIComponent(req.params.id)}`);
    const songs = (data.list || data.songs || []).map(transformSong);
    const primaryArtists = data.more_info?.artistMap?.primary_artists?.map((a) => a.name).filter(Boolean).join(', ');
    const fallbackArtists = data.more_info?.artistMap?.artists?.map((a) => a.name).filter(Boolean).join(', ');
    const artist = decodeHtml(
      data.primary_artists ||
      primaryArtists ||
      data.subtitle ||
      data.more_info?.music ||
      fallbackArtists ||
      songs[0]?.artist ||
      ''
    );

    res.json({
      id: data.id || data.albumid,
      title: decodeHtml(data.title || ''),
      artist,
      subtitle: artist,
      image: parseImage(data.image),
      year: data.year || '',
      songCount: songs.length,
      songs,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Playlist details
router.get('/playlist/:id', async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid playlist id' });
    const data = await saavnApi('playlist.getDetails', `&listid=${encodeURIComponent(req.params.id)}`);
    const songs = (data.list || data.songs || []).map(transformSong);
    res.json({
      id: data.id || data.listid,
      title: decodeHtml(data.listname || data.title || ''),
      image: parseImage(data.image),
      songCount: songs.length,
      songs,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Artist details
router.get('/artist/:id', async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid artist id' });
    let artistId = req.params.id;
    if (isNaN(artistId)) {
      try {
        const decodedName = decodeURIComponent(artistId).trim();
        const searchData = await saavnApi('search.getArtistResults', `&q=${encodeURIComponent(decodedName)}&p=1&n=5`);
        const found = (searchData.results || [])[0];
        if (found?.id) artistId = found.id;
      } catch (searchErr) {
        console.warn('Failed to resolve artist by name:', artistId, searchErr.message);
      }
    }
    const data = await saavnApi('artist.getArtistPageDetails', `&artistId=${encodeURIComponent(artistId)}&n_song=100&n_album=100`);
    res.json({
      id: data.artistId || data.id || artistId,
      name: decodeHtml(data.name || req.params.id || ''),
      image: parseImage(data.image),
      topSongs: toArray(data.topSongs || data.songs).map(transformSong),
      topAlbums: toArray(data.topAlbums || data.albums).map(transformAlbum),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
