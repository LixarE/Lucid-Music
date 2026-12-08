const express = require('express');
const {
  resolveYTMusicCredits,
  resolveYouTubeCredits,
  resolveJioSaavnCredits,
} = require('../services/creditsService');

const router = express.Router();

// Get song credits
router.get('/', async (req, res) => {
  try {
    const { source, isYouTube } = req.query;

    if (source === 'ytmusic') {
      return res.json(await resolveYTMusicCredits(req.query));
    }

    if (source === 'youtube' || isYouTube === 'true') {
      return res.json(await resolveYouTubeCredits(req.query));
    }

    return res.json(await resolveJioSaavnCredits(req.query));
  } catch (err) {
    console.error('Credits error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
