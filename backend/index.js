const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors()); // Allow all origins for the Android app and public frontend
app.use(express.json({ limit: '50mb' }));
app.use(morgan('dev'));

// Check yt-dlp
const isWin = process.platform === 'win32';
const ytDlpPath = fs.existsSync(path.join(__dirname, isWin ? 'yt-dlp.exe' : 'yt-dlp')) 
  ? `"${path.join(__dirname, isWin ? 'yt-dlp.exe' : 'yt-dlp')}"` 
  : 'yt-dlp';

function checkYtDlp() {
  return new Promise((resolve) => {
    exec(`${ytDlpPath} --version`, (err, stdout) => {
      if (!err) {
        console.log(`✓ yt-dlp found: v${stdout.trim()}`);
        resolve(true);
      } else {
        console.warn('⚠ yt-dlp not found. Auto-install skipped to prevent hanging.');
        resolve(false);
      }
    });
  });
}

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
const path = require('path');
app.get('/files/:filename', (req, res) => {
  const file = path.join(getDownloadsDir(), req.params.filename);
  res.sendFile(file);
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Start server
async function start() {
  const ytDlpOk = await checkYtDlp();
  app.listen(PORT, () => {
    console.log(`\n🎵 Lucid Backend running on http://localhost:${PORT}`);
    console.log(`   JioSaavn API:  /api/jiosaavn`);
    console.log(`   YouTube API:   /api/youtube`);
    console.log(`   Lyrics API:    /api/lyrics`);
    console.log(`   Library API:   /api/library`);
    console.log(`   Downloads API: /api/downloads`);
    if (!ytDlpOk) {
      console.warn('\n⚠ WARNING: yt-dlp not available. YouTube features will not work.');
      console.warn('  Install: pip install yt-dlp  OR  winget install yt-dlp.yt-dlp\n');
    }
  });
}

start();
