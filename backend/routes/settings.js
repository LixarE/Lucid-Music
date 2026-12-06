const express = require('express');
const { db } = require('../database');
const { isSafeDownloadDir } = require('../utils/security');
const router = express.Router();
const fs = require('fs');

const ALLOWED_QUALITIES = new Set(['320kbps', '160kbps', '96kbps']);

// Get settings
router.get('/', (req, res) => {
  res.json(db.data.settings || {});
});

// Update settings (strict field whitelist & safe download directory validation)
router.post('/', (req, res) => {
  const raw = req.body && typeof req.body === 'object' ? req.body : {};
  if (!db.data.settings) db.data.settings = {};

  const updates = {};
  if (typeof raw.streamingQuality === 'string' && ALLOWED_QUALITIES.has(raw.streamingQuality)) {
    updates.streamingQuality = raw.streamingQuality;
  }
  if (typeof raw.downloadQuality === 'string' && ALLOWED_QUALITIES.has(raw.downloadQuality)) {
    updates.downloadQuality = raw.downloadQuality;
  }
  if (typeof raw.autoplay === 'boolean') {
    updates.autoplay = raw.autoplay;
  }
  if (raw.downloadLocation !== undefined) {
    if (raw.downloadLocation === '') {
      updates.downloadLocation = '';
    } else if (typeof raw.downloadLocation === 'string') {
      if (!isSafeDownloadDir(raw.downloadLocation)) {
        return res.status(400).json({ error: 'Invalid or restricted download directory path.' });
      }
      try {
        if (!fs.existsSync(raw.downloadLocation)) {
          fs.mkdirSync(raw.downloadLocation, { recursive: true });
        }
        updates.downloadLocation = raw.downloadLocation;
      } catch (e) {
        return res.status(400).json({ error: 'Invalid directory path or permission denied.' });
      }
    } else {
      return res.status(400).json({ error: 'Invalid downloadLocation type.' });
    }
  }

  db.data.settings = { ...db.data.settings, ...updates };
  db.save();
  res.json({ success: true, settings: db.data.settings });
});

module.exports = router;
