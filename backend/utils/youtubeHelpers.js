function normalizeImageUrl(url) {
  if (!url) return '';
  if (typeof url !== 'string') {
    if (typeof url.url === 'string') url = url.url;
    else return '';
  }
  url = url.trim();
  if (url.startsWith('//')) return `https:${url}`;
  return url;
}

function extractChannelImage(item) {
  if (!item) return '';
  const candidates = [
    item.author?.thumbnails?.[0],
    item.author?.thumbnails?.[item.author?.thumbnails?.length - 1],
    item.thumbnails?.[0],
    item.avatar?.[0],
    item.thumbnail?.[0],
    item.content_image?.primary_thumbnail?.image?.[0],
    item.content_image?.image?.[0],
    item.content_image?.primary_thumbnail?.image,
    item.image,
  ];
  for (const candidate of candidates) {
    const norm = normalizeImageUrl(candidate);
    if (norm) return norm;
  }
  return '';
}

function parseDuration(text) {
  if (!text) return 0;
  if (typeof text === 'number') return Number.isFinite(text) ? text : 0;
  const parts = String(text).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function parseVideoItem(v, fallbackArtist = '') {
  if (!v) return null;
  const id = v.id || v.content_id || v.videoId;
  if (!id) return null;

  let title = v.title?.text || v.title?.toString() || v.metadata?.title?.text || v.metadata?.title?.toString() || '';
  if (!title && typeof v.title === 'string') title = v.title;

  let artist = v.author?.name || v.author?.toString() || v.artists?.map((a) => a.name).join(', ') || '';
  if (!artist && fallbackArtist) {
    artist = fallbackArtist;
  }
  if (!artist && v.metadata?.metadata?.metadata_rows?.length) {
    const parts = v.metadata.metadata.metadata_rows[0]?.metadata_parts || [];
    const text = parts.map((p) => p.text?.text || p.text?.toString() || '').filter(Boolean).join(' ');
    if (text && !text.includes('views') && !text.includes('ago')) {
      artist = text;
    }
  }
  if (!artist) artist = fallbackArtist || 'Unknown';

  const rawThumbnail =
    v.thumbnails?.[0]?.url ||
    v.thumbnail?.[0]?.url ||
    v.content_image?.image?.[0]?.url ||
    v.content_image?.primary_thumbnail?.image?.[0]?.url ||
    `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
  const thumbnail = normalizeImageUrl(rawThumbnail);

  let duration = v.duration?.seconds || 0;
  if (!duration) {
    const badgeText =
      v.content_image?.overlays?.[0]?.badges?.[0]?.text ||
      v.thumbnail_overlays?.[0]?.text?.text ||
      v.overlay?.badges?.[0]?.text;
    if (badgeText) duration = parseDuration(badgeText);
  }
  if (!duration && Array.isArray(v.content_image?.overlays)) {
    for (const ov of v.content_image.overlays) {
      for (const b of ov?.badges || []) {
        const parsedDur = parseDuration(b?.text);
        if (parsedDur > 0) {
          duration = parsedDur;
          break;
        }
      }
      if (duration > 0) break;
    }
  }

  let published = v.published?.text || (typeof v.published === 'string' ? v.published : '') || '';
  if (!published && Array.isArray(v.metadata?.metadata?.metadata_rows)) {
    for (const row of v.metadata.metadata.metadata_rows) {
      for (const part of row?.metadata_parts || []) {
        const text = part?.text?.text || part?.text?.toString() || '';
        if (/\bago\b|streamed|premiered/i.test(text)) {
          published = text.trim();
          break;
        }
      }
      if (published) break;
    }
  }

  const viewCount = v.views?.text || v.short_view_count?.text || v.view_count?.text || '';
  const channelId = v.author?.id || v.channel_id || '';
  const channelTitle = v.author?.name || fallbackArtist || '';
  const channelAvatar = normalizeImageUrl(
    v.author?.thumbnails?.[0]?.url ||
    v.author?.thumbnails?.[v.author?.thumbnails?.length - 1]?.url ||
    extractChannelImage(v) ||
    ''
  );

  return {
    id,
    source: 'youtube',
    title: String(title).trim(),
    artist: String(artist).trim(),
    channelId,
    channelTitle: channelTitle || String(artist).trim(),
    channelAvatar,
    album: '',
    albumArt: thumbnail,
    duration,
    viewCount,
    ...(published ? { published } : {}),
    type: 'video',
  };
}

async function resolveChannelId(id, youtube) {
  if (typeof id === 'string' && id.startsWith('UC') && id.length >= 20) return id;
  try {
    const handleUrl = id.startsWith('@') ? `https://www.youtube.com/${id}` : `https://www.youtube.com/@${id}`;
    const endpoint = await youtube.resolveURL(handleUrl);
    if (endpoint?.payload?.browseId) return endpoint.payload.browseId;
  } catch (err) {
    console.warn(`[YouTube] resolveURL(${id}) failed:`, err.message);
  }

  try {
    const searchRes = await youtube.search(id, { type: 'channel' });
    const first = searchRes.results?.[0];
    if (first?.id) return first.id;
  } catch (err) {
    console.warn(`[YouTube] channel search fallback(${id}) failed:`, err.message);
  }

  return id;
}

function toChannelEntry(item, name) {
  const image = extractChannelImage(item);
  return {
    id: item.id || item.content_id,
    name,
    title: name,
    image,
    thumbnail: image,
    avatar: image,
    type: 'channel',
    source: 'youtube',
  };
}

function parseSearchResults(results = []) {
  const videos = [];
  const channels = [];
  const playlists = [];

  for (const item of results) {
    if (item.type === 'Video' || item.type === 'CompactVideo') {
      const parsed = parseVideoItem(item);
      if (parsed) videos.push(parsed);
    } else if (item.type === 'Playlist') {
      playlists.push({
        id: item.id,
        title: item.title?.text || item.title?.toString() || '',
        artist: item.author?.name || item.author?.toString() || 'Unknown',
        image: normalizeImageUrl(item.thumbnails?.[0]?.url || item.thumbnail?.[0]?.url || ''),
        songCount: item.video_count || 0,
        type: 'playlist',
        source: 'youtube',
      });
    } else if (item.type === 'Channel') {
      const name = item.author?.name || item.author?.toString() || item.title?.text || item.title?.toString() || '';
      channels.push(toChannelEntry(item, name));
    } else if (item.type === 'LockupView') {
      const title = item.metadata?.title?.text || item.metadata?.title?.toString() || '';
      const image = normalizeImageUrl(
        item.content_image?.primary_thumbnail?.image?.[0]?.url ||
        item.content_image?.image?.[0]?.url ||
        extractChannelImage(item)
      );
      if (item.content_type === 'PLAYLIST') {
        playlists.push({ id: item.content_id, title, artist: 'Unknown', image, songCount: 0, type: 'playlist', source: 'youtube' });
      } else if (item.content_type === 'CHANNEL') {
        channels.push({ id: item.content_id, name: title, title, image, thumbnail: image, avatar: image, type: 'channel', source: 'youtube' });
      } else if (item.content_type === 'VIDEO') {
        const parsed = parseVideoItem(item);
        if (parsed) videos.push(parsed);
      }
    }
  }

  return { videos, channels, playlists };
}

async function fetchChannelPayload(id, youtube) {
  const resolvedId = await resolveChannelId(id, youtube);
  let channel = null;

  try {
    channel = await youtube.getChannel(resolvedId);
  } catch (chErr) {
    console.warn(`[YouTube] getChannel(${resolvedId}) failed:`, chErr.message);
    try {
      const searchRes = await youtube.search(id, { type: 'channel' });
      const first = searchRes.results?.find((r) => r.id && r.id !== resolvedId);
      if (first?.id) channel = await youtube.getChannel(first.id);
    } catch (fallbackErr) {
      console.warn(`[YouTube] Channel search fallback(${id}) failed:`, fallbackErr.message);
    }
  }

  if (channel) {
    const channelName =
      channel.metadata?.title ||
      channel.header?.page_title ||
      channel.header?.title?.text ||
      channel.header?.title?.toString() ||
      channel.header?.author?.name ||
      channel.metadata?.music_artist_name ||
      'YouTube Channel';

    const channelImage = normalizeImageUrl(
      channel.metadata?.avatar?.[0]?.url ||
      channel.metadata?.thumbnail?.[0]?.url ||
      channel.header?.author?.thumbnails?.[0]?.url ||
      channel.header?.avatar?.[0]?.url ||
      extractChannelImage(channel) ||
      ''
    );

    let rawVideos = [];
    try {
      const channelVideos = await channel.getVideos();
      rawVideos = channelVideos.videos || [];
    } catch (err) {
      console.warn('[YouTube] channel.getVideos() error:', err.message);
    }

    if (rawVideos.length === 0) {
      try {
        const searchFallback = await youtube.search(channelName);
        rawVideos = searchFallback.results || [];
      } catch (err) {
        console.warn('[YouTube] Channel video search fallback error:', err.message);
      }
    }

    const videos = rawVideos.map((v) => parseVideoItem(v, channelName)).filter(Boolean).slice(0, 50);
    return { id: resolvedId, name: channelName, image: channelImage, videos };
  }

  try {
    const searchFallback = await youtube.search(id);
    const results = searchFallback.results || [];
    if (results.length > 0) {
      const first = results[0];
      const channelName = first.author?.name || first.channelTitle || 'YouTube Channel';
      const channelImage = normalizeImageUrl(extractChannelImage(first) || '');
      const videos = results.map((v) => parseVideoItem(v, channelName)).filter(Boolean).slice(0, 50);
      return { id: resolvedId, name: channelName, image: channelImage, videos };
    }
  } catch (err) {
    console.warn(`[YouTube] Channel generic search fallback(${id}) failed:`, err.message);
  }

  return null;
}

module.exports = {
  normalizeImageUrl,
  extractChannelImage,
  parseDuration,
  parseVideoItem,
  resolveChannelId,
  toChannelEntry,
  parseSearchResults,
  fetchChannelPayload,
};
