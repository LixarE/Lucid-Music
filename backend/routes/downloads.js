require('../intl-polyfill');
const express = require('express');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const { db, getDownloadsDir } = require('../database');
const { hasYtDlp, pipeYtDlpAudio } = require('../services/ytDlp');
const { getIosStreamUrl, fetchVisionOsAudioResponse } = require('../services/ytStreamResolver');
const {
  JIOSAAVN_MEDIA_DOMAINS,
  validateUpstreamUrl,
  isValidYouTubeId,
  isValidId,
  resolveSafePathInDir,
} = require('../utils/security');

const router = express.Router();

function isExistingDownload(download) {
  if (!download?.file_path) return false;
  const dynamicPath = resolveSafePathInDir(getDownloadsDir(), path.basename(download.file_path));
  return dynamicPath ? fs.existsSync(dynamicPath) : false;
}

function listExistingDownloads() {
  return (db.data.downloads || []).filter(isExistingDownload);
}

function applyEstimatedLengthHeader(res, duration) {
  const num = Number(duration);
  if (duration && Number.isFinite(num) && num > 0) {
    res.setHeader('X-Estimated-Content-Length', Math.round(num * 16500));
  }
}

function pipeUpstreamResponse(req, res, upstreamResponse, mimeType, contentLength, duration, logLabel) {
  res.setHeader('Content-Type', mimeType || 'audio/mp4');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Type, X-Estimated-Content-Length');
  if (contentLength) {
    res.setHeader('Content-Length', contentLength);
  } else {
    applyEstimatedLengthHeader(res, duration);
  }

  upstreamResponse.body.on('error', (streamErr) => {
    console.error(`${logLabel} stream error:`, streamErr.message);
    if (!res.writableEnded) res.end();
  });
  upstreamResponse.body.pipe(res);
  req.on('close', () => {
    if (upstreamResponse.body?.destroy) upstreamResponse.body.destroy();
  });
}

// ─── Status & List Endpoints ─────────────────────────────────────────────────
router.get('/status/:id', (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const download = (db.data.downloads || []).find((d) => d.id === req.params.id);
    const exists = isExistingDownload(download);
    res.json({ downloaded: exists, download: exists ? download : null });
  } catch (err) {
    console.warn('[Downloads] status check error:', err.message);
    res.json({ downloaded: false, download: null });
  }
});

router.get('/', (req, res) => {
  try {
    res.json(listExistingDownloads());
  } catch (err) {
    console.warn('[Downloads] list error:', err.message);
    res.json([]);
  }
});

router.get('/stats', (req, res) => {
  try {
    const list = listExistingDownloads();
    const totalSize = list.reduce((acc, curr) => acc + (curr.file_size || 0), 0);
    res.json({
      count: list.length,
      totalSize,
      totalSizeMB: (totalSize / (1024 * 1024)).toFixed(2),
    });
  } catch (err) {
    console.warn('[Downloads] stats error:', err.message);
    res.json({ count: 0, totalSize: 0, totalSizeMB: '0' });
  }
});

router.delete('/:id', (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const download = (db.data.downloads || []).find((d) => d.id === req.params.id);
    if (download?.file_path) {
      const dynamicPath = resolveSafePathInDir(getDownloadsDir(), path.basename(download.file_path));
      if (dynamicPath && fs.existsSync(dynamicPath)) {
        try {
          fs.unlinkSync(dynamicPath);
        } catch (err) {
          console.warn('[Downloads] failed to unlink file:', err.message);
        }
      }
    }
    db.data.downloads = (db.data.downloads || []).filter((d) => d.id !== req.params.id);
    db.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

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

    pipeUpstreamResponse(
      req,
      res,
      response,
      'audio/mp4',
      response.headers.get('content-length'),
      null,
      '[Downloads JioSaavn]'
    );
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

    // 1. Primary: Direct VISIONOS stream with exact Content-Length
    try {
      const vision = await fetchVisionOsAudioResponse(id);
      if (vision) {
        const cl = vision.upstreamResponse.headers.get('content-length') || vision.streamInfo.filesize;
        return pipeUpstreamResponse(
          req,
          res,
          vision.upstreamResponse,
          vision.streamInfo.mimeType || 'audio/mp4',
          cl,
          duration,
          `[Downloads VISIONOS ${id}]`
        );
      }
    } catch (visionErr) {
      console.warn('[Downloads] VISIONOS stream failed, trying fallback:', visionErr.message);
    }

    // 2. Desktop fallback: yt-dlp if available
    if (hasYtDlp()) {
      const headers = {
        'Access-Control-Expose-Headers': 'Content-Length, Content-Type, X-Estimated-Content-Length',
      };
      const num = Number(duration);
      if (duration && Number.isFinite(num) && num > 0) {
        headers['X-Estimated-Content-Length'] = Math.round(num * 16500);
      }
      return pipeYtDlpAudio(id, req, res, {
        format: 'bestaudio[ext=m4a]/bestaudio/best',
        logPrefix: '[yt-dlp download]',
        headers,
        jsonErrors: true,
      });
    }

    // 3. Last-resort fallback: Innertube iOS client
    const streamInfo = await getIosStreamUrl(id);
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

    pipeUpstreamResponse(
      req,
      res,
      upstreamResponse,
      streamInfo.mimeType || 'audio/mp4',
      streamInfo.filesize,
      duration,
      `[Downloads iOS ${id}]`
    );
  } catch (err) {
    console.error('YouTube download stream error:', err);
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
});

module.exports = router;
