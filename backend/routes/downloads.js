const express = require('express');
const { db, getDownloadsDir } = require('../database');
const path = require('path');
const fs = require('fs');
const fetch = require('node-fetch');
const { exec } = require('child_process');
const router = express.Router();

function sanitizeFilename(name) {
  return (name || 'unknown').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').substring(0, 80);
}

// Get all downloads
router.get('/', (req, res) => {
  try {
    const downloads = [...db.get('downloads')].sort((a, b) => b.downloaded_at - a.downloaded_at);
    res.json(downloads);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get download status
router.get('/status/:id', (req, res) => {
  const download = db.data.downloads.find(d => d.id === req.params.id);
  let exists = false;
  if (download && download.file_path) {
    const dynamicPath = path.join(getDownloadsDir(), path.basename(download.file_path));
    exists = fs.existsSync(dynamicPath);
  }
  res.json({ downloaded: exists, download: download || null });
});

// Storage stats
router.get('/stats', (req, res) => {
  const downloads = db.get('downloads');
  const totalSize = downloads.reduce((sum, d) => sum + (d.file_size || 0), 0);
  res.json({ count: downloads.length, totalSize, totalSizeMB: (totalSize / (1024 * 1024)).toFixed(2) });
});

// Download JioSaavn song
router.post('/jiosaavn', async (req, res) => {
  try {
    const { id, title, artist, album, albumArt, duration, streamUrl } = req.body;
    if (!id || !streamUrl) return res.status(400).json({ error: 'id and streamUrl required' });

    const existing = db.data.downloads.find(d => d.id === id);
    if (existing && fs.existsSync(existing.file_path)) {
      return res.json({ success: true, alreadyExists: true, download: existing });
    }

    const filename = `${sanitizeFilename(title)}_${sanitizeFilename(artist)}_${id}.m4a`;
    const outputPath = path.join(getDownloadsDir(), filename);

    res.json({ success: true, message: 'Download started', id });

    (async () => {
      try {
        const response = await fetch(streamUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.jiosaavn.com' },
        });
        if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);

        const chunks = [];
        for await (const chunk of response.body) chunks.push(chunk);
        const buffer = Buffer.concat(chunks);
        fs.writeFileSync(outputPath, buffer);

        const entry = {
          id, source: 'jiosaavn', title, artist, album: album || '',
          albumArt: albumArt || '', duration: duration || 0,
          file_path: outputPath, file_size: buffer.length,
          quality: '320kbps', format: 'm4a',
          downloaded_at: Math.floor(Date.now() / 1000),
          play_count: 0, last_played: null,
        };
        db.data.downloads = db.data.downloads.filter(d => d.id !== id);
        db.data.downloads.push(entry);
        db.save();
        console.log(`✓ Downloaded: ${title} - ${artist}`);
      } catch (err) {
        console.error('Download failed:', err.message);
      }
    })();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Download YouTube song via yt-dlp
router.post('/youtube', (req, res) => {
  try {
    const { id, title, artist, album, albumArt, duration } = req.body;
    if (!id) return res.status(400).json({ error: 'id required' });

    const existing = db.data.downloads.find(d => d.id === id);
    if (existing && fs.existsSync(existing.file_path)) {
      return res.json({ success: true, alreadyExists: true, download: existing });
    }

    const safeTitle = sanitizeFilename(title || 'Unknown');
    const safeArtist = sanitizeFilename(artist || 'Unknown');
    const outputTemplate = path.join(getDownloadsDir(), `${safeTitle}_${safeArtist}_${id}.%(ext)s`);
    const finalPath = path.join(getDownloadsDir(), `${safeTitle}_${safeArtist}_${id}.m4a`);

    res.json({ success: true, message: 'Download started', id });

    const ytUrl = `https://www.youtube.com/watch?v=${id}`;
    const isWin = process.platform === 'win32';
    const ytDlpPath = fs.existsSync(path.join(__dirname, '..', isWin ? 'yt-dlp.exe' : 'yt-dlp')) 
      ? `"${path.join(__dirname, '..', isWin ? 'yt-dlp.exe' : 'yt-dlp')}"` 
      : 'yt-dlp';
    const cmd = `${ytDlpPath} "${ytUrl}" -f "bestaudio[ext=m4a]/bestaudio" --extractor-args "youtube:player_client=ios" --extract-audio --audio-format m4a --audio-quality 0 -o "${outputTemplate}" --no-playlist --no-warnings --no-progress --rm-cache-dir`;

    exec(cmd, { maxBuffer: 100 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { console.error('yt-dlp error:', stderr); return; }
      const fileSize = fs.existsSync(finalPath) ? fs.statSync(finalPath).size : 0;
      const entry = {
        id, source: 'youtube', title: title || 'Unknown', artist: artist || 'Unknown',
        album: album || '', albumArt: albumArt || '', duration: duration || 0,
        file_path: finalPath, file_size: fileSize, quality: 'best', format: 'm4a',
        downloaded_at: Math.floor(Date.now() / 1000), play_count: 0, last_played: null,
      };
      db.data.downloads = db.data.downloads.filter(d => d.id !== id);
      db.data.downloads.push(entry);
      db.save();
      console.log(`✓ Downloaded: ${title} - ${artist}`);
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a download
router.delete('/:id', (req, res) => {
  try {
    const download = db.data.downloads.find(d => d.id === req.params.id);
    if (!download) return res.status(404).json({ error: 'Not found' });
    if (download.file_path && fs.existsSync(download.file_path)) fs.unlinkSync(download.file_path);
    db.data.downloads = db.data.downloads.filter(d => d.id !== req.params.id);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Stream downloaded file with range support
router.get('/stream/:id', (req, res) => {
  try {
    const download = db.data.downloads.find(d => d.id === req.params.id);
    if (!download) return res.status(404).json({ error: 'Not found' });
    
    const dynamicPath = download.file_path ? path.join(getDownloadsDir(), path.basename(download.file_path)) : null;

    if (!dynamicPath || !fs.existsSync(dynamicPath)) {
      db.data.downloads = db.data.downloads.filter(d => d.id !== req.params.id);
      db.save();
      return res.status(404).json({ error: 'File not found on disk' });
    }

    const stat = fs.statSync(dynamicPath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
      const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(startStr, 10);
      const end = endStr ? parseInt(endStr, 10) : fileSize - 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': 'audio/mp4',
      });
      fs.createReadStream(dynamicPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Length': fileSize, 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes' });
      fs.createReadStream(dynamicPath).pipe(res);
    }

    download.play_count = (download.play_count || 0) + 1;
    download.last_played = Math.floor(Date.now() / 1000);
    db.save();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
