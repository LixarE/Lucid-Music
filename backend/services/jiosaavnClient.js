const fetch = require('node-fetch');
const CryptoJS = require('crypto-js');
const { isValidId } = require('../utils/security');
const { decodeHtml } = require('../utils/html');

const PLAYLIST_COUNT_CACHE_TTL_MS = 30 * 60 * 1000;
const playlistCountCache = new Map();

function normalizeLanguages(languages) {
  if (!Array.isArray(languages)) return [];
  const seen = new Set();
  const valid = [];
  for (const raw of languages) {
    if (typeof raw !== 'string') continue;
    const token = raw.trim().toLowerCase();
    if (/^[a-z]+$/.test(token) && !seen.has(token)) {
      seen.add(token);
      valid.push(token);
      if (valid.length >= 4) break;
    }
  }
  return valid;
}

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
  } catch {
    return '';
  }
}

async function saavnApi(call, extraParams = '', options = {}) {
  const url = `https://www.jiosaavn.com/api.php?__call=${call}&_format=json&_marker=0&api_version=4&ctx=web6dot0${extraParams}`;
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    'Accept': 'application/json, text/plain, */*',
    'X-Forwarded-For': '122.161.0.0', // Inject Indian IP to bypass geo-blocking on non-IN servers
  };

  const validLangs = normalizeLanguages(options?.languages);
  if (validLangs.length > 0) {
    headers.Cookie = `L=${validLangs.join('%2C')}`;
  }

  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`JioSaavn API error: ${res.status}`);
  let text = await res.text();
  if (text.startsWith('<!--')) {
    const jsonStart = text.indexOf('{');
    if (jsonStart >= 0) text = text.substring(jsonStart);
  }
  return JSON.parse(text);
}

function parseImage(img) {
  if (!img) return '';
  return img.replace('150x150', '500x500');
}

function toArray(obj) {
  if (!obj) return [];
  if (Array.isArray(obj)) return obj;
  if (typeof obj === 'object') return Object.values(obj);
  return [];
}

function parseSongCount(obj, songsLength = 0) {
  const candidates = [
    obj?.songCount,
    obj?.song_count,
    obj?.more_info?.song_count,
    obj?.count,
    obj?.list_count,
    obj?.numsongs,
    songsLength,
  ];
  for (const val of candidates) {
    const parsed = parseInt(val, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const subtitle = typeof obj?.subtitle === 'string' ? decodeHtml(obj.subtitle) : '';
  const match = subtitle.match(/\b(\d+)\s+songs?\b/i);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function transformSong(s) {
  const info = s.more_info || s;
  const encryptedUrl = info.encrypted_media_url || s.encrypted_media_url || '';

  return {
    id: s.id,
    source: 'jiosaavn',
    title: decodeHtml(s.title || s.song || s.name || ''),
    artist: decodeHtml(info.primary_artists || info.artistMap?.primary_artists?.map((a) => a.name).join(', ') || s.subtitle || ''),
    album: decodeHtml(info.album || s.album || ''),
    albumArt: parseImage(s.image),
    duration: parseInt(info.duration || s.duration || 0, 10),
    streamUrl: decryptUrl(encryptedUrl),
    language: info.language || s.language || '',
    year: info.year || s.year || '',
    playCount: parseInt(info.play_count || s.play_count || 0, 10),
    type: 'song',
    albumId: info.album_id || s.album_id || s.albumid || info.albumid || '',
    artistId: info.artistMap?.primary_artists?.[0]?.id || s.artistMap?.primary_artists?.[0]?.id || '',
  };
}

function transformPlaylist(p) {
  const songCount = parseSongCount(p, Array.isArray(p.songs) ? p.songs.length : 0);
  return {
    id: p.id || p.listid,
    source: 'jiosaavn',
    title: decodeHtml(p.title || p.listname || ''),
    subtitle: decodeHtml(p.subtitle || p.extra || ''),
    image: parseImage(p.image),
    songCount: songCount > 0 ? songCount : undefined,
    type: 'playlist',
  };
}

function transformAlbum(a) {
  const primaryArtists = a.more_info?.artistMap?.primary_artists?.map((x) => x.name).filter(Boolean).join(', ');
  const artistName = decodeHtml(primaryArtists || a.subtitle || a.primary_artists || a.more_info?.music || '');
  const songCount = parseSongCount(a, Array.isArray(a.songs) ? a.songs.length : 0);
  return {
    id: a.id || a.albumid,
    source: 'jiosaavn',
    title: decodeHtml(a.title || ''),
    artist: artistName,
    subtitle: artistName,
    image: parseImage(a.image),
    year: a.year || a.more_info?.year || '',
    songCount: songCount > 0 ? songCount : undefined,
    type: 'album',
  };
}

async function getCachedPlaylistCount(id) {
  if (!id || !isValidId(String(id))) return undefined;
  const cached = playlistCountCache.get(id);
  if (cached && Date.now() - cached.ts < PLAYLIST_COUNT_CACHE_TTL_MS) {
    return cached.count;
  }
  try {
    const det = await saavnApi('playlist.getDetails', `&listid=${encodeURIComponent(id)}`);
    const count = Array.isArray(det?.list) ? det.list.length : Array.isArray(det?.songs) ? det.songs.length : 0;
    if (count > 0) {
      if (playlistCountCache.size >= 200) {
        const firstKey = playlistCountCache.keys().next().value;
        playlistCountCache.delete(firstKey);
      }
      playlistCountCache.set(id, { count, ts: Date.now() });
      return count;
    }
  } catch {
    // ignore background count enrichment error
  }
  return undefined;
}

async function enrichPlaylistCounts(items) {
  return Promise.all(
    items.map(async (item, idx) => {
      if (item.songCount || idx >= 12) return item;
      const count = await getCachedPlaylistCount(item.id);
      return count ? { ...item, songCount: count } : item;
    })
  );
}

async function getHomePayload(languages) {
  const validLangs = normalizeLanguages(
    Array.isArray(languages)
      ? languages
      : typeof languages === 'string'
        ? languages.split(',')
        : []
  );
  const data = await saavnApi(
    'webapi.getLaunchData',
    '',
    validLangs.length > 0 ? { languages: validLangs } : {}
  );
  const [playlists, charts] = await Promise.all([
    enrichPlaylistCounts((data.top_playlists || []).map(transformPlaylist)),
    enrichPlaylistCounts((data.charts || []).map(transformPlaylist)),
  ]);
  return {
    trending: (data.new_trending || []).filter((i) => i.type === 'song').map(transformSong),
    playlists,
    albums: (data.new_albums || []).map(transformAlbum),
    charts,
  };
}

module.exports = {
  decryptUrl,
  saavnApi,
  parseImage,
  normalizeLanguages,
  toArray,
  parseSongCount,
  transformSong,
  transformPlaylist,
  transformAlbum,
  getCachedPlaylistCount,
  enrichPlaylistCounts,
  getHomePayload,
};
