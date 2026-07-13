const express = require('express');
const fetch = require('node-fetch');
const CryptoJS = require('crypto-js');
const router = express.Router();

// Decrypt JioSaavn media URLs
function decryptUrl(url) {
  if (!url) return '';
  try {
    const key = CryptoJS.enc.Utf8.parse('38346591');
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(url) },
      key,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
    );
    return decrypted.toString(CryptoJS.enc.Utf8).replace(/_96\.mp4|_160\.mp4/g, '_320.mp4');
  } catch (err) {
    return '';
  }
}

// Fetch official API
async function saavnApi(call, extraParams = '') {
  const url = `https://www.jiosaavn.com/api.php?__call=${call}&_format=json&_marker=0&api_version=4&ctx=web6dot0${extraParams}`;
  console.log("saavnApi fetching:", url);
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'Accept': 'application/json, text/plain, */*',
      'X-Forwarded-For': '122.161.0.0' // Inject Indian IP to bypass geo-blocking on US Render servers
    }
  });
  if (!res.ok) throw new Error(`JioSaavn API error: ${res.status} for url: ${url}`);
  let text = await res.text();
  // Sometimes API returns HTML comments before JSON
  if (text.startsWith('<!--')) {
    text = text.substring(text.indexOf('{'));
  }
  return JSON.parse(text);
}

function parseImage(img) {
  if (!img) return '';
  return img.replace('150x150', '500x500');
}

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
    title: s.title || s.song || s.name || '',
    artist: info.primary_artists || info.artistMap?.primary_artists?.map(a => a.name).join(', ') || s.subtitle || '',
    album: info.album || s.album || '',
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
    title: p.title || p.listname || '',
    subtitle: p.subtitle || p.extra || '',
    image: parseImage(p.image),
    songCount: p.more_info?.song_count || p.songCount || p.songs?.length || 0,
    type: 'playlist'
  };
}

function transformAlbum(a) {
  return {
    id: a.id || a.albumid,
    title: a.title || '',
    subtitle: a.subtitle || a.more_info?.music || '',
    image: parseImage(a.image),
    type: 'album'
  };
}

// Search
router.get('/search', async (req, res) => {
  try {
    const { q, type = 'all', page = 1, limit = 20 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query required' });

    if (type === 'songs') {
      const data = await saavnApi('search.getResults', `&q=${encodeURIComponent(q)}&p=${page}&n=${limit}`);
      const songs = (data.results || []).map(transformSong);
      return res.json({ songs, total: data.total || 0 });
    }

    // For type === 'all' fetch everything concurrently
    const [songsData, albumsData, artistsData, playlistsData] = await Promise.all([
      saavnApi('search.getResults', `&q=${encodeURIComponent(q)}&p=1&n=15`).catch(() => ({})),
      saavnApi('search.getAlbumResults', `&q=${encodeURIComponent(q)}&p=1&n=15`).catch(() => ({})),
      saavnApi('search.getArtistResults', `&q=${encodeURIComponent(q)}&p=1&n=15`).catch(() => ({})),
      saavnApi('search.getPlaylistResults', `&q=${encodeURIComponent(q)}&p=1&n=15`).catch(() => ({}))
    ]);
    
    res.json({
      songs: (songsData.results || []).map(transformSong),
      albums: (albumsData.results || []).map(transformAlbum),
      playlists: (playlistsData.results || []).map(transformPlaylist),
      artists: (artistsData.results || []).map(a => ({
        id: a.id, title: a.title || a.name || a.role, image: parseImage(a.image), type: 'artist'
      }))
    });
  } catch (err) {
    console.error('JioSaavn search error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get song details
router.get('/song/:id', async (req, res) => {
  try {
    const data = await saavnApi('song.getDetails', `&pids=${req.params.id}`);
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
    
    // Transform new trending
    const trendingSongs = (data.new_trending || [])
      .filter(i => i.type === 'song')
      .map(transformSong);
      
    // Transform top playlists
    const topPlaylists = (data.top_playlists || [])
      .map(transformPlaylist);

    // Transform new albums
    const newAlbums = (data.new_albums || [])
      .map(transformAlbum);

    res.json({
      trending: trendingSongs,
      playlists: topPlaylists,
      albums: newAlbums,
      charts: (data.charts || []).map(transformPlaylist)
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
    const trendingSongs = (data.new_trending || [])
      .filter(i => i.type === 'song')
      .map(transformSong);
    res.json(trendingSongs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Album details
router.get('/album/:id', async (req, res) => {
  try {
    const data = await saavnApi('content.getAlbumDetails', `&albumid=${req.params.id}`);
    const album = {
      id: data.id || data.albumid,
      title: data.title,
      artist: data.primary_artists,
      image: parseImage(data.image),
      songs: (data.list || data.songs || []).map(transformSong)
    };
    res.json(album);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Playlist details
router.get('/playlist/:id', async (req, res) => {
  try {
    const data = await saavnApi('playlist.getDetails', `&listid=${req.params.id}`);
    const playlist = {
      id: data.id || data.listid,
      title: data.listname || data.title,
      image: parseImage(data.image),
      songs: (data.list || data.songs || []).map(transformSong)
    };
    res.json(playlist);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Artist details
router.get('/artist/:id', async (req, res) => {
  try {
    const data = await saavnApi('artist.getArtistPageDetails', `&artistId=${req.params.id}&n_song=100&n_album=100`);
    const artist = {
      id: data.artistId || data.id || req.params.id,
      name: data.name,
      image: parseImage(data.image),
      topSongs: toArray(data.topSongs || data.songs).map(transformSong),
      topAlbums: toArray(data.topAlbums || data.albums).map(transformAlbum)
    };
    res.json(artist);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
