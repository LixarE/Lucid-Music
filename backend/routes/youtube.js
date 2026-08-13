const express = require('express');
const { Innertube, UniversalCache, Utils } = require('youtubei.js');
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const fetch = require('node-fetch');
const CryptoJS = require('crypto-js');
const router = express.Router();



let yt;

async function getYT() {
  if (!yt) {
    yt = await Innertube.create({ cache: new UniversalCache(false) });
  }
  return yt;
}

// ─── In-memory stream URL cache (TTL: 5 hours) ──────────────────────────────
const STREAM_CACHE_TTL_MS = 5 * 60 * 60 * 1000; // 5 hours
const streamCache = new Map(); // videoId → { url, ext, abr, asr, filesize, title, artist, duration, thumbnail, expiresAt }

function getCachedStream(videoId) {
  const entry = streamCache.get(videoId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    streamCache.delete(videoId);
    return null;
  }
  return entry;
}

function setCachedStream(videoId, data) {
  streamCache.set(videoId, { ...data, expiresAt: Date.now() + STREAM_CACHE_TTL_MS });
}

// ─── Resolve best audio format (prefer mp4/aac for max compatibility) ─────────
function chooseBestAudioFormat(info) {
  const formats = info.streaming_data?.adaptive_formats || [];

  // Prefer mp4/m4a (aac) audio — widest support across Android WebView & browsers
  const mp4Formats = formats.filter(f =>
    f.has_audio && !f.has_video &&
    (f.mime_type?.includes('mp4') || f.mime_type?.includes('m4a') || f.mime_type?.includes('aac'))
  );
  mp4Formats.sort((a, b) => (b.average_bitrate || b.bitrate || 0) - (a.average_bitrate || a.bitrate || 0));
  if (mp4Formats.length > 0) return mp4Formats[0];

  // Fallback: any audio format
  const anyAudio = formats.filter(f => f.has_audio && !f.has_video);
  anyAudio.sort((a, b) => (b.average_bitrate || b.bitrate || 0) - (a.average_bitrate || a.bitrate || 0));
  if (anyAudio.length > 0) return anyAudio[0];

  return null; // Don't use built-in chooseFormat as it can throw
}

// ─── JioSaavn Fallback for YouTube Streams ──────────────────────────────────
// Due to frequent YouTube player bot-protection updates breaking Node.js extractors,
// we fallback to transparently streaming the equivalent song from JioSaavn.
function decryptUrl(url) {
  if (!url) return '';
  try {
    const key = CryptoJS.enc.Utf8.parse('38346591');
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(url) },
      key,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
    );
    return decrypted.toString(CryptoJS.enc.Utf8).replace(/_96\.mp4|_160\.mp4/g, '_320.mp4');
  } catch (err) {
    return '';
  }
}

async function getFallbackStream(query) {
  try {
    const url = 'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=' + encodeURIComponent(query);
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'X-Forwarded-For': '122.161.0.0'
      }
    });
    let text = await res.text();
    if (text.startsWith('<!--')) {
      text = text.substring(text.indexOf('{'));
    }
    const data = JSON.parse(text);
    const firstSong = data.results && data.results[0];
    if (firstSong) {
      const encryptedUrl = firstSong.more_info?.encrypted_media_url || firstSong.encrypted_media_url;
      return decryptUrl(encryptedUrl);
    }
  } catch (e) { console.error('JioSaavn fallback search err:', e.message); }
  return null;
}

// ─── Windows yt-dlp Fallback for non-music videos ────────────────────────────
// Android runs this backend in Capacitor, so it can't execute yt-dlp.
// But on Windows desktop, we can use the standalone yt-dlp binary to bypass protection.
async function getWindowsFallbackStream(videoId) {
  if (process.platform !== 'win32') return null;

  const ytDlpPath = path.join(__dirname, '..', 'yt-dlp.exe');
  
  // Download yt-dlp.exe if it doesn't exist
  if (!fs.existsSync(ytDlpPath)) {
    console.log('Downloading yt-dlp.exe for Windows fallback...');
    await new Promise((resolve, reject) => {
      const download = (url, dest) => {
        https.get(url, (res) => {
          if (res.statusCode === 301 || res.statusCode === 302) {
            return download(res.headers.location, dest);
          }
          if (res.statusCode !== 200) return reject(new Error('Failed to download: ' + res.statusCode));
          const file = fs.createWriteStream(dest);
          res.pipe(file);
          file.on('finish', () => { file.close(); resolve(); });
          file.on('error', reject);
        }).on('error', reject);
      };
      download('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', ytDlpPath);
    });
    console.log('Successfully downloaded yt-dlp.exe');
  }

  // Execute yt-dlp to extract the best m4a audio URL
  return new Promise((resolve, reject) => {
    execFile(ytDlpPath, ['-f', 'bestaudio[ext=m4a]', '-g', `https://www.youtube.com/watch?v=${videoId}`], (error, stdout) => {
      if (error) {
        console.error('yt-dlp fallback error:', error.message);
        return resolve(null);
      }
      resolve(stdout.trim());
    });
  });
}


// Search YouTube
router.get('/search', async (req, res) => {
  try {
    const { q, limit = 20 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query required' });

    const youtube = await getYT();
    const r = await youtube.search(q);

    const videos = [];
    const channels = [];
    const playlists = [];

    const resultsArray = r.results || [];
    for (const item of resultsArray) {
      if (item.type === 'Video' || item.type === 'CompactVideo') {
        videos.push({
          id: item.id,
          source: 'youtube',
          title: item.title?.text || item.title?.toString() || '',
          artist: item.author?.name || item.author?.toString() || 'Unknown',
          album: '',
          albumArt: item.thumbnails?.[0]?.url || `https://img.youtube.com/vi/${item.id}/maxresdefault.jpg`,
          duration: item.duration?.seconds || 0,
          viewCount: item.views?.text || 0,
          type: 'video',
        });
      } else if (item.type === 'Playlist') {
        playlists.push({
          id: item.id,
          title: item.title?.text || item.title?.toString() || '',
          artist: item.author?.name || item.author?.toString() || 'Unknown',
          image: item.thumbnails?.[0]?.url || '',
          songCount: item.video_count || 0,
          type: 'playlist',
          source: 'youtube',
        });
      } else if (item.type === 'Channel') {
        channels.push({
          id: item.id,
          name: item.author?.name || item.author?.toString() || item.title?.text || item.title?.toString() || '',
          image: item.thumbnails?.[0]?.url || '',
          type: 'channel',
          source: 'youtube',
        });
      } else if (item.type === 'LockupView') {
        const title = item.metadata?.title?.text || item.metadata?.title?.toString() || '';
        const image = item.content_image?.primary_thumbnail?.image?.[0]?.url || '';
        if (item.content_type === 'PLAYLIST') {
          playlists.push({
            id: item.content_id,
            title,
            artist: 'Unknown',
            image,
            songCount: 0,
            type: 'playlist',
            source: 'youtube',
          });
        } else if (item.content_type === 'CHANNEL') {
          channels.push({
            id: item.content_id,
            name: title,
            image,
            type: 'channel',
            source: 'youtube',
          });
        } else if (item.content_type === 'VIDEO') {
          videos.push({
            id: item.content_id,
            source: 'youtube',
            title,
            artist: 'Unknown',
            album: '',
            albumArt: image || `https://img.youtube.com/vi/${item.content_id}/maxresdefault.jpg`,
            duration: 0,
            viewCount: 0,
            type: 'video',
          });
        }
      }
    }

    res.json({
      results: {
        videos: videos.slice(0, limit),
        channels: channels.slice(0, 10),
        playlists: playlists.slice(0, 10),
      },
    });
  } catch (err) {
    console.error('YouTube search error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Get YouTube Channel Videos
router.get('/channel/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Channel ID required' });

    const youtube = await getYT();
    const channel = await youtube.getChannel(id);
    const channelVideos = await channel.getVideos();

    const videos = (channelVideos.videos || []).slice(0, 30).map(v => ({
      id: v.id,
      source: 'youtube',
      title: v.title.text || '',
      artist: channel.header?.author?.name || '',
      album: '',
      albumArt: v.thumbnails?.[0]?.url || `https://img.youtube.com/vi/${v.id}/maxresdefault.jpg`,
      duration: v.duration?.seconds || 0,
      viewCount: v.view_count?.text || 0,
      type: 'video',
    }));

    res.json({
      id,
      name: channel.header?.author?.name || 'YouTube Channel',
      image: channel.metadata?.avatar?.[0]?.url || '',
      videos,
    });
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

    const youtube = await getYT();
    const playlist = await youtube.getPlaylist(id);

    const videos = (playlist.items || []).slice(0, 100).map(v => ({
      id: v.id,
      source: 'youtube',
      title: v.title.text || '',
      artist: v.author?.name || playlist.info?.author?.name || '',
      album: '',
      albumArt: v.thumbnails?.[0]?.url || `https://img.youtube.com/vi/${v.id}/maxresdefault.jpg`,
      duration: v.duration?.seconds || 0,
      viewCount: 0,
      type: 'video',
    }));

    res.json({
      id,
      title: playlist.info?.title || 'YouTube Playlist',
      image: playlist.info?.thumbnails?.[0]?.url || '',
      songs: videos,
    });
  } catch (err) {
    console.error('YouTube playlist error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get best audio stream URL — with caching + mp4/aac preference
router.get('/stream', async (req, res) => {
  try {
    const { videoId } = req.query;
    if (!videoId) return res.status(400).json({ error: 'videoId required' });

    // Serve from cache if still valid (skip if force-refresh requested)
    const cached = !req.query._bust ? getCachedStream(videoId) : null;
    if (cached) {
      return res.json({
        id: videoId,
        title: cached.title,
        artist: cached.artist,
        duration: cached.duration,
        thumbnail: cached.thumbnail,
        streamUrl: `/api/youtube/proxy?videoId=${encodeURIComponent(videoId)}`,
        ext: cached.ext,
        abr: cached.abr,
        asr: cached.asr,
        filesize: cached.filesize,
      });
    }

    const youtube = await getYT();
    const info = await youtube.getBasicInfo(videoId);
    const format = chooseBestAudioFormat(info);

    if (!format) {
      return res.status(404).json({ error: 'No audio format found' });
    }

    // Decipher URL if needed
    let url = null;
    let ext = 'm4a';
    let abr = 128000;
    let asr = 44100;
    let filesize = 0;

    if (format) {
      url = format.url;
      ext = format.mime_type?.split(';')[0]?.split('/')[1] || 'm4a';
      abr = format.average_bitrate || format.bitrate;
      asr = format.audio_sample_rate;
      filesize = format.content_length;

      try {
        if (format.signature_cipher || format.cipher) {
          url = format.decipher(youtube.session.player);
        }
      } catch (e) {
        url = null;
      }
    }

    const title = info.basic_info.title;
    const artist = info.basic_info.author || info.basic_info.channel?.name;

    // If native YouTube URL extraction failed, attempt Windows yt-dlp fallback
    if (!url && process.platform === 'win32') {
      url = await getWindowsFallbackStream(videoId);
    }

    if (!url) {
      return res.status(404).json({ error: 'No audio stream available' });
    }

    // Cache the resolved URL
    setCachedStream(videoId, {
      url,
      ext,
      abr,
      asr,
      filesize,
      title,
      artist,
      duration: info.basic_info.duration,
      thumbnail: info.basic_info.thumbnail?.[0]?.url,
    });

    res.json({
      id: videoId,
      title,
      artist,
      duration: info.basic_info.duration,
      thumbnail: info.basic_info.thumbnail?.[0]?.url,
      // Use videoId-keyed proxy so the backend can re-resolve on re-request
      streamUrl: `/api/youtube/proxy?videoId=${encodeURIComponent(videoId)}`,
      ext,
      abr,
      asr,
      filesize,
    });
  } catch (err) {
    console.error('YouTube stream error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Range-aware proxy ──────────────────────────────────────────────────────
// Accepts either ?videoId=<id> (resolves from cache or fetches fresh)
// or the legacy ?url=<encoded-url> for backwards compatibility.
router.get('/proxy', async (req, res) => {
  try {
    let streamUrl = null;

    if (req.query.videoId) {
      const videoId = req.query.videoId;

      // Try cache first
      let entry = getCachedStream(videoId);

      // If not cached (or expired), resolve fresh
      if (!entry) {
        const youtube = await getYT();
        const info = await youtube.getBasicInfo(videoId);
        const format = chooseBestAudioFormat(info);
        
        let url = null;
        let ext = 'm4a';
        let abr = 128000;
        let asr = 44100;
        let filesize = 0;

        if (format) {
          url = format.url;
          ext = format.mime_type?.split(';')[0]?.split('/')[1] || 'm4a';
          abr = format.average_bitrate || format.bitrate;
          asr = format.audio_sample_rate;
          filesize = format.content_length;
          
          try {
            if (format.signature_cipher || format.cipher) {
              url = format.decipher(youtube.session.player);
            }
          } catch (e) {
            url = null; // decipher failed
          }
        }

        const title = info.basic_info.title;
        const artist = info.basic_info.author || info.basic_info.channel?.name;

        // If native YouTube URL extraction failed, attempt Windows yt-dlp fallback
        if (!url && process.platform === 'win32') {
          url = await getWindowsFallbackStream(videoId);
        }

        if (!url) {
          return res.status(404).send('No audio stream available');
        }

        setCachedStream(videoId, {
          url,
          ext,
          abr,
          asr,
          filesize,
          title,
          artist,
          duration: info.basic_info.duration,
          thumbnail: info.basic_info.thumbnail?.[0]?.url,
        });
        entry = getCachedStream(videoId);
      }

      streamUrl = entry.url;
    } else if (req.query.url) {
      // Legacy: raw URL passed directly
      streamUrl = req.query.url;
    } else {
      return res.status(400).send('videoId or url required');
    }

    if (!streamUrl) return res.status(500).send('Could not resolve stream URL');

    // Build upstream request headers — forward Range for seeking support
    const upstreamHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Accept': '*/*',
      'Accept-Encoding': 'identity',
      'Connection': 'keep-alive',
    };
    if (req.headers.range) {
      upstreamHeaders['Range'] = req.headers.range;
    }

    const parsedUrl = new URL(streamUrl);
    const lib = parsedUrl.protocol === 'https:' ? https : http;

    const proxyReq = lib.get(
      streamUrl,
      { headers: upstreamHeaders },
      (proxyRes) => {
        // Forward important headers to the client
        const forwardHeaders = [
          'content-type',
          'content-length',
          'content-range',
          'accept-ranges',
          'cache-control',
        ];

        const responseHeaders = { 'Access-Control-Allow-Origin': '*' };
        for (const h of forwardHeaders) {
          if (proxyRes.headers[h]) responseHeaders[h] = proxyRes.headers[h];
        }

        // Always advertise range support so the audio element can seek
        if (!responseHeaders['accept-ranges']) {
          responseHeaders['accept-ranges'] = 'bytes';
        }

        res.writeHead(proxyRes.statusCode, responseHeaders);
        proxyRes.pipe(res, { end: true });
      }
    );

    proxyReq.on('error', (e) => {
      console.error('YouTube proxy upstream error:', e.message);
      if (!res.headersSent) res.status(502).send('Upstream error');
    });

    req.on('close', () => proxyReq.destroy());
  } catch (err) {
    console.error('YouTube proxy error:', err.message);
    if (!res.headersSent) res.status(500).send('Proxy error');
  }
});

// Get video info
router.get('/info', async (req, res) => {
  try {
    const { videoId } = req.query;
    if (!videoId) return res.status(400).json({ error: 'videoId required' });

    const youtube = await getYT();
    const info = await youtube.getBasicInfo(videoId);

    res.json({
      id: videoId,
      title: info.basic_info.title,
      artist: info.basic_info.author || info.basic_info.channel?.name,
      duration: info.basic_info.duration,
      thumbnail: info.basic_info.thumbnail?.[0]?.url,
      viewCount: info.basic_info.view_count,
      likeCount: info.basic_info.like_count,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Download audio to disk
router.post('/download', async (req, res) => {
  try {
    const { videoId, outputPath } = req.body;
    if (!videoId || !outputPath) return res.status(400).json({ error: 'videoId and outputPath required' });

    const youtube = await getYT();
    const file = fs.createWriteStream(outputPath);

    const stream = await youtube.download(videoId, {
      type: 'audio',
      quality: 'best',
      format: 'mp4',
    });

    for await (const chunk of Utils.streamToIterable(stream)) {
      file.write(chunk);
    }
    file.end();

    res.json({ success: true, outputPath });
  } catch (err) {
    console.error('Download error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
