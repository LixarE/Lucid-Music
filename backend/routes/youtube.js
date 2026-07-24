const express = require('express');
const { Innertube, UniversalCache, Utils } = require('youtubei.js');
const fetch = require('node-fetch');
const https = require('https');
const fs = require('fs');
const router = Router = express.Router();

let yt;

async function getYT() {
  if (!yt) {
    yt = await Innertube.create({ cache: new UniversalCache(false) });
  }
  return yt;
}

// Search YouTube using youtubei.js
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
            title: title,
            artist: 'Unknown',
            image: image,
            songCount: 0,
            type: 'playlist',
            source: 'youtube',
          });
        } else if (item.content_type === 'CHANNEL') {
          channels.push({
            id: item.content_id,
            name: title,
            image: image,
            type: 'channel',
            source: 'youtube',
          });
        } else if (item.content_type === 'VIDEO') {
          videos.push({
            id: item.content_id,
            source: 'youtube',
            title: title,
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

    res.json({ results: { 
      videos: videos.slice(0, limit), 
      channels: channels.slice(0, 10), 
      playlists: playlists.slice(0, 10) 
    } });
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
      videos 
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
      songs: videos 
    });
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

    const youtube = await getYT();
    const info = await youtube.getBasicInfo(videoId);
    const format = info.chooseFormat({ type: 'audio', quality: 'best' });

    if (!format) {
       return res.status(404).json({ error: 'No audio format found' });
    }

    let url = format.url;
    try {
        if (format.signature_cipher || format.cipher) {
            url = format.decipher(youtube.session.player);
        }
    } catch(e) {}

    res.json({
      id: videoId,
      title: info.basic_info.title,
      artist: info.basic_info.author || info.basic_info.channel?.name,
      duration: info.basic_info.duration,
      thumbnail: info.basic_info.thumbnail?.[0]?.url,
      streamUrl: `/api/youtube/proxy?url=${encodeURIComponent(url)}`,
      ext: format.mime_type?.split(';')[0]?.split('/')[1] || 'm4a',
      abr: format.average_bitrate,
      asr: format.audio_sample_rate,
      filesize: format.content_length,
    });
  } catch (err) {
    console.error('YouTube stream error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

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
    const { videoId, outputPath, format = 'm4a' } = req.body;
    if (!videoId || !outputPath) return res.status(400).json({ error: 'videoId and outputPath required' });

    const youtube = await getYT();
    
    // Create a write stream for the destination file
    const file = fs.createWriteStream(outputPath);
    
    const stream = await youtube.download(videoId, {
      type: 'audio',
      quality: 'best'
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
