const express = require('express');
const { db } = require('../database');
const { v4: uuidv4 } = require('uuid');
const { stripProtoPollutionKeys } = require('../utils/security');

const router = express.Router();

// ─── LIKED SONGS ──────────────────────────────────────────────────────────────
router.get('/liked', (req, res) => {
  try {
    const songs = [...db.get('liked_songs')].sort((a, b) => b.liked_at - a.liked_at);
    res.json(songs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/liked', (req, res) => {
  try {
    const song = stripProtoPollutionKeys(req.body);
    if (!song.id) return res.status(400).json({ error: 'song.id required' });
    const liked = db.data.liked_songs;
    const idx = liked.findIndex((s) => s.id === song.id);
    const entry = { ...song, liked_at: Math.floor(Date.now() / 1000) };
    if (idx >= 0) liked[idx] = entry;
    else liked.push(entry);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/liked/:id', (req, res) => {
  try {
    db.data.liked_songs = db.data.liked_songs.filter((s) => s.id !== req.params.id);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/liked/:id', (req, res) => {
  try {
    const song = db.data.liked_songs.find((s) => s.id === req.params.id);
    res.json({ liked: !!song });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── PLAYLISTS ────────────────────────────────────────────────────────────────
router.get('/playlists', (req, res) => {
  try {
    const playlists = [...db.get('playlists')]
      .map((p) => {
        const pSongs = db.data.playlist_songs.filter((s) => s.playlist_id === p.id);
        const images = [...new Set(pSongs.map((s) => s.album_art))].filter(Boolean);
        return { ...p, songCount: pSongs.length, images: images.slice(0, 4) };
      })
      .sort((a, b) => b.updated_at - a.updated_at);
    res.json(playlists);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/playlists', (req, res) => {
  try {
    const { name, description, cover_url } = stripProtoPollutionKeys(req.body);
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Playlist name required' });
    }
    const id = uuidv4();
    const now = Math.floor(Date.now() / 1000);
    const playlist = {
      id,
      name: name.trim(),
      description: typeof description === 'string' ? description : '',
      cover_url: typeof cover_url === 'string' ? cover_url : '',
      created_at: now,
      updated_at: now,
    };
    db.data.playlists.push(playlist);
    db.save();
    res.json(playlist);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/playlists/:id', (req, res) => {
  try {
    const { name, description, cover_url } = stripProtoPollutionKeys(req.body);
    const pl = db.data.playlists.find((p) => p.id === req.params.id);
    if (!pl) return res.status(404).json({ error: 'Not found' });

    if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
      return res.status(400).json({ error: 'Playlist name must be a non-empty string' });
    }

    const now = Math.floor(Date.now() / 1000);
    Object.assign(pl, {
      name: name !== undefined ? name.trim() : pl.name,
      description: description !== undefined ? (typeof description === 'string' ? description : '') : (pl.description || ''),
      cover_url: cover_url !== undefined ? (typeof cover_url === 'string' ? cover_url : '') : (pl.cover_url || ''),
      updated_at: now,
    });
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/playlists/:id', (req, res) => {
  try {
    db.data.playlists = db.data.playlists.filter((p) => p.id !== req.params.id);
    db.data.playlist_songs = db.data.playlist_songs.filter((s) => s.playlist_id !== req.params.id);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/playlists/:id/songs', (req, res) => {
  try {
    const playlist = db.data.playlists.find((p) => p.id === req.params.id);
    if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
    const songs = db.data.playlist_songs
      .filter((s) => s.playlist_id === req.params.id)
      .sort((a, b) => a.position - b.position)
      .map((s) => ({
        id: s.song_id,
        source: s.source,
        title: s.title,
        artist: s.artist,
        album: s.album,
        albumArt: s.album_art,
        duration: s.duration,
        type: 'song',
      }));
    res.json({ playlist, songs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/playlists/:id/songs', (req, res) => {
  try {
    const pl = db.data.playlists.find((p) => p.id === req.params.id);
    if (!pl) return res.status(404).json({ error: 'Playlist not found' });

    const song = stripProtoPollutionKeys(req.body);
    if (typeof song?.id !== 'string' || !song.id.trim()) {
      return res.status(400).json({ error: 'song.id required' });
    }

    const existing = db.data.playlist_songs.filter((s) => s.playlist_id === req.params.id);
    const maxPos = existing.reduce((m, s) => Math.max(m, s.position || 0), 0);
    const now = Math.floor(Date.now() / 1000);

    db.data.playlist_songs = db.data.playlist_songs.filter(
      (s) => !(s.playlist_id === req.params.id && s.song_id === song.id)
    );
    db.data.playlist_songs.push({
      playlist_id: req.params.id,
      song_id: song.id,
      source: song.source || (song.id.length === 11 ? 'ytmusic' : 'jiosaavn'),
      title: song.title,
      artist: song.artist,
      album: song.album || '',
      album_art: song.albumArt || song.image || '',
      duration: song.duration || 0,
      position: maxPos + 1,
      added_at: now,
    });

    pl.updated_at = now;
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/playlists/:id/songs/:songId', (req, res) => {
  try {
    const pl = db.data.playlists.find((p) => p.id === req.params.id);
    if (!pl) return res.status(404).json({ error: 'Playlist not found' });

    db.data.playlist_songs = db.data.playlist_songs.filter(
      (s) => !(s.playlist_id === req.params.id && s.song_id === req.params.songId)
    );
    pl.updated_at = Math.floor(Date.now() / 1000);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── ARTISTS ──────────────────────────────────────────────────────────────────
router.get('/artists', (req, res) => {
  try {
    res.json([...db.get('followed_artists')].sort((a, b) => b.followed_at - a.followed_at));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/artists', (req, res) => {
  try {
    const body = stripProtoPollutionKeys(req.body);
    const { id, name } = body;
    if (!id) return res.status(400).json({ error: 'artist id required' });
    const image_url = body.image_url || body.image || '';
    const source = body.source || (body.type === 'channel' ? 'youtube' : 'jiosaavn');
    const existing = db.data.followed_artists;
    const idx = existing.findIndex((a) => a.id === id);
    const entry = {
      ...body,
      id,
      name,
      image_url,
      image: image_url,
      source,
      followed_at: Math.floor(Date.now() / 1000),
    };
    if (idx >= 0) existing[idx] = entry;
    else existing.push(entry);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/artists/:id', (req, res) => {
  try {
    db.data.followed_artists = db.data.followed_artists.filter((a) => a.id !== req.params.id);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── SAVED ALBUMS ─────────────────────────────────────────────────────────────
router.get('/albums', (req, res) => {
  try {
    res.json([...db.get('saved_albums')].sort((a, b) => b.saved_at - a.saved_at));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/albums', (req, res) => {
  try {
    const body = stripProtoPollutionKeys(req.body);
    if (!body.id) return res.status(400).json({ error: 'album id required' });
    const coverArt = body.coverArt || body.image || body.cover_url || '';
    const album = {
      ...body,
      name: body.name || body.title || '',
      title: body.title || body.name || '',
      coverArt,
      cover_url: coverArt,
      image: coverArt,
      source: body.source || 'jiosaavn',
      saved_at: Math.floor(Date.now() / 1000),
    };
    const idx = db.data.saved_albums.findIndex((a) => a.id === album.id);
    if (idx >= 0) db.data.saved_albums[idx] = album;
    else db.data.saved_albums.push(album);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/albums/:id', (req, res) => {
  try {
    db.data.saved_albums = db.data.saved_albums.filter((a) => a.id !== req.params.id);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── RECENTLY PLAYED ──────────────────────────────────────────────────────────
router.get('/recent', (req, res) => {
  try {
    const parsedLimit = Number(req.query.limit);
    const safeLimit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(100, Math.floor(parsedLimit))) : 20;
    const recent = [...db.get('recently_played')]
      .sort((a, b) => b.played_at - a.played_at)
      .slice(0, safeLimit);
    res.json(recent);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/recent', (req, res) => {
  try {
    const body = stripProtoPollutionKeys(req.body);
    if (!body.id) return res.status(400).json({ error: 'song id required' });
    const song = { ...body, played_at: Math.floor(Date.now() / 1000) };
    db.data.recently_played = db.data.recently_played.filter((s) => s.id !== song.id);
    db.data.recently_played.unshift(song);
    if (db.data.recently_played.length > 100) db.data.recently_played = db.data.recently_played.slice(0, 100);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── SEARCH HISTORY ───────────────────────────────────────────────────────────
router.get('/history', (req, res) => {
  try {
    const history = [...db.get('search_history')]
      .sort((a, b) => b.searched_at - a.searched_at)
      .slice(0, 20)
      .map((h) => h.query);
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/history', (req, res) => {
  try {
    const { query } = req.body || {};
    if (typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'query required' });
    }
    const cleanQuery = query.trim();
    db.data.search_history = db.data.search_history.filter((h) => h.query !== cleanQuery);
    db.data.search_history.unshift({ query: cleanQuery, searched_at: Math.floor(Date.now() / 1000) });
    if (db.data.search_history.length > 50) db.data.search_history = db.data.search_history.slice(0, 50);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/history', (req, res) => {
  try {
    db.data.search_history = [];
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
