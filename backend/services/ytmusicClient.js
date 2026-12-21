const { decodeHtml } = require('../utils/html');

let ytmusicInstance = null;
let ytmusicInitPromise = null;

const artistCache = new Map();
const ARTIST_CACHE_TTL_MS = 5 * 60 * 1000;

function normalizeImage(thumbnails) {
  if (!thumbnails) return '';
  let url = '';
  if (typeof thumbnails === 'string') {
    url = thumbnails;
  } else if (Array.isArray(thumbnails) && thumbnails.length > 0) {
    const sorted = [...thumbnails].sort((a, b) => (b.width || 0) - (a.width || 0));
    url = sorted[0]?.url || thumbnails[0]?.url || '';
  } else if (thumbnails.url) {
    url = thumbnails.url;
  }

  if (!url) return '';
  if (url.startsWith('//')) url = `https:${url}`;
  return url;
}

async function getYTMusic() {
  if (ytmusicInstance) return ytmusicInstance;
  if (ytmusicInitPromise) return ytmusicInitPromise;

  ytmusicInitPromise = (async () => {
    try {
      const mod = await import('ytmusic-api');
      const YTMusic = mod.default || mod;
      const client = new YTMusic();
      await client.initialize();
      ytmusicInstance = client;
      console.log('[YTMusic] ytmusic-api client initialized');
      return client;
    } catch (err) {
      console.error('[YTMusic] Failed to initialize ytmusic-api:', err.message);
      ytmusicInitPromise = null;
      throw err;
    }
  })();

  return ytmusicInitPromise;
}

// Pre-warm the client on startup (non-blocking)
getYTMusic().catch((err) => console.warn('[YTMusic] Pre-warm failed:', err.message));

function extractArtistsName(item) {
  const artists = item.artists || [];
  const fallbackArtist = typeof item.artist === 'string' ? item.artist : (item.artist?.name || item.author || '');
  return artists.map((a) => decodeHtml(a.name || '')).filter(Boolean).join(', ') || decodeHtml(fallbackArtist);
}

function parseDurationSeconds(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    if (/^\d+$/.test(trimmed)) {
      const sec = parseInt(trimmed, 10);
      return Number.isFinite(sec) && sec > 0 ? sec : 0;
    }
    const parts = trimmed.split(':').map((p) => parseInt(p, 10));
    if (parts.length >= 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return parts.reduce((acc, n) => acc * 60 + n, 0);
    }
    return 0;
  }
  if (raw && typeof raw === 'object') {
    return (
      parseDurationSeconds(raw.totalSeconds) ||
      parseDurationSeconds(raw.seconds) ||
      parseDurationSeconds(raw.text) ||
      0
    );
  }
  return 0;
}

function transformSong(item) {
  if (!item) return null;
  const videoId = item.videoId || item.id || '';
  if (!videoId) return null;

  const thumbnails = item.thumbnails || item.thumbnail;
  const albumArt = normalizeImage(thumbnails) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const artists = item.artists || [];
  const artist = extractArtistsName(item) || 'Unknown';
  const albumName = item.album?.name || (typeof item.album === 'string' ? item.album : '');

  return {
    id: videoId,
    source: 'ytmusic',
    title: decodeHtml(item.name || item.title || ''),
    artist,
    album: decodeHtml(albumName),
    albumArt,
    duration: parseDurationSeconds(item.duration),
    type: 'music',
    albumId: item.album?.albumId || '',
    artistId: artists[0]?.artistId || item.artist?.artistId || '',
  };
}

function transformAlbum(item) {
  if (!item) return null;
  const id = item.albumId || item.id || '';
  const image = normalizeImage(item.thumbnails || item.thumbnail);
  const rawCount = Number(item.trackCount || item.songCount);

  return {
    id,
    source: 'ytmusic',
    name: decodeHtml(item.name || item.title || ''),
    artist: extractArtistsName(item),
    coverArt: image,
    year: item.year ? String(item.year) : '',
    songCount: Number.isFinite(rawCount) && rawCount > 0 ? rawCount : undefined,
    type: 'album',
  };
}

function transformArtist(item) {
  if (!item) return null;
  const id = item.artistId || item.id || '';
  const image = normalizeImage(item.thumbnails || item.thumbnail);

  return {
    id,
    source: 'ytmusic',
    name: decodeHtml(item.name || item.title || ''),
    image,
    type: 'artist',
  };
}

function transformPlaylist(item) {
  if (!item) return null;
  const id = item.playlistId || item.id || '';
  const image = normalizeImage(item.thumbnails || item.thumbnail);
  const curator = extractArtistsName(item);
  const rawCount = Number(item.trackCount || item.songCount);

  return {
    id,
    source: 'ytmusic',
    name: decodeHtml(item.name || item.title || ''),
    subtitle: curator || undefined,
    coverArt: image,
    songCount: Number.isFinite(rawCount) && rawCount > 0 ? rawCount : undefined,
    type: 'playlist',
  };
}

async function getAlbumDetails(id) {
  const ytm = await getYTMusic();
  const album = await ytm.getAlbum(id);

  const image = normalizeImage(album.thumbnails || album.thumbnail);
  const artist = extractArtistsName(album);
  const albumName = decodeHtml(album.name || album.title || '');

  const songs = (album.songs || album.tracks || [])
    .map(transformSong)
    .filter(Boolean)
    .map((s) => ({
      ...s,
      album: s.album || albumName,
      albumId: s.albumId || id,
      albumArt: (!s.albumArt || s.albumArt.includes('i.ytimg.com')) && image ? image : s.albumArt,
      artist: (!s.artist || s.artist === 'Unknown') && artist ? artist : s.artist,
    }));

  return {
    id,
    source: 'ytmusic',
    name: albumName,
    artist,
    coverArt: image,
    year: album.year ? String(album.year) : '',
    songs,
    type: 'album',
  };
}

async function getArtistDetails(id) {
  const cached = artistCache.get(id);
  if (cached && Date.now() - cached.ts < ARTIST_CACHE_TTL_MS) {
    return cached.data;
  }

  const ytm = await getYTMusic();
  const [artist, allSongsRaw, allAlbumsRaw] = await Promise.all([
    ytm.getArtist(id),
    ytm.getArtistSongs(id).catch((err) => {
      console.warn(`[YTMusic] getArtistSongs(${id}) warning:`, err.message);
      return [];
    }),
    ytm.getArtistAlbums(id).catch((err) => {
      console.warn(`[YTMusic] getArtistAlbums(${id}) warning:`, err.message);
      return [];
    }),
  ]);

  const image = normalizeImage(artist.thumbnails || artist.thumbnail);
  const artistName = decodeHtml(artist.name || '');

  const songMap = new Map();
  const songSources = [
    ...(Array.isArray(allSongsRaw) ? allSongsRaw : []),
    ...(artist.topSongs || []),
    ...(artist.songs || []),
  ];
  for (const s of songSources) {
    const transformed = transformSong(s);
    if (transformed && !songMap.has(transformed.id)) {
      if (!transformed.artist || transformed.artist === 'Unknown') {
        transformed.artist = artistName;
      }
      songMap.set(transformed.id, transformed);
    }
  }
  const topSongs = Array.from(songMap.values());

  const albumMap = new Map();
  const albumSources = [
    ...(Array.isArray(allAlbumsRaw) ? allAlbumsRaw : []),
    ...(artist.topAlbums || []),
    ...(artist.albums || []),
    ...(artist.topSingles || []),
  ];
  for (const a of albumSources) {
    const transformed = transformAlbum(a);
    if (transformed && transformed.id && !albumMap.has(transformed.id)) {
      if (!transformed.artist) transformed.artist = artistName;
      albumMap.set(transformed.id, transformed);
    }
  }
  const topAlbums = Array.from(albumMap.values());

  const payload = {
    id,
    source: 'ytmusic',
    name: artistName,
    image,
    bio: artist.description || '',
    topSongs,
    topAlbums,
    albums: topAlbums,
    type: 'artist',
  };

  if (artistCache.size >= 50) {
    const oldestKey = artistCache.keys().next().value;
    if (oldestKey) artistCache.delete(oldestKey);
  }
  artistCache.set(id, { ts: Date.now(), data: payload });

  console.log(`[YTMusic] Artist "${artistName}" (${id}): ${topSongs.length} songs, ${topAlbums.length} albums/singles`);
  return payload;
}

async function getPlaylistDetails(id) {
  const ytm = await getYTMusic();
  const [playlist, rawVideos] = await Promise.all([
    ytm.getPlaylist(id).catch(() => ({})),
    ytm.getPlaylistVideos(id).catch(() => []),
  ]);

  const image = normalizeImage(playlist.thumbnails || playlist.thumbnail);
  const songs = (rawVideos.length > 0 ? rawVideos : (playlist.songs || playlist.tracks || []))
    .map(transformSong)
    .filter(Boolean);
  const name = decodeHtml(playlist.name || playlist.title || '');

  return {
    id,
    source: 'ytmusic',
    name,
    title: name,
    coverArt: image,
    image,
    description: playlist.description || '',
    songCount: songs.length,
    songs,
    type: 'playlist',
  };
}

module.exports = {
  getYTMusic,
  normalizeImage,
  transformSong,
  transformAlbum,
  transformArtist,
  transformPlaylist,
  getAlbumDetails,
  getArtistDetails,
  getPlaylistDetails,
};
