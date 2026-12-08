const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { isValidYouTubeId } = require('../utils/security');

const YT_DLP_AUDIO_FORMAT =
  'ba[format_id*=-original]/ba[format_note*=original]/ba[format_note*=default]/bestaudio[ext=m4a]/bestaudio/best';

function getBinaryName() {
  return process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
}

function getCandidatePaths() {
  const binaryName = getBinaryName();
  return [
    path.join(__dirname, '..', binaryName),
    path.join(__dirname, binaryName),
  ];
}

function hasYtDlp() {
  return getCandidatePaths().some((p) => fs.existsSync(p));
}

function getYtDlpBinary() {
  for (const candidate of getCandidatePaths()) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return getBinaryName();
}

function buildWatchUrl(videoId) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

async function getYtDlpUrl(videoId, timeoutMs = 20000) {
  if (!hasYtDlp() || !isValidYouTubeId(videoId)) return null;
  const ytDlpPath = getYtDlpBinary();
  const url = buildWatchUrl(videoId);

  return new Promise((resolve) => {
    const args = [
      '-f', YT_DLP_AUDIO_FORMAT,
      '-g',
      '--no-playlist',
      '--no-warnings',
      '--',
      url,
    ];

    let proc;
    const timer = setTimeout(() => {
      if (proc) proc.kill();
      console.warn(`yt-dlp timed out for ${videoId}`);
      resolve(null);
    }, timeoutMs);

    proc = execFile(ytDlpPath, args, { timeout: timeoutMs + 2000 }, (err, stdout) => {
      clearTimeout(timer);
      if (err) {
        console.warn('yt-dlp error:', err.message?.slice(0, 200));
        return resolve(null);
      }
      const lines = stdout.trim().split('\n').filter(Boolean);
      resolve(lines[0] || null);
    });
  });
}

async function getYtDlpInfo(videoId, timeoutMs = 15000) {
  if (!hasYtDlp() || !isValidYouTubeId(videoId)) return null;
  const ytDlpPath = getYtDlpBinary();
  const url = buildWatchUrl(videoId);

  return new Promise((resolve) => {
    const args = [
      '--print', '%(title)s\n%(uploader)s\n%(duration)s\n%(thumbnail)s',
      '--no-playlist',
      '--no-warnings',
      '--',
      url,
    ];

    let proc;
    const timer = setTimeout(() => {
      if (proc) proc.kill();
      resolve(null);
    }, timeoutMs);

    proc = execFile(ytDlpPath, args, { timeout: timeoutMs + 2000 }, (err, stdout) => {
      clearTimeout(timer);
      if (err) return resolve(null);
      const lines = stdout.trim().split('\n');
      if (lines.length < 2) return resolve(null);
      resolve({
        title: lines[0] || '',
        artist: lines[1] || '',
        duration: parseInt(lines[2] || '0', 10) || 0,
        thumbnail: lines[3] || '',
      });
    });
  });
}

function pipeYtDlpAudio(videoId, req, res, opts = {}) {
  const {
    format = YT_DLP_AUDIO_FORMAT,
    logPrefix = '[yt-dlp pipe]',
    headers = {},
    jsonErrors = false,
  } = opts;

  if (!isValidYouTubeId(videoId)) {
    if (!res.headersSent) {
      return jsonErrors
        ? res.status(400).json({ error: 'Valid videoId required' })
        : res.status(400).send('Valid videoId required');
    }
    return;
  }

  const ytDlpPath = getYtDlpBinary();
  const args = [
    '-f', format,
    '-o', '-',
    '--no-playlist',
    '--no-warnings',
    '--no-progress',
    '--',
    buildWatchUrl(videoId),
  ];

  res.setHeader('Content-Type', 'audio/mp4');
  res.setHeader('Transfer-Encoding', 'chunked');
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== null) {
      res.setHeader(k, v);
    }
  }

  let clientClosed = false;
  const proc = spawn(ytDlpPath, args);
  proc.stdout.pipe(res);

  proc.stderr.on('data', (data) => {
    const msg = data.toString().trim();
    if (msg) console.warn(`${logPrefix} ${msg.slice(0, 200)}`);
  });

  proc.on('error', (err) => {
    console.error(`${logPrefix} spawn error:`, err.message);
    if (!res.headersSent) {
      if (jsonErrors) res.status(500).json({ error: `yt-dlp error: ${err.message}` });
      else res.status(500).send('yt-dlp unavailable');
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  proc.on('close', (code) => {
    if (!clientClosed && code !== 0) {
      console.warn(`${logPrefix} exited with code ${code}`);
    }
    if (!res.headersSent) {
      if (jsonErrors) res.status(502).json({ error: 'yt-dlp stream failed' });
      else res.status(502).send('yt-dlp stream failed');
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  req.on('close', () => {
    clientClosed = true;
    if (!proc.killed) proc.kill();
  });
}

function downloadYtDlpAudio(videoId, safeOutPath, timeoutMs = 120000) {
  if (!isValidYouTubeId(videoId)) {
    return Promise.reject(new Error('Valid videoId required'));
  }
  const ytDlpPath = getYtDlpBinary();
  const args = [
    '-f', 'bestaudio[ext=m4a]/bestaudio',
    '--extractor-args', 'youtube:player_client=ios',
    '-o', safeOutPath,
    '--no-playlist',
    '--',
    buildWatchUrl(videoId),
  ];

  return new Promise((resolve, reject) => {
    execFile(ytDlpPath, args, { timeout: timeoutMs }, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

module.exports = {
  YT_DLP_AUDIO_FORMAT,
  hasYtDlp,
  getYtDlpBinary,
  getYtDlpUrl,
  getYtDlpInfo,
  pipeYtDlpAudio,
  downloadYtDlpAudio,
};
