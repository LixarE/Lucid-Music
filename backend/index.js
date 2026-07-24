// Initialize bridge if running under Capacitor NodeJS
try {
  const bridge = require('bridge');
  console.log('Bridge initialized');
} catch (e) {
  console.log('Running outside Capacitor or bridge not available');
}

// Auto-exit when the parent process terminates (for Electron on Windows)
process.on('disconnect', () => {
  console.log('Parent process disconnected. Exiting...');
  process.exit(0);
});

// Global Crash Logger for Android debugging
process.on('uncaughtException', (err) => {
  console.error('UNCAUGHT EXCEPTION:', err);
  try {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, 'data');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'crash.txt'), `Uncaught Exception:\n${err.stack}\n`, { flag: 'a' });
  } catch (e) {
    console.error('Failed to write crash log:', e);
  }
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('UNHANDLED REJECTION:', reason);
  try {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, 'data');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'crash.txt'), `Unhandled Rejection:\n${reason?.stack || reason}\n`, { flag: 'a' });
  } catch (e) {
    console.error('Failed to write crash log:', e);
  }
});


const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors()); // Allow all origins for the Android app and public frontend
app.use(express.json({ limit: '50mb' }));
app.use(morgan('dev'));

// Routes
app.use('/api/jiosaavn', require('./routes/jiosaavn'));
app.use('/api/youtube', require('./routes/youtube'));
app.use('/api/lyrics', require('./routes/lyrics'));
app.use('/api/library', require('./routes/library'));
app.use('/api/downloads', require('./routes/downloads'));
app.use('/api/spotify', require('./routes/spotify'));
app.use('/api/settings', require('./routes/settings'));

// Serve downloaded files dynamically
const { getDownloadsDir } = require('./database');
app.get('/files/:filename', (req, res) => {
  const file = path.join(getDownloadsDir(), req.params.filename);
  res.sendFile(file);
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Start server
app.listen(PORT, () => {
  console.log(`\n🎵 Lucid Backend running on http://localhost:${PORT}`);
  console.log(`   JioSaavn API:  /api/jiosaavn`);
  console.log(`   YouTube API:   /api/youtube`);
  console.log(`   Lyrics API:    /api/lyrics`);
  console.log(`   Library API:   /api/library`);
  console.log(`   Downloads API: /api/downloads`);
});
