require('./intl-polyfill');

const os = require('os');
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { isAllowedOrigin, resolveSafePathInDir } = require('./utils/security');
const { getDownloadsDir } = require('./database');

// Ensure writable TMPDIR on Android (where /tmp does not exist or is not permitted)
if (process.platform === 'android') {
  try {
    const cacheDir = path.join(__dirname, 'data', 'cache');
    if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
    process.env.TMPDIR = cacheDir;
    process.env.TEMP = cacheDir;
    process.env.TMP = cacheDir;
    os.tmpdir = () => cacheDir;
  } catch (err) {
    console.warn('[Backend] Failed to configure Android TMPDIR:', err.message);
  }
}

// Initialize bridge if running under Capacitor NodeJS
try {
  require('bridge');
  console.log('Bridge initialized');
} catch {
  console.log('Running outside Capacitor or bridge not available');
}

// Auto-exit when the parent process terminates (for Electron on Windows)
process.on('disconnect', () => {
  console.log('Parent process disconnected. Exiting...');
  process.exit(0);
});

function appendCrashLog(label, detail) {
  try {
    const dir = path.join(__dirname, 'data');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'crash.txt'), `${label}:\n${detail}\n`, { flag: 'a' });
  } catch (err) {
    console.error('Failed to write crash log:', err);
  }
}

process.on('uncaughtException', (err) => {
  console.error('UNCAUGHT EXCEPTION:', err);
  appendCrashLog('Uncaught Exception', err.stack || err);
});

process.on('unhandledRejection', (reason) => {
  console.error('UNHANDLED REJECTION:', reason);
  appendCrashLog('Unhandled Rejection', reason?.stack || reason);
});

const app = express();
const PORT = process.env.PORT || 3004;
const ALLOWED_AUDIO_EXTS = new Set(['.m4a', '.mp3', '.mp4', '.aac', '.webm', '.ogg', '.wav']);

// Security headers & Origin enforcement
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('Vary', 'Origin, Sec-Fetch-Site, Sec-Fetch-Mode, Sec-Fetch-Dest');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const isEmbeddableMedia =
    req.path.startsWith('/files/') ||
    req.path.startsWith('/api/youtube/proxy') ||
    req.path.startsWith('/api/youtube/pipe') ||
    req.path.startsWith('/api/downloads/stream/') ||
    req.path.startsWith('/api/ytmusic/image-proxy');

  res.setHeader('Cross-Origin-Resource-Policy', isEmbeddableMedia ? 'cross-origin' : 'same-origin');

  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    return res.status(403).json({ error: 'Forbidden origin' });
  }

  // Block cross-site state-changing browser requests from external websites
  const fetchSite = req.get('Sec-Fetch-Site');
  if (
    fetchSite === 'cross-site' &&
    !origin?.startsWith('file://') &&
    origin !== 'null' &&
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
  ) {
    return res.status(403).json({ error: 'Cross-site request blocked' });
  }

  next();
});

// Middleware
app.use(cors({
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
}));
app.use(express.json({ limit: '5mb' }));
app.use(morgan('dev'));

// Serve public static assets (placeholder-art.svg, icons, etc.)
const publicDir = path.join(__dirname, '../public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}

// Routes
app.use('/api/search', require('./routes/search'));
app.use('/api/jiosaavn', require('./routes/jiosaavn'));
app.use('/api/youtube', require('./routes/youtube'));
app.use('/api/ytmusic', require('./routes/ytmusic'));
app.use('/api/lyrics', require('./routes/lyrics'));
app.use('/api/library', require('./routes/library'));
app.use('/api/downloads', require('./routes/downloads'));
app.use('/api/spotify', require('./routes/spotify'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/credits', require('./routes/credits'));
app.use('/api/discover', require('./routes/discover'));

// Serve downloaded files dynamically (path-traversal & extension restricted)
app.get('/files/:filename', (req, res) => {
  const filename = req.params.filename;
  const ext = path.extname(filename || '').toLowerCase();
  if (!ALLOWED_AUDIO_EXTS.has(ext)) {
    return res.status(403).json({ error: 'Invalid file type' });
  }
  const safePath = resolveSafePathInDir(getDownloadsDir(), filename);
  if (!safePath) {
    return res.status(400).json({ error: 'Invalid filename' });
  }
  res.sendFile(safePath);
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    version: '1.7.3',
    capabilities: ['discover', 'jiosaavn-lang'],
    timestamp: new Date().toISOString(),
  });
});

// Start server bound strictly to loopback (localhost)
const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`\n🎵 Lucid Backend running on http://127.0.0.1:${PORT}`);
  console.log('   JioSaavn API:  /api/jiosaavn');
  console.log('   YouTube API:   /api/youtube');
  console.log('   YT Music API:  /api/ytmusic');
  console.log('   Lyrics API:    /api/lyrics');
  console.log('   Library API:   /api/library');
  console.log('   Downloads API: /api/downloads');
  console.log('   Discover API:  /api/discover');
});

server.on('error', async (err) => {
  if (err.code === 'EADDRINUSE') {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const probe = await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      const info = probe.ok ? await probe.json().catch(() => null) : null;
      const caps = Array.isArray(info?.capabilities) ? info.capabilities : [];
      if (caps.includes('discover')) {
        console.warn(`[Backend] Port ${PORT} already in use by compatible backend; reusing existing instance.`);
        process.exit(0);
      }
      console.error(
        `[Backend] Port ${PORT} is occupied by an older or incompatible process missing /api/discover. Close any running Lucid window/process and restart.`
      );
      process.exit(1);
    } catch {
      console.error(`[Backend] Port ${PORT} is already in use and health probe failed. Close the process on port ${PORT} and restart.`);
      process.exit(1);
    }
  } else {
    console.error('[Backend] Server listen error:', err);
  }
});
