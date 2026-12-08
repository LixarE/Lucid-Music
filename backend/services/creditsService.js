const { decodeHtml, cleanTrackTitle } = require('../utils/html');
const { isValidId } = require('../utils/security');
const { normalizeImageUrl, extractChannelImage } = require('../utils/youtubeHelpers');
const { getYT } = require('./ytStreamResolver');
const { getYTMusic, normalizeImage } = require('./ytmusicClient');
const { saavnApi, parseImage } = require('./jiosaavnClient');

const ytMusicCreditsCache = new Map();
const ytMusicArtistLookupCache = new Map();
const YTM_CREDITS_TTL_MS = 15 * 60 * 1000;
const YTM_ARTIST_TTL_MS = 30 * 60 * 1000;

const NON_CREDIT_KEYS = new Set([
  'isrc', 'upc', 'ean', 'http', 'https', 'released on', 'provided to youtube by',
  'follow', 'subscribe', 'stream', 'listen', 'connect', 'download', 'link', 'links',
  'social', 'socials', 'instagram', 'twitter', 'facebook', 'spotify', 'apple music',
  'tiktok', 'youtube', 'website', 'email', 'contact', 'business', 'booking', 'bookings',
  'merch', 'shop', 'tour', 'tickets', 'copyright', 'disclaimer', 'note', 'lyrics',
  'video', 'directed by', 'director', 'editor', 'cinematography', 'dop', 'cast',
]);

function addUniqueCredit(list, name, role, extra = {}) {
  const cleanName = decodeHtml((name || '').trim());
  if (!cleanName || cleanName.length > 100) return;
  const lower = cleanName.toLowerCase();
  const existing = list.find((item) => item.name.toLowerCase() === lower);
  if (!existing) {
    list.push({ ...extra, name: cleanName, role });
  } else if (role && existing.role && !existing.role.toLowerCase().includes(role.toLowerCase())) {
    if (existing.role.length + role.length < 36) {
      existing.role = `${existing.role}, ${role}`;
    }
  }
}

function addCommaSeparatedCredits(list, raw, role) {
  if (!raw || typeof raw !== 'string') return;
  raw.split(',').forEach((entry) => addUniqueCredit(list, entry, role));
}

function parseCredits(songData, fallbackSong = {}) {
  if (!songData) {
    const fallbackArtists = (fallbackSong.artist || 'Unknown')
      .split(/[,&]/)
      .map((name) => ({ name: name.trim(), role: 'Artist' }))
      .filter((a) => Boolean(a.name));

    return {
      title: decodeHtml(fallbackSong.title || 'Unknown Track'),
      album: decodeHtml(fallbackSong.album || ''),
      albumArt: fallbackSong.albumArt || '',
      duration: fallbackSong.duration || 0,
      releaseDate: '',
      year: fallbackSong.year || '',
      label: '',
      copyright: '',
      performers: fallbackArtists,
      composers: [],
      lyricists: [],
      producers: [],
      starring: [],
      trivia: '',
      source: fallbackSong.source === 'youtube' ? 'YouTube Music' : 'Lucid Player',
    };
  }

  const s = songData;
  const info = s.more_info || s;
  const artistMap = info.artistMap || {};
  const artistsList = artistMap.artists || [];

  const performers = [];
  const composers = [];
  const lyricists = [];
  const producers = [];
  const starring = [];

  for (const a of artistsList) {
    const role = (a.role || '').toLowerCase();
    const extra = { id: a.id, image: parseImage(a.image) };

    if (role === 'singer' || role === 'primary_artists' || role === 'featured_artists') {
      const label = role === 'primary_artists' ? 'Primary Artist' : role === 'featured_artists' ? 'Featured Artist' : 'Singer';
      addUniqueCredit(performers, a.name, label, extra);
    } else if (role === 'music' || role === 'composer') {
      addUniqueCredit(composers, a.name, 'Music Composer', extra);
    } else if (role === 'lyricist' || role === 'author') {
      addUniqueCredit(lyricists, a.name, 'Lyricist', extra);
    } else if (role === 'producer' || role === 'production') {
      addUniqueCredit(producers, a.name, 'Producer', extra);
    } else if (role === 'starring') {
      addUniqueCredit(starring, a.name, 'Starring', extra);
    }
  }

  for (const a of artistMap.primary_artists || []) {
    const name = decodeHtml(a.name);
    if (name && !performers.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      performers.unshift({ id: a.id, name, role: 'Primary Artist', image: parseImage(a.image) });
    }
  }

  for (const a of artistMap.featured_artists || []) {
    addUniqueCredit(performers, a.name, 'Featured Artist', { id: a.id, image: parseImage(a.image) });
  }

  if (composers.length === 0) addCommaSeparatedCredits(composers, info.music, 'Music Composer');
  if (performers.length === 0) addCommaSeparatedCredits(performers, info.singers, 'Singer');
  if (performers.length === 0) addCommaSeparatedCredits(performers, info.primary_artists, 'Primary Artist');

  if (performers.length === 0 && fallbackSong.artist) {
    fallbackSong.artist.split(/[,&]/).forEach((a) => addUniqueCredit(performers, a, 'Artist'));
  }

  if (starring.length === 0) addCommaSeparatedCredits(starring, info.starring, 'Starring');

  let trivia = '';
  if (info.trivia) {
    if (typeof info.trivia === 'object' && info.trivia.text) trivia = decodeHtml(info.trivia.text);
    else if (typeof info.trivia === 'string') trivia = decodeHtml(info.trivia);
  }

  return {
    title: decodeHtml(s.title || s.song || fallbackSong.title || ''),
    album: decodeHtml(info.album || s.album || fallbackSong.album || ''),
    albumArt: parseImage(s.image) || fallbackSong.albumArt || '',
    duration: parseInt(info.duration || s.duration || fallbackSong.duration || 0, 10),
    releaseDate: info.release_date || '',
    year: info.year || s.year || fallbackSong.year || '',
    label: decodeHtml(info.label || ''),
    copyright: decodeHtml(info.copyright_text || ''),
    performers,
    composers,
    lyricists,
    producers,
    starring,
    trivia,
    source: fallbackSong.source === 'youtube' ? 'YouTube & JioSaavn' : 'JioSaavn',
  };
}

async function lookupYTMusicArtist(ytm, name) {
  const key = (name || '').trim().toLowerCase();
  if (!key || key === 'unknown' || key === 'various artists') return null;

  const cached = ytMusicArtistLookupCache.get(key);
  if (cached && Date.now() - cached.ts < YTM_ARTIST_TTL_MS) {
    return cached.data;
  }

  try {
    const results = await ytm.searchArtists(name);
    if (Array.isArray(results) && results.length > 0) {
      const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const targetNorm = norm(name);
      const exact = results.find((r) => (r.name || '').trim().toLowerCase() === key);
      const close = !exact && targetNorm.length >= 4
        ? results.find((r) => {
            const rNorm = norm(r.name);
            return rNorm && (rNorm === targetNorm || rNorm.startsWith(targetNorm) || targetNorm.startsWith(rNorm));
          })
        : null;
      const match = exact || close;
      if (match?.artistId) {
        const data = {
          id: match.artistId,
          image: normalizeImage(match.thumbnails || match.thumbnail),
        };
        if (ytMusicArtistLookupCache.size >= 300) {
          const oldest = ytMusicArtistLookupCache.keys().next().value;
          if (oldest) ytMusicArtistLookupCache.delete(oldest);
        }
        ytMusicArtistLookupCache.set(key, { ts: Date.now(), data });
        return data;
      }
    }
  } catch (err) {
    console.warn(`[Credits] YTMusic artist lookup failed for "${name}":`, err.message);
  }
  return null;
}

function classifyAndAddRoleCredits(roleTokens, rawValue, buckets) {
  const { performers, composers, lyricists, producers, starring } = buckets;
  let matchedAny = false;

  for (const token of roleTokens) {
    const t = token.toLowerCase();

    if (
      t.includes('composer') || t.includes('music director') || t === 'music' ||
      t.includes('songwriter') || t.includes('arranger') || t.includes('score') || t === 'writer'
    ) {
      const cleanRole = t.includes('music director')
        ? 'Music Director'
        : t.includes('arranger')
          ? 'Arranger'
          : t.includes('songwriter')
            ? 'Songwriter'
            : 'Composer';
      addUniqueCredit(composers, rawValue, cleanRole);
      matchedAny = true;
    }

    if (t.includes('lyricist') || t.includes('lyric') || t === 'author' || t === 'writer' || t.includes('librettist')) {
      addUniqueCredit(lyricists, rawValue, t.includes('author') ? 'Author' : 'Lyricist');
      matchedAny = true;
    }

    if (
      t.includes('producer') || t.includes('music director') || t.includes('mixing') ||
      t.includes('mastering') || t.includes('engineer') || t.includes('recording') ||
      t.includes('programming') || t.includes('studio personnel') || t.includes('beat')
    ) {
      addUniqueCredit(producers, rawValue, token.length <= 28 ? token : 'Producer');
      matchedAny = true;
    }

    if (
      t.includes('performer') || t.includes('main artist') || t.includes('featured artist') ||
      t === 'artist' || t.includes('vocal') || t.includes('singer') || t.includes('rap') ||
      t.includes('guitar') || t.includes('piano') || t.includes('drums') || t.includes('bass') ||
      t.includes('keyboard') || t.includes('violin') || t.includes('choir')
    ) {
      const names = (t.includes('associated performer') || t.includes('main artist')) && rawValue.includes('&')
        ? rawValue.split(/\s*[&,]\s*/).filter(Boolean)
        : [rawValue];
      const cleanRole = t.includes('main artist')
        ? 'Primary Artist'
        : t.includes('featured')
          ? 'Featured Artist'
          : t.includes('associated performer')
            ? 'Performer'
            : token;
      names.forEach((n) => addUniqueCredit(performers, n, cleanRole));
      matchedAny = true;
    }

    if (t.includes('starring') || t.includes('actor') || t.includes('actress')) {
      addUniqueCredit(starring, rawValue, 'Starring');
      matchedAny = true;
    }
  }

  return matchedAny;
}

function parseYTMusicDescription(description = '', fallback = {}) {
  const lines = String(description || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  let title = '';
  let album = '';
  let distributor = '';
  let label = '';
  let copyright = '';
  let releaseDate = '';
  let year = '';

  const performers = [];
  const composers = [];
  const lyricists = [];
  const producers = [];
  const starring = [];
  let dotLineIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const provMatch = line.match(/^Provided to YouTube by\s+(.+)$/i);
    if (provMatch) {
      distributor = decodeHtml(provMatch[1].trim());
      continue;
    }

    if (/^Auto-generated by YouTube\.?$/i.test(line)) continue;

    if (dotLineIdx === -1 && i <= 3 && line.includes(' · ')) {
      dotLineIdx = i;
      const parts = line.split(' · ').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        title = decodeHtml(parts[0]);
        parts.slice(1).forEach((artistName, idx) => {
          addUniqueCredit(performers, artistName, idx === 0 ? 'Primary Artist' : 'Featured Artist');
        });
      }
      const nextLine = lines[i + 1];
      if (
        nextLine &&
        !nextLine.startsWith('℗') &&
        !nextLine.startsWith('©') &&
        !/^Released on:/i.test(nextLine) &&
        !/^Auto-generated by YouTube/i.test(nextLine) &&
        !/^[^:]{2,50}:\s+.+$/.test(nextLine)
      ) {
        album = decodeHtml(nextLine);
      }
      continue;
    }

    if (line.startsWith('℗') || line.startsWith('©')) {
      if (!copyright) copyright = decodeHtml(line);
      const yrMatch = line.match(/\b((?:19|20)\d{2})\b/);
      if (yrMatch && !year) year = yrMatch[1];
      const strippedLabel = line
        .replace(/^[℗©]\s*/, '')
        .replace(/^(?:19|20)\d{2}\s*/, '')
        .replace(/,?\s*under exclusive license.*$/i, '')
        .trim();
      if (strippedLabel && !label) label = decodeHtml(strippedLabel);
      continue;
    }

    const relMatch = line.match(/^Released on:\s*(.+)$/i);
    if (relMatch) {
      releaseDate = relMatch[1].trim();
      const yrMatch = releaseDate.match(/\b((?:19|20)\d{2})\b/);
      if (yrMatch) year = yrMatch[1];
      continue;
    }

    const roleMatch = line.match(/^([^:]{2,80}):\s*(.+)$/);
    if (roleMatch) {
      const rawRoleStr = roleMatch[1].trim();
      const rawValue = roleMatch[2].trim();
      const lowerRole = rawRoleStr.toLowerCase();

      if (
        rawValue.startsWith('http://') ||
        rawValue.startsWith('https://') ||
        rawValue.includes('youtube.com/') ||
        rawValue.includes('youtu.be/') ||
        NON_CREDIT_KEYS.has(lowerRole)
      ) {
        continue;
      }

      if (lowerRole.includes('publisher') || lowerRole === 'label' || lowerRole === 'record label') {
        if (!label) label = decodeHtml(rawValue);
        continue;
      }

      const roleTokens = rawRoleStr.split(/[,/]/).map((r) => r.trim()).filter(Boolean);
      classifyAndAddRoleCredits(roleTokens, rawValue, { performers, composers, lyricists, producers, starring });
    }
  }

  if (!label && distributor) label = distributor;

  return {
    title: title || decodeHtml(fallback.title || 'Unknown Track'),
    album: album || decodeHtml(fallback.album || ''),
    releaseDate,
    year: year || fallback.year || '',
    label,
    copyright,
    performers,
    composers,
    lyricists,
    producers,
    starring,
  };
}

async function resolveYTMusicCredits(query) {
  const { id, title, artist, album, duration, albumArt, artistId, albumId } = query;
  if (id) {
    const cached = ytMusicCreditsCache.get(id);
    if (cached && Date.now() - cached.ts < YTM_CREDITS_TTL_MS) {
      return cached.data;
    }
  }

  let ytm = null;
  try {
    ytm = await getYTMusic();
  } catch (err) {
    console.warn('[Credits] YTMusic client unavailable:', err.message);
  }

  const [ytInfo, ytmSong] = await Promise.all([
    id ? getYT().then((yt) => yt.getBasicInfo(id)).catch(() => null) : Promise.resolve(null),
    id && ytm ? ytm.getSong(id).catch(() => null) : Promise.resolve(null),
  ]);

  const description = ytInfo?.basic_info?.short_description || '';
  const parsed = parseYTMusicDescription(description, {
    title: ytmSong?.name || ytInfo?.basic_info?.title || title,
    artist,
    album,
  });

  if (parsed.performers.length === 0) {
    const ytmArtists = Array.isArray(ytmSong?.artists) && ytmSong.artists.length > 0
      ? ytmSong.artists
      : (ytmSong?.artist ? [ytmSong.artist] : []);

    if (ytmArtists.length > 0) {
      ytmArtists.forEach((a, idx) => {
        const rawName = typeof a === 'string' ? a : (a?.name || '');
        rawName.split(/\s*[,&]\s*/).filter(Boolean).forEach((part, pIdx) => {
          addUniqueCredit(parsed.performers, part, idx === 0 && pIdx === 0 ? 'Primary Artist' : 'Featured Artist');
        });
      });
    } else if (artist) {
      artist.split(/\s*[,&]\s*/).filter(Boolean).forEach((part, idx) => {
        addUniqueCredit(parsed.performers, part, idx === 0 ? 'Primary Artist' : 'Featured Artist');
      });
    }
  }

  const knownPrimaryArtistId =
    artistId || ytmSong?.artists?.[0]?.artistId || ytmSong?.artist?.artistId || ytInfo?.basic_info?.channel_id || '';
  if (knownPrimaryArtistId && parsed.performers.length > 0 && !parsed.performers[0].id) {
    parsed.performers[0].id = knownPrimaryArtistId;
  }

  if (ytm) {
    const namesToLookup = [];
    const seenLookup = new Set();
    const pushLookup = (item) => {
      const k = (item?.name || '').trim().toLowerCase();
      if (k && !seenLookup.has(k) && namesToLookup.length < 8) {
        seenLookup.add(k);
        namesToLookup.push(item.name);
      }
    };
    parsed.performers.forEach(pushLookup);
    parsed.producers.slice(0, 2).forEach(pushLookup);
    parsed.composers.slice(0, 2).forEach(pushLookup);

    const lookupResults = await Promise.all(
      namesToLookup.map(async (name) => [name.toLowerCase(), await lookupYTMusicArtist(ytm, name)])
    );
    const lookupMap = new Map(lookupResults);

    for (const list of [parsed.performers, parsed.composers, parsed.lyricists, parsed.producers]) {
      for (const item of list) {
        const found = lookupMap.get(item.name.toLowerCase());
        if (found) {
          if (!item.id && found.id) item.id = found.id;
          if (!item.image && found.image) item.image = found.image;
        }
      }
    }
  }

  let resolvedAlbumId = albumId || ytmSong?.album?.albumId || '';
  if (!resolvedAlbumId && parsed.album && ytm) {
    try {
      const primaryName = parsed.performers[0]?.name || artist || '';
      const albumResults = await ytm.searchAlbums(`${parsed.album} ${primaryName}`.trim());
      if (Array.isArray(albumResults) && albumResults.length > 0) {
        const exactAlbum = albumResults.find(
          (a) => (a.name || '').trim().toLowerCase() === parsed.album.trim().toLowerCase()
        );
        resolvedAlbumId = (exactAlbum || albumResults[0])?.albumId || '';
      }
    } catch (err) {
      console.warn('[Credits] YTMusic album lookup failed:', err.message);
    }
  }

  const resolvedArt =
    albumArt ||
    normalizeImage(ytmSong?.thumbnails) ||
    ytInfo?.basic_info?.thumbnail?.[0]?.url ||
    (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '');

  const payload = {
    title: parsed.title,
    album: parsed.album,
    albumId: resolvedAlbumId,
    albumArt: resolvedArt,
    duration: parseInt(duration || ytmSong?.duration || ytInfo?.basic_info?.duration || 0, 10),
    releaseDate: parsed.releaseDate,
    year: parsed.year,
    label: parsed.label,
    copyright: parsed.copyright,
    isYTMusic: true,
    isYouTube: false,
    performers: parsed.performers,
    composers: parsed.composers,
    lyricists: parsed.lyricists,
    producers: parsed.producers,
    starring: parsed.starring,
    trivia: '',
    source: 'YouTube Music',
  };

  if (id) {
    if (ytMusicCreditsCache.size >= 100) {
      const oldest = ytMusicCreditsCache.keys().next().value;
      if (oldest) ytMusicCreditsCache.delete(oldest);
    }
    ytMusicCreditsCache.set(id, { ts: Date.now(), data: payload });
  }

  return payload;
}

async function resolveYouTubeCredits(query) {
  const { id, title, artist, duration, channelId, channelAvatar, albumArt } = query;
  let resolvedChannelId = channelId || '';
  let resolvedChannelAvatar = channelAvatar || '';
  let resolvedChannelName = artist || title || 'YouTube Channel';

  try {
    const youtube = await getYT();
    if (resolvedChannelId) {
      const ch = await youtube.getChannel(resolvedChannelId);
      if (!resolvedChannelAvatar) {
        resolvedChannelAvatar = normalizeImageUrl(
          ch.metadata?.avatar?.[0]?.url ||
          ch.header?.author?.thumbnails?.[0]?.url ||
          ch.header?.avatar?.[0]?.url ||
          ''
        );
      }
      if (ch.metadata?.title) {
        resolvedChannelName = ch.metadata.title;
      }
    } else if (artist && artist.toLowerCase() !== 'unknown' && artist.toLowerCase() !== 'youtube') {
      const chSearch = await youtube.search(artist, { type: 'channel' });
      const first = chSearch.results?.[0];
      if (first) {
        resolvedChannelId = first.id || '';
        resolvedChannelName = first.author?.name || first.title?.text || resolvedChannelName;
        resolvedChannelAvatar = extractChannelImage(first) || normalizeImageUrl(first.author?.thumbnails?.[0]?.url || '');
      }
    }

    if ((!resolvedChannelAvatar || !resolvedChannelId) && id) {
      const info = await youtube.getBasicInfo(id);
      if (info?.basic_info?.channel_id) {
        resolvedChannelId = resolvedChannelId || info.basic_info.channel_id;
        resolvedChannelName = resolvedChannelName || info.basic_info.author || info.basic_info.channel?.name;
        const ch = await youtube.getChannel(info.basic_info.channel_id);
        resolvedChannelAvatar = resolvedChannelAvatar || normalizeImageUrl(
          ch.metadata?.avatar?.[0]?.url ||
          ch.header?.author?.thumbnails?.[0]?.url ||
          ''
        );
      }
    }
  } catch (err) {
    console.warn('Credits YouTube channel lookup failed:', err.message);
  }

  return {
    title: decodeHtml(title || 'Unknown Title'),
    album: '',
    albumArt: albumArt || '',
    duration: parseInt(duration || 0, 10),
    isYouTube: true,
    channel: {
      id: resolvedChannelId,
      name: decodeHtml(resolvedChannelName || 'YouTube Channel'),
      image: resolvedChannelAvatar,
    },
    performers: [
      {
        id: resolvedChannelId,
        name: decodeHtml(resolvedChannelName || 'YouTube Channel'),
        role: 'Channel',
        image: resolvedChannelAvatar,
      },
    ],
    composers: [],
    lyricists: [],
    producers: [],
    starring: [],
    trivia: '',
    source: 'YouTube',
  };
}

async function resolveJioSaavnCredits(query) {
  const { id, title, artist, album, duration, source, albumArt } = query;
  const fallback = { id, title, artist, album, duration, source, albumArt };
  let songData = null;

  if (id && source !== 'youtube' && isValidId(id)) {
    try {
      const data = await saavnApi('song.getDetails', `&pids=${encodeURIComponent(id)}`);
      songData = data[id] || data.songs?.[0];
    } catch (err) {
      console.warn('Credits lookup by ID failed, falling back to search:', err.message);
    }
  }

  if (!songData && (title || artist)) {
    try {
      const cleaned = cleanTrackTitle(title || '', {
        stripPipe: true,
        stripOfficialDash: true,
        extraKeywords: ['remix', 'feat', 'ft', 'mv'],
      });
      const q = `${cleaned} ${artist || ''}`.trim();
      if (q) {
        const searchData = await saavnApi('search.getResults', `&q=${encodeURIComponent(q)}&p=1&n=5`);
        const match = (searchData.results || [])[0];
        if (match && match.id) {
          const data = await saavnApi('song.getDetails', `&pids=${encodeURIComponent(match.id)}`);
          songData = data[match.id] || data.songs?.[0];
        }
      }
    } catch (err) {
      console.warn('Credits search failed:', err.message);
    }
  }

  return parseCredits(songData, fallback);
}

module.exports = {
  NON_CREDIT_KEYS,
  ytMusicCreditsCache,
  ytMusicArtistLookupCache,
  addUniqueCredit,
  parseCredits,
  parseYTMusicDescription,
  lookupYTMusicArtist,
  resolveYTMusicCredits,
  resolveYouTubeCredits,
  resolveJioSaavnCredits,
};
