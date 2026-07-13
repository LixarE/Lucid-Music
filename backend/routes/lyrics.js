const express = require('express');
const fetch = require('node-fetch');
const router = express.Router();

const LRCLIB_API = 'https://lrclib.net/api';

// Get synced + plain lyrics
router.get('/', async (req, res) => {
  try {
    const { track, artist, album, duration } = req.query;
    if (!track || !artist) return res.status(400).json({ error: 'track and artist required' });

    const params = new URLSearchParams({ track_name: track, artist_name: artist });
    if (album) params.set('album_name', album);
    if (duration) params.set('duration', duration);

    const url = `${LRCLIB_API}/get?${params}`;
    const response = await fetch(url, {
      headers: { 'Lrclib-Client': 'Lucid Music App v1.0.0' },
    });

    if (response.status === 404) {
      // Try search as fallback
      const searchUrl = `${LRCLIB_API}/search?track_name=${encodeURIComponent(track)}&artist_name=${encodeURIComponent(artist)}`;
      const searchRes = await fetch(searchUrl, {
        headers: { 'Lrclib-Client': 'Lucid Music App v1.0.0' },
      });
      if (!searchRes.ok) return res.status(404).json({ error: 'Lyrics not found' });
      const results = await searchRes.json();
      if (!results || results.length === 0) return res.status(404).json({ error: 'Lyrics not found' });

      const best = results[0];
      return res.json({
        id: best.id,
        trackName: best.trackName,
        artistName: best.artistName,
        albumName: best.albumName,
        duration: best.duration,
        plainLyrics: best.plainLyrics || null,
        syncedLyrics: best.syncedLyrics || null, // LRC format
        hasLyrics: best.hasLyrics,
        instrumental: best.instrumental,
      });
    }

    if (!response.ok) return res.status(response.status).json({ error: 'Lyrics API error' });

    const data = await response.json();
    res.json({
      id: data.id,
      trackName: data.trackName,
      artistName: data.artistName,
      albumName: data.albumName,
      duration: data.duration,
      plainLyrics: data.plainLyrics || null,
      syncedLyrics: data.syncedLyrics || null,
      hasLyrics: data.hasLyrics,
      instrumental: data.instrumental,
    });
  } catch (err) {
    console.error('Lyrics error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Search lyrics
router.get('/search', async (req, res) => {
  try {
    const { q } = req.query;
    const url = `${LRCLIB_API}/search?q=${encodeURIComponent(q)}`;
    const response = await fetch(url, {
      headers: { 'Lrclib-Client': 'Lucid Music App v1.0.0' },
    });
    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
