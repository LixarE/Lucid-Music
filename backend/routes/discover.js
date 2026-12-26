const express = require('express');
const { isValidId } = require('../utils/security');
const { generateDiscoverHome, getChartById } = require('../services/discoveryService');

const router = express.Router();

const CHART_ID_RE = /^[a-zA-Z0-9_-]+$/;

// POST /api/discover/home
router.post('/home', async (req, res) => {
  try {
    const profile = req.body?.profile || req.body || {};
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim().slice(0, 128) : '';
    const forceRefresh = Boolean(req.body?.forceRefresh);
    const rotationNonce = typeof req.body?.rotationNonce === 'string' || typeof req.body?.rotationNonce === 'number'
      ? String(req.body.rotationNonce).slice(0, 64)
      : '';
    const lastArtist = typeof req.body?.lastArtist === 'string' ? req.body.lastArtist.trim().slice(0, 128) : '';
    const lastGenre = typeof req.body?.lastGenre === 'string' ? req.body.lastGenre.trim().slice(0, 64) : '';
    const recentArtists = Array.isArray(req.body?.recentArtists)
      ? req.body.recentArtists.filter((x) => typeof x === 'string' && x.trim()).slice(-2).map((x) => x.trim().slice(0, 128))
      : [];
    const recentGenres = Array.isArray(req.body?.recentGenres)
      ? req.body.recentGenres.filter((x) => typeof x === 'string' && x.trim()).slice(-2).map((x) => x.trim().slice(0, 64))
      : [];
    const refreshDailyMix =
      typeof req.body?.refreshDailyMix === 'boolean' ? req.body.refreshDailyMix : undefined;
    const refreshNonDaily =
      typeof req.body?.refreshNonDaily === 'boolean' ? req.body.refreshNonDaily : undefined;
    const payload = await generateDiscoverHome(profile, {
      userId,
      forceRefresh,
      rotationNonce,
      lastArtist,
      lastGenre,
      recentArtists,
      recentGenres,
      refreshDailyMix,
      refreshNonDaily,
    });
    res.json(payload);
  } catch (err) {
    console.error('[Discover] home error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/discover/chart/:id
router.get('/chart/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id) || !CHART_ID_RE.test(id)) {
      return res.status(400).json({ error: 'Invalid chart id' });
    }

    const chart = await getChartById(id);
    if (!chart) {
      return res.status(404).json({ error: 'Chart not found or expired' });
    }

    res.json(chart);
  } catch (err) {
    console.error('[Discover] chart error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
