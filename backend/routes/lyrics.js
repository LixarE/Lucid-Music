const express = require('express');
const fetch = require('node-fetch');
const { cleanTrackTitle } = require('../utils/html');

const router = express.Router();

const LRCLIB_API = 'https://lrclib.net/api';
const LRCLIB_HEADERS = { 'Lrclib-Client': 'Lucid Music App v1.0.0' };

function formatLyricsPayload(entry) {
  return {
    id: entry.id,
    trackName: entry.trackName,
    artistName: entry.artistName,
    albumName: entry.albumName,
    duration: entry.duration,
    plainLyrics: entry.plainLyrics || null,
    syncedLyrics: entry.syncedLyrics || null,
    hasLyrics: entry.hasLyrics,
    instrumental: entry.instrumental,
  };
}

async function searchLrclibByTrack(trackName, artistName) {
  const searchUrl = `${LRCLIB_API}/search?track_name=${encodeURIComponent(trackName)}&artist_name=${encodeURIComponent(artistName)}`;
  const searchRes = await fetch(searchUrl, { headers: LRCLIB_HEADERS });
  if (!searchRes.ok) {
    console.warn(`[Lyrics] fallback search returned HTTP ${searchRes.status}`);
    return [];
  }
  const data = await searchRes.json();
  return Array.isArray(data) ? data : [];
}

// Get synced + plain lyrics
router.get('/', async (req, res) => {
  try {
    const { track, artist, album, duration } = req.query;
    if (!track || !artist) return res.status(400).json({ error: 'track and artist required' });

    const params = new URLSearchParams({ track_name: track, artist_name: artist });
    if (album) params.set('album_name', album);
    if (duration) params.set('duration', duration);

    const response = await fetch(`${LRCLIB_API}/get?${params}`, { headers: LRCLIB_HEADERS });

    if (response.status === 404) {
      const cleaned = cleanTrackTitle(track, { stripFeaturing: true });
      let results = await searchLrclibByTrack(track, artist);

      if (results.length === 0 && cleaned && cleaned !== track) {
        results = await searchLrclibByTrack(cleaned, artist);
      }

      if (results.length === 0) return res.status(404).json({ error: 'Lyrics not found' });
      return res.json(formatLyricsPayload(results[0]));
    }

    if (!response.ok) {
      const msg = await response.text().catch(() => '');
      return res.status(response.status).json({ error: msg || `Lyrics API error (${response.status})` });
    }

    const data = await response.json();
    res.json(formatLyricsPayload(data));
  } catch (err) {
    console.error('Lyrics error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Search lyrics
router.get('/search', async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || typeof q !== 'string' || !q.trim()) {
      return res.status(400).json({ error: 'Query required' });
    }
    const url = `${LRCLIB_API}/search?q=${encodeURIComponent(q.trim())}`;
    const response = await fetch(url, { headers: LRCLIB_HEADERS });
    if (!response.ok) {
      return res.status(response.status).json({ error: `Lyrics search error (${response.status})` });
    }
    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
