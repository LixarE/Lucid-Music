const express = require('express');
const { isValidId } = require('../utils/security');
const { decodeHtml } = require('../utils/html');
const { decryptUrl, saavnApi, parseImage } = require('../services/jiosaavnClient');

const router = express.Router();

function toArray(obj) {
  if (!obj) return [];
  if (Array.isArray(obj)) return obj;
  if (typeof obj === 'object') return Object.values(obj);
  return [];
}

function transformSong(s) {
  const info = s.more_info || s;
  const encryptedUrl = info.encrypted_media_url || s.encrypted_media_url || '';

  return {
    id: s.id,
    source: 'jiosaavn',
    title: decodeHtml(s.title || s.song || s.name || ''),
    artist: decodeHtml(info.primary_artists || info.artistMap?.primary_artists?.map((a) => a.name).join(', ') || s.subtitle || ''),
    album: decodeHtml(info.album || s.album || ''),
    albumArt: parseImage(s.image),
    duration: parseInt(info.duration || s.duration || 0, 10),
    streamUrl: decryptUrl(encryptedUrl),
    language: info.language || s.language || '',
    year: info.year || s.year || '',
    playCount: parseInt(info.play_count || s.play_count || 0, 10),
    type: 'song',
    albumId: info.album_id || s.album_id || s.albumid || info.albumid || '',
  };
}

function transformPlaylist(p) {
  return {
    id: p.id || p.listid,
    title: decodeHtml(p.title || p.listname || ''),
    subtitle: decodeHtml(p.subtitle || p.extra || ''),
    image: parseImage(p.image),
    songCount: p.more_info?.song_count || p.songCount || p.songs?.length || 0,
    type: 'playlist',
  };
}

function transformAlbum(a) {
  const primaryArtists = a.more_info?.artistMap?.primary_artists?.map((x) => x.name).filter(Boolean).join(', ');
  const artistName = decodeHtml(primaryArtists || a.subtitle || a.primary_artists || a.more_info?.music || '');
  return {
    id: a.id || a.albumid,
    title: decodeHtml(a.title || ''),
    artist: artistName,
    subtitle: artistName,
    image: parseImage(a.image),
    year: a.year || a.more_info?.year || '',
    type: 'album',
  };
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
    const data = await saavnApi('webapi.getLaunchData');
    res.json({
      trending: (data.new_trending || []).filter((i) => i.type === 'song').map(transformSong),
      playlists: (data.top_playlists || []).map(transformPlaylist),
      albums: (data.new_albums || []).map(transformAlbum),
      charts: (data.charts || []).map(transformPlaylist),
    });
  } catch (err) {
    console.error('JioSaavn home error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Trending
router.get('/trending', async (req, res) => {
  try {
    const data = await saavnApi('webapi.getLaunchData');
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
    res.json({
      id: data.id || data.listid,
      title: decodeHtml(data.listname || data.title || ''),
      image: parseImage(data.image),
      songs: (data.list || data.songs || []).map(transformSong),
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
