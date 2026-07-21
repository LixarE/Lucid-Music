const express = require('express');
const fetch = require('node-fetch');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const router = express.Router();

// Stream JioSaavn audio to frontend
router.get('/stream/jiosaavn', async (req, res) => {
  try {
    const { streamUrl } = req.query;
    if (!streamUrl) return res.status(400).json({ error: 'streamUrl required' });

    const response = await fetch(streamUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.jiosaavn.com' },
    });
    
    if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
    
    res.setHeader('Content-Type', 'audio/mp4');
    response.body.pipe(res);
  } catch (err) {
    console.error('JioSaavn stream error:', err);
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
});

// Stream YouTube audio to frontend via yt-dlp
router.get('/stream/youtube', (req, res) => {
  try {
    const { id } = req.query;
    if (!id) return res.status(400).json({ error: 'id required' });

    const ytUrl = `https://www.youtube.com/watch?v=${id}`;
    const isWin = process.platform === 'win32';
    const ytDlpPath = fs.existsSync(path.join(__dirname, '..', isWin ? 'yt-dlp.exe' : 'yt-dlp')) 
      ? path.join(__dirname, '..', isWin ? 'yt-dlp.exe' : 'yt-dlp')
      : 'yt-dlp';

    const args = [
      ytUrl,
      '-f', 'bestaudio[ext=m4a]/bestaudio',
      '--extractor-args', 'youtube:player_client=ios',
      '-o', '-', // Output to stdout
      '--no-playlist',
      '--no-warnings',
      '--no-progress'
    ];

    const ytDlpProcess = spawn(ytDlpPath, args);
    
    res.setHeader('Content-Type', 'audio/mp4');
    
    ytDlpProcess.stdout.pipe(res);

    ytDlpProcess.stderr.on('data', (data) => {
      console.log(`yt-dlp stderr: ${data}`);
    });

    ytDlpProcess.on('close', (code) => {
      if (code !== 0) {
        console.error(`yt-dlp process exited with code ${code}`);
      }
    });

  } catch (err) {
    console.error('YouTube stream error:', err);
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
});

module.exports = router;
