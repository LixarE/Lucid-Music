require('../intl-polyfill');
const express = require('express');
const fetch = require('node-fetch');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Innertube, ClientType } = require('youtubei.js');
const { sharedCache } = require('../safe-cache');
const { VISIONOS_UA, getVisionOsStream, invalidateVisitorData } = require('../services/ytStream');
const { db, getDownloadsDir } = require('../database');
const {
  JIOSAAVN_MEDIA_DOMAINS,
  validateUpstreamUrl,
  isValidYouTubeId,
  isValidId,
  resolveSafePathInDir,
} = require('../utils/security');
const router = express.Router();

// ─── Status & List Endpoints ─────────────────────────────────────────────────
router.get('/status/:id', (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const download = (db.data.downloads || []).find(d => d.id === req.params.id);
    let exists = false;
    if (download && download.file_path) {
      const dynamicPath = resolveSafePathInDir(getDownloadsDir(), path.basename(download.file_path));
      exists = dynamicPath ? fs.existsSync(dynamicPath) : false;
    }
    res.json({ downloaded: exists, download: exists ? download : null });
  } catch (e) {
    res.json({ downloaded: false, download: null });
  }
});

router.get('/', (req, res) => {
  try {
    const list = (db.data.downloads || []).filter(d => {
      if (!d.file_path) return false;
      const dynamicPath = resolveSafePathInDir(getDownloadsDir(), path.basename(d.file_path));
      return dynamicPath ? fs.existsSync(dynamicPath) : false;
    });
    res.json(list);
  } catch (e) {
    res.json([]);
  }
});

router.get('/stats', (req, res) => {
  try {
    const list = (db.data.downloads || []).filter(d => {
      if (!d.file_path) return false;
      const dynamicPath = resolveSafePathInDir(getDownloadsDir(), path.basename(d.file_path));
      return dynamicPath ? fs.existsSync(dynamicPath) : false;
    });
    const totalSize = list.reduce((acc, curr) => acc + (curr.file_size || 0), 0);
    res.json({
      count: list.length,
      totalSize,
      totalSizeMB: (totalSize / (1024 * 1024)).toFixed(2)
    });
  } catch (e) {
    res.json({ count: 0, totalSize: 0, totalSizeMB: '0' });
  }
});

router.delete('/:id', (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const download = (db.data.downloads || []).find(d => d.id === req.params.id);
    if (download && download.file_path) {
      const dynamicPath = resolveSafePathInDir(getDownloadsDir(), path.basename(download.file_path));
      if (dynamicPath && fs.existsSync(dynamicPath)) {
        try { fs.unlinkSync(dynamicPath); } catch {}
      }
    }
    db.data.downloads = (db.data.downloads || []).filter(d => d.id !== req.params.id);
    db.save();
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── yt-dlp binary resolution ────────────────────────────────────────────────
function hasYtDlp() {
  const isWin = process.platform === 'win32';
  const binaryName = isWin ? 'yt-dlp.exe' : 'yt-dlp';
  const local = path.join(__dirname, '..', binaryName);
  if (fs.existsSync(local)) return true;
  const here = path.join(__dirname, binaryName);
  if (fs.existsSync(here)) return true;
  return false;
}

function getYtDlpBinary() {
  const isWin = process.platform === 'win32';
  const binaryName = isWin ? 'yt-dlp.exe' : 'yt-dlp';
  const local = path.join(__dirname, '..', binaryName);
  if (fs.existsSync(local)) return local;
  const here = path.join(__dirname, binaryName);
  if (fs.existsSync(here)) return here;
  return isWin ? 'yt-dlp.exe' : 'yt-dlp';
}

// ─── Innertube iOS client for Android/mobile download fallback ───────────────
let ytIos;
async function getYtIos() {
  if (!ytIos) {
    ytIos = await Innertube.create({ client_type: ClientType.IOS, cache: sharedCache, timezone: 'UTC' });
  }
  return ytIos;
}

async function getIosStream(videoId) {
  try {
    const ytClient = await getYtIos();
    const info = await ytClient.getBasicInfo(videoId);
    const formats = info.streaming_data?.adaptive_formats || [];
    const audio = formats.filter(f => f.has_audio && !f.has_video);
    audio.sort((a, b) => (b.average_bitrate || b.bitrate || 0) - (a.average_bitrate || a.bitrate || 0));
    if (audio.length > 0 && audio[0].url) {
      return {
        url: audio[0].url,
        mimeType: audio[0].mime_type,
        filesize: audio[0].content_length,
      };
    }
  } catch (err) {
    console.warn('[Downloads] iOS stream resolution error:', err.message);
  }
  return null;
}

// ─── Stream JioSaavn audio to frontend ───────────────────────────────────────
router.get('/stream/jiosaavn', async (req, res) => {
  try {
    const { streamUrl } = req.query;
    const validUrl = validateUpstreamUrl(streamUrl, JIOSAAVN_MEDIA_DOMAINS, { requireHttps: true });
    if (!validUrl) {
      return res.status(400).json({ error: 'Valid JioSaavn HTTPS streamUrl required' });
    }

    const response = await fetch(validUrl.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.jiosaavn.com' },
      redirect: 'manual',
    });

    if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);

    res.setHeader('Content-Type', 'audio/mp4');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Type, X-Estimated-Content-Length');
    if (response.headers.get('content-length')) {
      res.setHeader('Content-Length', response.headers.get('content-length'));
    }
    response.body.pipe(res);
  } catch (err) {
    console.error('JioSaavn stream error:', err);
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
});

// ─── Stream YouTube audio for download ────────────────────────────────────────
router.get('/stream/youtube', async (req, res) => {
  try {
    const { id, duration } = req.query;
    if (!isValidYouTubeId(id)) return res.status(400).json({ error: 'Valid video id required' });

    // 1. Primary (Android & Desktop): Fast direct VISIONOS stream with exact Content-Length
    try {
      let streamInfo = await getVisionOsStream(id);
      if (streamInfo?.url) {
        let upstreamResponse = await fetch(streamInfo.url, {
          headers: {
            'User-Agent': VISIONOS_UA,
            'Range': 'bytes=0-',
          },
        });

        // Auto-heal 403 once with fresh visitorData
        if (upstreamResponse.status === 403) {
          console.warn(`[Downloads] VISIONOS upstream returned 403 for ${id}, refreshing visitorData and retrying...`);
          invalidateVisitorData();
          streamInfo = await getVisionOsStream(id, 1);
          if (streamInfo?.url) {
            upstreamResponse = await fetch(streamInfo.url, {
              headers: {
                'User-Agent': VISIONOS_UA,
                'Range': 'bytes=0-',
              },
            });
          }
        }

        if (upstreamResponse.ok || upstreamResponse.status === 206) {
          res.setHeader('Content-Type', streamInfo.mimeType || 'audio/mp4');
          res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Type, X-Estimated-Content-Length');
          const cl = upstreamResponse.headers.get('content-length') || streamInfo.filesize;
          if (cl) {
            res.setHeader('Content-Length', cl);
          } else if (duration && !isNaN(Number(duration)) && Number(duration) > 0) {
            res.setHeader('X-Estimated-Content-Length', Math.round(Number(duration) * 16500));
          }

          upstreamResponse.body.on('error', (streamErr) => {
            console.error(`[Downloads] VISIONOS stream error for ${id}:`, streamErr.message);
            if (!res.writableEnded) res.end();
          });
          upstreamResponse.body.pipe(res);
          req.on('close', () => {
            if (upstreamResponse.body?.destroy) upstreamResponse.body.destroy();
          });
          return;
        }
        console.warn(`[Downloads] VISIONOS upstream returned ${upstreamResponse.status}, trying fallback...`);
      }
    } catch (visionErr) {
      console.warn('[Downloads] VISIONOS stream failed, trying fallback:', visionErr.message);
    }

    // 2. Desktop fallback: yt-dlp if available
    if (hasYtDlp()) {
      const ytDlpPath = getYtDlpBinary();
      const ytUrl = `https://www.youtube.com/watch?v=${id}`;

      const args = [
        '-f', 'bestaudio[ext=m4a]/bestaudio/best',
        '-o', '-',
        '--no-playlist',
        '--no-warnings',
        '--no-progress',
        '--',
        ytUrl,
      ];

      res.setHeader('Content-Type', 'audio/mp4');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Type, X-Estimated-Content-Length');
      res.setHeader('Transfer-Encoding', 'chunked');
      if (duration && !isNaN(Number(duration)) && Number(duration) > 0) {
        res.setHeader('X-Estimated-Content-Length', Math.round(Number(duration) * 16500));
      }

      const proc = spawn(ytDlpPath, args);
      proc.stdout.pipe(res);

      proc.stderr.on('data', (data) => {
        const msg = data.toString().trim();
        if (msg) console.warn(`[yt-dlp download] ${msg.slice(0, 200)}`);
      });

      proc.on('error', (err) => {
        console.error('[yt-dlp download] spawn error:', err.message);
        if (!res.headersSent) res.status(500).json({ error: 'yt-dlp error: ' + err.message });
      });

      req.on('close', () => proc.kill());
      return;
    }

    // 3. Last-resort fallback: Innertube iOS client
    const streamInfo = await getIosStream(id);
    if (!streamInfo?.url) {
      return res.status(404).json({ error: 'Audio stream unavailable for download' });
    }

    const upstreamResponse = await fetch(streamInfo.url, {
      headers: {
        'User-Agent': 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU OS 17_5 like Mac OS X; en_US)',
        'Range': 'bytes=0-',
      },
    });

    if (!upstreamResponse.ok && upstreamResponse.status !== 206) {
      throw new Error(`Upstream stream returned ${upstreamResponse.status}`);
    }

    res.setHeader('Content-Type', streamInfo.mimeType || 'audio/mp4');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Type, X-Estimated-Content-Length');
    if (streamInfo.filesize) {
      res.setHeader('Content-Length', streamInfo.filesize);
    } else if (duration && !isNaN(Number(duration)) && Number(duration) > 0) {
      res.setHeader('X-Estimated-Content-Length', Math.round(Number(duration) * 16500));
    }

    upstreamResponse.body.pipe(res);
    req.on('close', () => {
      if (upstreamResponse.body?.destroy) upstreamResponse.body.destroy();
    });
  } catch (err) {
    console.error('YouTube download stream error:', err);
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
});

module.exports = router;
