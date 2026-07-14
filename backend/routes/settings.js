const express = require('express');
const { db } = require('../database');
const router = express.Router();
const fs = require('fs');

// Get settings
router.get('/', (req, res) => {
  res.json(db.data.settings || {});
});

// Update settings
router.post('/', (req, res) => {
  const newSettings = req.body;
  if (!db.data.settings) db.data.settings = {};
  
  if (newSettings.downloadLocation) {
    // Validate directory creation if possible
    try {
      if (!fs.existsSync(newSettings.downloadLocation)) {
        fs.mkdirSync(newSettings.downloadLocation, { recursive: true });
      }
    } catch (e) {
      return res.status(400).json({ error: 'Invalid directory path or permission denied.' });
    }
  }

  db.data.settings = { ...db.data.settings, ...newSettings };
  db.save();
  res.json({ success: true, settings: db.data.settings });
});

module.exports = router;
