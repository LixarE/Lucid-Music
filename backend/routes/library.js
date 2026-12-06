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
    const idx = liked.findIndex(s => s.id === song.id);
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
    db.data.liked_songs = db.data.liked_songs.filter(s => s.id !== req.params.id);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/liked/:id', (req, res) => {
  try {
    const song = db.data.liked_songs.find(s => s.id === req.params.id);
    res.json({ liked: !!song });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── PLAYLISTS ─────────────────────────────────────────────────────────────────

router.get('/playlists', (req, res) => {
  try {
    const playlists = [...db.get('playlists')].map(p => {
      const pSongs = db.data.playlist_songs.filter(s => s.playlist_id === p.id);
      const images = [...new Set(pSongs.map(s => s.album_art))].filter(Boolean);
      
      return {
        ...p,
        songCount: pSongs.length,
        images: images.slice(0, 4)
      };
    }).sort((a, b) => b.updated_at - a.updated_at);
    res.json(playlists);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/playlists', (req, res) => {
  try {
    const { name, description, cover_url } = req.body;
    const id = uuidv4();
    const now = Math.floor(Date.now() / 1000);
    const playlist = { id, name, description: description || '', cover_url: cover_url || '', created_at: now, updated_at: now };
    db.data.playlists.push(playlist);
    db.save();
    res.json(playlist);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/playlists/:id', (req, res) => {
  try {
    const { name, description, cover_url } = req.body;
    const now = Math.floor(Date.now() / 1000);
    const pl = db.data.playlists.find(p => p.id === req.params.id);
    if (!pl) return res.status(404).json({ error: 'Not found' });
    Object.assign(pl, { name, description: description || '', cover_url: cover_url || '', updated_at: now });
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/playlists/:id', (req, res) => {
  try {
    db.data.playlists = db.data.playlists.filter(p => p.id !== req.params.id);
    db.data.playlist_songs = db.data.playlist_songs.filter(s => s.playlist_id !== req.params.id);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/playlists/:id/songs', (req, res) => {
  try {
    const playlist = db.data.playlists.find(p => p.id === req.params.id);
    if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
    const songs = db.data.playlist_songs
      .filter(s => s.playlist_id === req.params.id)
      .sort((a, b) => a.position - b.position)
      .map(s => ({
        id: s.song_id,
        source: s.source,
        title: s.title,
        artist: s.artist,
        album: s.album,
        albumArt: s.album_art,
        duration: s.duration,
        type: 'song'
      }));
    res.json({ playlist, songs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/playlists/:id/songs', (req, res) => {
  try {
    const song = req.body;
    const existing = db.data.playlist_songs.filter(s => s.playlist_id === req.params.id);
    const maxPos = existing.reduce((m, s) => Math.max(m, s.position || 0), 0);
    const now = Math.floor(Date.now() / 1000);

    // Remove if exists, then re-add
    db.data.playlist_songs = db.data.playlist_songs.filter(s => !(s.playlist_id === req.params.id && s.song_id === song.id));
    db.data.playlist_songs.push({
      playlist_id: req.params.id,
      song_id: song.id,
      source: song.source || (song.id?.length === 11 ? 'ytmusic' : 'jiosaavn'),
      title: song.title,
      artist: song.artist,
      album: song.album || '',
      album_art: song.albumArt || song.image || '',
      duration: song.duration || 0,
      position: maxPos + 1,
      added_at: now,
    });

    const pl = db.data.playlists.find(p => p.id === req.params.id);
    if (pl) pl.updated_at = now;
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/playlists/:id/songs/:songId', (req, res) => {
  try {
    db.data.playlist_songs = db.data.playlist_songs.filter(
      s => !(s.playlist_id === req.params.id && s.song_id === req.params.songId)
    );
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── ARTISTS ───────────────────────────────────────────────────────────────────

router.get('/artists', (req, res) => {
  res.json([...db.get('followed_artists')].sort((a, b) => b.followed_at - a.followed_at));
});

router.post('/artists', (req, res) => {
  try {
    const body = stripProtoPollutionKeys(req.body);
    const { id, name } = body;
    if (!id) return res.status(400).json({ error: 'artist id required' });
    const image_url = body.image_url || body.image || '';
    const source = body.source || (body.type === 'channel' ? 'youtube' : 'jiosaavn');
    const existing = db.data.followed_artists;
    const idx = existing.findIndex(a => a.id === id);
    const entry = {
      ...body,
      id,
      name,
      image_url,
      image: image_url,
      source,
      followed_at: Math.floor(Date.now() / 1000)
    };
    if (idx >= 0) existing[idx] = entry; else existing.push(entry);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/artists/:id', (req, res) => {
  db.data.followed_artists = db.data.followed_artists.filter(a => a.id !== req.params.id);
  db.save();
  res.json({ success: true });
});

// ─── SAVED ALBUMS ──────────────────────────────────────────────────────────────

router.get('/albums', (req, res) => {
  res.json([...db.get('saved_albums')].sort((a, b) => b.saved_at - a.saved_at));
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
      saved_at: Math.floor(Date.now() / 1000)
    };
    const idx = db.data.saved_albums.findIndex(a => a.id === album.id);
    if (idx >= 0) db.data.saved_albums[idx] = album; else db.data.saved_albums.push(album);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/albums/:id', (req, res) => {
  db.data.saved_albums = db.data.saved_albums.filter(a => a.id !== req.params.id);
  db.save();
  res.json({ success: true });
});

// ─── RECENTLY PLAYED ───────────────────────────────────────────────────────────

router.get('/recent', (req, res) => {
  const { limit = 20 } = req.query;
  const recent = [...db.get('recently_played')].sort((a, b) => b.played_at - a.played_at).slice(0, Number(limit));
  res.json(recent);
});

router.post('/recent', (req, res) => {
  try {
    const body = stripProtoPollutionKeys(req.body);
    if (!body.id) return res.status(400).json({ error: 'song id required' });
    const song = { ...body, played_at: Math.floor(Date.now() / 1000) };
    db.data.recently_played = db.data.recently_played.filter(s => s.id !== song.id);
    db.data.recently_played.unshift(song);
    if (db.data.recently_played.length > 100) db.data.recently_played = db.data.recently_played.slice(0, 100);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── SEARCH HISTORY ────────────────────────────────────────────────────────────

router.get('/history', (req, res) => {
  const history = [...db.get('search_history')].sort((a, b) => b.searched_at - a.searched_at).slice(0, 20).map(h => h.query);
  res.json(history);
});

router.post('/history', (req, res) => {
  const { query } = req.body;
  db.data.search_history = db.data.search_history.filter(h => h.query !== query);
  db.data.search_history.unshift({ query, searched_at: Math.floor(Date.now() / 1000) });
  if (db.data.search_history.length > 50) db.data.search_history = db.data.search_history.slice(0, 50);
  db.save();
  res.json({ success: true });
});

router.delete('/history', (req, res) => {
  db.data.search_history = [];
  db.save();
  res.json({ success: true });
});

module.exports = router;
