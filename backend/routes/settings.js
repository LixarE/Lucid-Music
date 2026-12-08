const express = require('express');
const fs = require('fs');
const { db } = require('../database');
const { isSafeDownloadDir } = require('../utils/security');

const router = express.Router();

const ALLOWED_QUALITIES = new Set(['320kbps', '160kbps', '96kbps']);

// Get settings
router.get('/', (req, res) => {
  try {
    res.json(db.data.settings || {});
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update settings (strict field whitelist & safe download directory validation)
router.post('/', (req, res) => {
  try {
    const raw = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    if (!db.data.settings) db.data.settings = {};

    const updates = {};
    const rejected = [];

    if (raw.streamingQuality !== undefined) {
      if (typeof raw.streamingQuality === 'string' && ALLOWED_QUALITIES.has(raw.streamingQuality)) {
        updates.streamingQuality = raw.streamingQuality;
      } else {
        rejected.push('streamingQuality');
      }
    }

    if (raw.downloadQuality !== undefined) {
      if (typeof raw.downloadQuality === 'string' && ALLOWED_QUALITIES.has(raw.downloadQuality)) {
        updates.downloadQuality = raw.downloadQuality;
      } else {
        rejected.push('downloadQuality');
      }
    }

    if (raw.autoplay !== undefined) {
      if (typeof raw.autoplay === 'boolean') {
        updates.autoplay = raw.autoplay;
      } else {
        rejected.push('autoplay');
      }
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
        } catch (err) {
          console.warn('[Settings] Failed to prepare downloadLocation:', err.message);
          return res.status(400).json({ error: 'Invalid directory path or permission denied.' });
        }
      } else {
        return res.status(400).json({ error: 'Invalid downloadLocation type.' });
      }
    }

    if (rejected.length > 0) {
      console.warn('[Settings] Rejected invalid settings fields:', rejected.join(', '));
    }

    db.data.settings = { ...db.data.settings, ...updates };
    db.save();
    res.json({ success: true, settings: db.data.settings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
