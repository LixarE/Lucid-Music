const express = require('express');
const { isValidId } = require('../utils/security');
const { generateDiscoverHome, getChartById } = require('../services/discoveryService');

const router = express.Router();

const CHART_ID_RE = /^[a-zA-Z0-9_-]+$/;

// POST /api/discover/home
router.post('/home', async (req, res) => {
  try {
    const profile = req.body?.profile || req.body || {};
    const forceRefresh = Boolean(req.body?.forceRefresh);
    const payload = await generateDiscoverHome(profile, { forceRefresh });
    res.json(payload);
  } catch (err) {
    console.error('[Discover] home error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/discover/chart/:id
router.get('/chart/:id', (req, res) => {
  const { id } = req.params;
  if (!isValidId(id) || !CHART_ID_RE.test(id)) {
    return res.status(400).json({ error: 'Invalid chart id' });
  }

  const chart = getChartById(id);
  if (!chart) {
    return res.status(404).json({ error: 'Chart not found or expired' });
  }

  res.json(chart);
});

module.exports = router;
