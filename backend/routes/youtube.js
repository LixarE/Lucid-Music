const express = require('express');
const { exec } = require('child_process');
const path = require('path');
const fs = require('fs');
const fetch = require('node-fetch');
const router = express.Router();

// Check if yt-dlp is available, install if not
const isWin = process.platform === 'win32';
const ytDlpPath = fs.existsSync(path.join(__dirname, '..', isWin ? 'yt-dlp.exe' : 'yt-dlp')) 
  ? `"${path.join(__dirname, '..', isWin ? 'yt-dlp.exe' : 'yt-dlp')}"` 
  : 'yt-dlp';

function runYtDlp(args) {
  return new Promise((resolve, reject) => {
    exec(`${ytDlpPath} ${args}`, { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      resolve(stdout.trim());
    });
  });
}

const yts = require('yt-search');

// Search YouTube
router.get('/search', async (req, res) => {
  try {
    const { q, limit = 20 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query required' });

    const r = await yts(q);

    const videos = (r.videos || []).slice(0, limit).map(v => ({
      id: v.videoId,
      source: 'youtube',
      title: v.title || '',
      artist: v.author?.name || '',
      album: '',
      albumArt: v.thumbnail || `https://img.youtube.com/vi/${v.videoId}/maxresdefault.jpg`,
      duration: v.seconds || 0,
      viewCount: v.views || 0,
      type: 'video',
    }));

    const channels = (r.channels || []).slice(0, 10).map(c => ({
      id: c.id || c.url?.split('/').pop() || '',
      name: c.name || '',
      image: c.image || c.thumbnail || '',
      type: 'channel',
      source: 'youtube',
      url: c.url,
      subCountLabel: c.subCountLabel || '',
      videoCount: c.videoCount || 0
    }));

    const playlists = (r.playlists || r.lists || []).slice(0, 10).map(p => ({
      id: p.listId,
      title: p.title || '',
      artist: p.author?.name || '',
      image: p.image || p.thumbnail || '',
      songCount: p.videoCount || 0,
      type: 'playlist',
      source: 'youtube',
    }));

    res.json({ results: { videos, channels, playlists } });
  } catch (err) {
    console.error('YouTube search error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get YouTube Channel Videos
router.get('/channel/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Channel ID required' });

    const json = await runYtDlp(
      `https://youtube.com/channel/${id} -J --flat-playlist --playlist-end 30 --no-warnings`
    );

    const parsed = JSON.parse(json);
    const videos = (parsed.entries || []).map(v => ({
      id: v.id,
      source: 'youtube',
      title: v.title || '',
      artist: v.uploader || v.channel || parsed.uploader || '',
      album: '',
      albumArt: v.thumbnail || (v.thumbnails && v.thumbnails.length > 0 ? v.thumbnails[0].url : `https://img.youtube.com/vi/${v.id}/maxresdefault.jpg`),
      duration: v.duration || 0,
      viewCount: v.view_count || 0,
      type: 'video',
    }));

    let image = '';
    if (parsed.thumbnails && parsed.thumbnails.length > 0) {
      // Find avatar uncropped or use last thumbnail (usually highest res)
      const avatar = parsed.thumbnails.find(t => t.id === 'avatar_uncropped');
      image = avatar ? avatar.url : parsed.thumbnails[parsed.thumbnails.length - 1].url;
    }

    res.json({ id, name: parsed.uploader || parsed.title || 'YouTube Channel', image, videos });
  } catch (err) {
    console.error('YouTube channel error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get YouTube Playlist Videos
router.get('/playlist/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Playlist ID required' });

    const json = await runYtDlp(
      `https://youtube.com/playlist?list=${id} -J --flat-playlist --playlist-end 100 --no-warnings`
    );

    const parsed = JSON.parse(json);
    const videos = (parsed.entries || []).map(v => ({
      id: v.id,
      source: 'youtube',
      title: v.title || '',
      artist: v.uploader || v.channel || parsed.uploader || '',
      album: '',
      albumArt: v.thumbnail || (v.thumbnails && v.thumbnails.length > 0 ? v.thumbnails[0].url : `https://img.youtube.com/vi/${v.id}/maxresdefault.jpg`),
      duration: v.duration || 0,
      viewCount: v.view_count || 0,
      type: 'video',
    }));

    let image = '';
    if (parsed.thumbnails && parsed.thumbnails.length > 0) {
      image = parsed.thumbnails[parsed.thumbnails.length - 1].url;
    }

    res.json({ id, title: parsed.title || 'YouTube Playlist', image, songs: videos });
  } catch (err) {
    console.error('YouTube playlist error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get best audio stream URL for a video
router.get('/stream', async (req, res) => {
  try {
    const { videoId } = req.query;
    if (!videoId) return res.status(400).json({ error: 'videoId required' });

    // Get best audio-only stream URL
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const json = await runYtDlp(
      `${url} -f "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio" --extractor-args "youtube:player_client=android,web;player_skip=webpage,configs,js" --dump-json --no-playlist --no-warnings`
    );

    const info = JSON.parse(json);
    const audioFormat = info.requested_formats?.[0] || info;

    res.json({
      id: videoId,
      title: info.title,
      artist: info.uploader || info.channel,
      duration: info.duration,
      thumbnail: info.thumbnail,
      streamUrl: `/api/youtube/proxy?url=${encodeURIComponent(audioFormat.url)}`,
      ext: audioFormat.ext || 'm4a',
      abr: audioFormat.abr,
      asr: audioFormat.asr,
      filesize: audioFormat.filesize,
    });
  } catch (err) {
    console.error('YouTube stream error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

const https = require('https');

// Proxy YouTube stream to bypass CORS
router.get('/proxy', (req, res) => {
  const streamUrl = req.query.url;
  if (!streamUrl) return res.status(400).send('URL required');
  
  const options = {
    headers: {}
  };
  if (req.headers.range) {
    options.headers.range = req.headers.range;
  }

  https.get(streamUrl, options, (proxyRes) => {
    // Copy headers like content-type, content-length, accept-ranges
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  }).on('error', (e) => {
    console.error('Proxy error:', e);
    if (!res.headersSent) res.status(500).send('Proxy error');
  });
});

// Get video info
router.get('/info', async (req, res) => {
  try {
    const { videoId } = req.query;
    if (!videoId) return res.status(400).json({ error: 'videoId required' });

    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const json = await runYtDlp(`${url} --extractor-args "youtube:player_client=android,web;player_skip=webpage,configs,js" --dump-json --no-playlist --no-warnings`);
    const info = JSON.parse(json);

    res.json({
      id: videoId,
      title: info.title,
      artist: info.uploader || info.channel,
      duration: info.duration,
      thumbnail: info.thumbnail,
      viewCount: info.view_count,
      likeCount: info.like_count,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Download audio to disk
router.post('/download', async (req, res) => {
  try {
    const { videoId, outputPath, format = 'm4a' } = req.body;
    if (!videoId || !outputPath) return res.status(400).json({ error: 'videoId and outputPath required' });

    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const output = await runYtDlp(
      `${url} -f "bestaudio[ext=m4a]/bestaudio" --extractor-args "youtube:player_client=android,web;player_skip=webpage,configs,js" --extract-audio --audio-format ${format} --audio-quality 0 -o "${outputPath}" --no-playlist --no-warnings`
    );

    res.json({ success: true, outputPath, output });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
