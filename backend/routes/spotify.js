const express = require('express');
const fetch = require('node-fetch');
const spotify = require('spotify-url-info')(fetch);
const { SPOTIFY_DOMAINS, validateUpstreamUrl } = require('../utils/security');
const router = express.Router();

router.get('/playlist', async (req, res) => {
  try {
    const { url } = req.query;
    const validUrl = validateUpstreamUrl(url, SPOTIFY_DOMAINS, { requireHttps: true });
    if (!validUrl) {
      return res.status(400).json({ error: 'Valid Spotify HTTPS URL required' });
    }

    console.log(`[Spotify] Fetching metadata for ${validUrl.toString()}`);
    
    // Get tracks from Spotify URL
    const tracks = await spotify.getTracks(validUrl.toString());
    const data = await spotify.getData(validUrl.toString()); // to get playlist title & cover
    
    if (!tracks || tracks.length === 0) {
      return res.status(404).json({ error: 'No tracks found for this URL.' });
    }

    // Format response
    const formattedTracks = tracks.map(track => {
      // spotify-url-info returns artists as an array of objects for tracks
      const artistNames = track.artists ? track.artists.map(a => a.name).join(', ') : track.artist;
      return {
        title: track.name,
        artist: artistNames,
        duration: track.duration_ms ? track.duration_ms / 1000 : 0,
      };
    });

    const playlistMetadata = {
      title: data?.name || data?.title || 'Imported Spotify Playlist',
      cover: data?.coverArt?.sources?.[0]?.url || data?.images?.[0]?.url || '',
      tracks: formattedTracks
    };

    res.json(playlistMetadata);

  } catch (error) {
    console.error('[Spotify] Error fetching playlist:', error.message);
    res.status(500).json({ error: 'Failed to fetch Spotify playlist. Ensure it is a public URL.' });
  }
});

module.exports = router;
