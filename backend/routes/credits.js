const express = require('express');
const fetch = require('node-fetch');
const { isValidId } = require('../utils/security');
const router = express.Router();

function decodeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function parseImage(img) {
  if (!img) return '';
  return img.replace('150x150', '500x500');
}

async function saavnApi(call, extraParams = '') {
  const url = `https://www.jiosaavn.com/api.php?__call=${call}&_format=json&_marker=0&api_version=4&ctx=web6dot0${extraParams}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'Accept': 'application/json, text/plain, */*',
      'X-Forwarded-For': '122.161.0.0'
    }
  });
  if (!res.ok) throw new Error(`JioSaavn API error: ${res.status}`);
  let text = await res.text();
  if (text.startsWith('<!--')) {
    text = text.substring(text.indexOf('{'));
  }
  return JSON.parse(text);
}

function cleanTitle(title) {
  if (!title) return '';
  return title
    .replace(/\s*[\(\[](?:official|music|video|audio|lyric|lyrics|full|hd|4k|remix|feat|ft|visualizer|mv).*?[\)\]]/gi, '')
    .replace(/\|.*$/g, '')
    .replace(/- official.*$/i, '')
    .trim();
}

function parseCredits(songData, fallbackSong = {}) {
  if (!songData) {
    const fallbackArtists = (fallbackSong.artist || 'Unknown')
      .split(/[,&]/)
      .map(name => ({ name: name.trim(), role: 'Artist' }))
      .filter(a => Boolean(a.name));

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

  // 1. Process categorized artists from artistMap.artists
  artistsList.forEach(a => {
    const role = (a.role || '').toLowerCase();
    const item = {
      id: a.id,
      name: decodeHtml(a.name),
      role: a.role,
      image: parseImage(a.image)
    };

    if (role === 'singer' || role === 'primary_artists' || role === 'featured_artists') {
      if (!performers.some(p => p.name.toLowerCase() === item.name.toLowerCase())) {
        performers.push({ ...item, role: role === 'primary_artists' ? 'Primary Artist' : role === 'featured_artists' ? 'Featured Artist' : 'Singer' });
      }
    } else if (role === 'music' || role === 'composer') {
      if (!composers.some(c => c.name.toLowerCase() === item.name.toLowerCase())) {
        composers.push({ ...item, role: 'Music Composer' });
      }
    } else if (role === 'lyricist' || role === 'author') {
      if (!lyricists.some(l => l.name.toLowerCase() === item.name.toLowerCase())) {
        lyricists.push({ ...item, role: 'Lyricist' });
      }
    } else if (role === 'producer' || role === 'production') {
      if (!producers.some(pr => pr.name.toLowerCase() === item.name.toLowerCase())) {
        producers.push({ ...item, role: 'Producer' });
      }
    } else if (role === 'starring') {
      if (!starring.some(st => st.name.toLowerCase() === item.name.toLowerCase())) {
        starring.push({ ...item, role: 'Starring' });
      }
    }
  });

  // 2. Primary artists
  (artistMap.primary_artists || []).forEach(a => {
    if (!performers.some(p => p.name.toLowerCase() === a.name.toLowerCase())) {
      performers.unshift({
        id: a.id,
        name: decodeHtml(a.name),
        role: 'Primary Artist',
        image: parseImage(a.image)
      });
    }
  });

  // 3. Featured artists
  (artistMap.featured_artists || []).forEach(a => {
    if (!performers.some(p => p.name.toLowerCase() === a.name.toLowerCase())) {
      performers.push({
        id: a.id,
        name: decodeHtml(a.name),
        role: 'Featured Artist',
        image: parseImage(a.image)
      });
    }
  });

  // 4. Fallback from info.music (comma separated composers)
  if (composers.length === 0 && info.music) {
    info.music.split(',').forEach(m => {
      const name = decodeHtml(m.trim());
      if (name && !composers.some(c => c.name.toLowerCase() === name.toLowerCase())) {
        composers.push({ name, role: 'Music Composer' });
      }
    });
  }

  // 5. Fallback from info.singers
  if (performers.length === 0 && info.singers) {
    info.singers.split(',').forEach(sng => {
      const name = decodeHtml(sng.trim());
      if (name && !performers.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        performers.push({ name, role: 'Singer' });
      }
    });
  }

  // 6. Fallback if primary_artists is a comma separated string
  if (performers.length === 0 && info.primary_artists && typeof info.primary_artists === 'string') {
    info.primary_artists.split(',').forEach(p => {
      const name = decodeHtml(p.trim());
      if (name && !performers.some(pe => pe.name.toLowerCase() === name.toLowerCase())) {
        performers.push({ name, role: 'Primary Artist' });
      }
    });
  }

  // 7. Ultimate fallback for performers from fallbackSong.artist
  if (performers.length === 0 && fallbackSong.artist) {
    fallbackSong.artist.split(/[,&]/).forEach(a => {
      const name = a.trim();
      if (name && !performers.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        performers.push({ name, role: 'Artist' });
      }
    });
  }

  // 8. Fallback for starring
  if (starring.length === 0 && info.starring) {
    info.starring.split(',').forEach(st => {
      const name = decodeHtml(st.trim());
      if (name && !starring.some(s => s.name.toLowerCase() === name.toLowerCase())) {
        starring.push({ name, role: 'Starring' });
      }
    });
  }

  let trivia = '';
  if (info.trivia) {
    if (typeof info.trivia === 'object' && info.trivia.text) {
      trivia = decodeHtml(info.trivia.text);
    } else if (typeof info.trivia === 'string') {
      trivia = decodeHtml(info.trivia);
    }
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

const youtubeRoute = require('./youtube');
const ytmusicRoute = require('./ytmusic');

// ─── In-memory caches for YouTube Music credits & artist lookups ─────────────
const ytMusicCreditsCache = new Map();
const ytMusicArtistLookupCache = new Map();
const YTM_CREDITS_TTL_MS = 15 * 60 * 1000;
const YTM_ARTIST_TTL_MS = 30 * 60 * 1000;

async function lookupYTMusicArtist(ytm, name) {
  const key = (name || '').trim().toLowerCase();
  if (!key || key === 'unknown' || key === 'various artists') return null;

  const cached = ytMusicArtistLookupCache.get(key);
  if (cached && (Date.now() - cached.ts < YTM_ARTIST_TTL_MS)) {
    return cached.data;
  }

  try {
    const results = await ytm.searchArtists(name);
    if (Array.isArray(results) && results.length > 0) {
      const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const targetNorm = norm(name);
      const exact = results.find(r => (r.name || '').trim().toLowerCase() === key);
      const close = !exact && targetNorm.length >= 4
        ? results.find(r => {
            const rNorm = norm(r.name);
            return rNorm && (rNorm === targetNorm || rNorm.startsWith(targetNorm) || targetNorm.startsWith(rNorm));
          })
        : null;
      const match = exact || close;
      if (match?.artistId) {
        const data = {
          id: match.artistId,
          image: ytmusicRoute.normalizeImage(match.thumbnails || match.thumbnail),
        };
        if (ytMusicArtistLookupCache.size >= 300) {
          const oldest = ytMusicArtistLookupCache.keys().next().value;
          if (oldest) ytMusicArtistLookupCache.delete(oldest);
        }
        ytMusicArtistLookupCache.set(key, { ts: Date.now(), data });
        return data;
      }
    }
  } catch {}
  return null;
}

const NON_CREDIT_KEYS = new Set([
  'isrc', 'upc', 'ean', 'http', 'https', 'released on', 'provided to youtube by',
  'follow', 'subscribe', 'stream', 'listen', 'connect', 'download', 'link', 'links',
  'social', 'socials', 'instagram', 'twitter', 'facebook', 'spotify', 'apple music',
  'tiktok', 'youtube', 'website', 'email', 'contact', 'business', 'booking', 'bookings',
  'merch', 'shop', 'tour', 'tickets', 'copyright', 'disclaimer', 'note', 'lyrics',
  'video', 'directed by', 'director', 'editor', 'cinematography', 'dop', 'cast',
]);

function addUniqueCredit(list, name, role) {
  const cleanName = decodeHtml((name || '').trim());
  if (!cleanName || cleanName.length > 100) return;
  const lower = cleanName.toLowerCase();
  const existing = list.find(item => item.name.toLowerCase() === lower);
  if (!existing) {
    list.push({ name: cleanName, role });
  } else if (role && existing.role && !existing.role.toLowerCase().includes(role.toLowerCase())) {
    // Keep concise combined role if a person has multiple sub-roles in same bucket
    if (existing.role.length + role.length < 36) {
      existing.role = `${existing.role}, ${role}`;
    }
  }
}

function parseYTMusicDescription(description = '', fallback = {}) {
  const lines = String(description || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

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

    // 1. "Provided to YouTube by <Distributor>"
    const provMatch = line.match(/^Provided to YouTube by\s+(.+)$/i);
    if (provMatch) {
      distributor = decodeHtml(provMatch[1].trim());
      continue;
    }

    // 2. Skip boilerplate footer
    if (/^Auto-generated by YouTube\.?$/i.test(line)) continue;

    // 3. "<Title> · <Artist 1> · <Artist 2>" (Art Track canonical header)
    if (dotLineIdx === -1 && i <= 3 && line.includes(' · ')) {
      dotLineIdx = i;
      const parts = line.split(' · ').map(p => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        title = decodeHtml(parts[0]);
        parts.slice(1).forEach((artistName, idx) => {
          addUniqueCredit(performers, artistName, idx === 0 ? 'Primary Artist' : 'Featured Artist');
        });
      }
      // Next line is typically the Album name (if it's not copyright/date/role)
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

    // 4. Copyright / Phonographic line: "℗ 2024 Umair" or "℗ Karan Aujla Music"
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

    // 5. Release date: "Released on: 2024-08-08"
    const relMatch = line.match(/^Released on:\s*(.+)$/i);
    if (relMatch) {
      releaseDate = relMatch[1].trim();
      const yrMatch = releaseDate.match(/\b((?:19|20)\d{2})\b/);
      if (yrMatch) year = yrMatch[1];
      continue;
    }

    // 6. Structured role credit line: "Role(s): Name"
    const roleMatch = line.match(/^([^:]{2,80}):\s*(.+)$/);
    if (roleMatch) {
      const rawRoleStr = roleMatch[1].trim();
      const rawValue = roleMatch[2].trim();
      const lowerRole = rawRoleStr.toLowerCase();

      // Skip URLs or non-credit boilerplate
      if (
        rawValue.startsWith('http://') ||
        rawValue.startsWith('https://') ||
        rawValue.includes('youtube.com/') ||
        rawValue.includes('youtu.be/') ||
        NON_CREDIT_KEYS.has(lowerRole)
      ) {
        continue;
      }

      // Music Publisher fallback for label
      if (lowerRole.includes('publisher') || lowerRole === 'label' || lowerRole === 'record label') {
        if (!label) label = decodeHtml(rawValue);
        continue;
      }

      // Parse individual role tokens (handles comma-separated like "Composer, Associated Performer, Producer"
      // as well as space-joined like "Composer Lyricist")
      const roleTokens = rawRoleStr.split(/[,/]/).map(r => r.trim()).filter(Boolean);
      let matchedAny = false;

      for (const token of roleTokens) {
        const t = token.toLowerCase();

        // Composer / Music
        if (
          t.includes('composer') ||
          t.includes('music director') ||
          t === 'music' ||
          t.includes('songwriter') ||
          t.includes('arranger') ||
          t.includes('score') ||
          t === 'writer'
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

        // Lyricist / Lyrics
        if (
          t.includes('lyricist') ||
          t.includes('lyric') ||
          t === 'author' ||
          t === 'writer' ||
          t.includes('librettist')
        ) {
          const cleanRole = t.includes('author') ? 'Author' : 'Lyricist';
          addUniqueCredit(lyricists, rawValue, cleanRole);
          matchedAny = true;
        }

        // Producer / Engineering / Music Director
        if (
          t.includes('producer') ||
          t.includes('music director') ||
          t.includes('mixing') ||
          t.includes('mastering') ||
          t.includes('engineer') ||
          t.includes('recording') ||
          t.includes('programming') ||
          t.includes('studio personnel') ||
          t.includes('beat')
        ) {
          const cleanRole = token.length <= 28 ? token : 'Producer';
          addUniqueCredit(producers, rawValue, cleanRole);
          matchedAny = true;
        }

        // Performers / Vocals / Instruments
        if (
          t.includes('performer') ||
          t.includes('main artist') ||
          t.includes('featured artist') ||
          t === 'artist' ||
          t.includes('vocal') ||
          t.includes('singer') ||
          t.includes('rap') ||
          t.includes('guitar') ||
          t.includes('piano') ||
          t.includes('drums') ||
          t.includes('bass') ||
          t.includes('keyboard') ||
          t.includes('violin') ||
          t.includes('choir')
        ) {
          // If Associated Performer is a combined string like "Umair & Talha Anjum", split individual names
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
          names.forEach(n => addUniqueCredit(performers, n, cleanRole));
          matchedAny = true;
        }

        // Starring / Cast
        if (t.includes('starring') || t.includes('actor') || t.includes('actress')) {
          addUniqueCredit(starring, rawValue, 'Starring');
          matchedAny = true;
        }
      }

      if (!matchedAny) continue;
    }
  }

  if (!label && distributor) {
    label = distributor;
  }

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

// Get song credits
router.get('/', async (req, res) => {
  try {
    const { id, title, artist, album, duration, source, channelId, channelAvatar, albumArt, artistId, albumId } = req.query;
    const isYTMusic = source === 'ytmusic';
    const isYt = !isYTMusic && (source === 'youtube' || req.query.isYouTube === 'true');

    // ─── If YouTube Music track: fetch official YT Music Art Track credits ───
    if (isYTMusic) {
      if (id) {
        const cached = ytMusicCreditsCache.get(id);
        if (cached && (Date.now() - cached.ts < YTM_CREDITS_TTL_MS)) {
          return res.json(cached.data);
        }
      }

      let description = '';
      let ytInfo = null;
      let ytmSong = null;
      let ytm = null;

      try {
        ytm = await ytmusicRoute.getYTMusic();
      } catch {}

      const [basicInfoRes, ytmSongRes] = await Promise.all([
        (id ? youtubeRoute.getYT().then(yt => yt.getBasicInfo(id)).catch(() => null) : Promise.resolve(null)),
        (id && ytm ? ytm.getSong(id).catch(() => null) : Promise.resolve(null)),
      ]);

      ytInfo = basicInfoRes;
      ytmSong = ytmSongRes;
      description = ytInfo?.basic_info?.short_description || '';

      const parsed = parseYTMusicDescription(description, {
        title: ytmSong?.name || ytInfo?.basic_info?.title || title,
        artist,
        album,
      });

      // Fallback performers if description didn't have Art Track header
      if (parsed.performers.length === 0) {
        const ytmArtists = Array.isArray(ytmSong?.artists) && ytmSong.artists.length > 0
          ? ytmSong.artists
          : (ytmSong?.artist ? [ytmSong.artist] : []);

        if (ytmArtists.length > 0) {
          ytmArtists.forEach((a, idx) => {
            const rawName = typeof a === 'string' ? a : (a?.name || '');
            // Sometimes ytmusic-api joins "Artist A & Artist B" in a single entry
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

      // Attach known primary artistId to the first matching performer
      const knownPrimaryArtistId = artistId || ytmSong?.artists?.[0]?.artistId || ytmSong?.artist?.artistId || ytInfo?.basic_info?.channel_id || '';
      if (knownPrimaryArtistId && parsed.performers.length > 0 && !parsed.performers[0].id) {
        parsed.performers[0].id = knownPrimaryArtistId;
      }

      // Enrich unique artist names (performers first, plus top contributors) with YTMusic artistId + avatar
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

        const enrichList = (list) => {
          for (const item of list) {
            const found = lookupMap.get(item.name.toLowerCase());
            if (found) {
              if (!item.id && found.id) item.id = found.id;
              if (!item.image && found.image) item.image = found.image;
            }
          }
        };
        enrichList(parsed.performers);
        enrichList(parsed.composers);
        enrichList(parsed.lyricists);
        enrichList(parsed.producers);
      }

      // Resolve albumId if we have an album name but no albumId yet
      let resolvedAlbumId = albumId || ytmSong?.album?.albumId || '';
      if (!resolvedAlbumId && parsed.album && ytm) {
        try {
          const primaryName = parsed.performers[0]?.name || artist || '';
          const albumResults = await ytm.searchAlbums(`${parsed.album} ${primaryName}`.trim());
          if (Array.isArray(albumResults) && albumResults.length > 0) {
            const exactAlbum = albumResults.find(
              a => (a.name || '').trim().toLowerCase() === parsed.album.trim().toLowerCase()
            );
            resolvedAlbumId = (exactAlbum || albumResults[0])?.albumId || '';
          }
        } catch {}
      }

      const resolvedArt = albumArt ||
        ytmusicRoute.normalizeImage(ytmSong?.thumbnails) ||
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

      return res.json(payload);
    }

    // ─── If YouTube content, only return YouTube channel info and source ────────
    if (isYt) {
      const channelName = artist || title || 'YouTube Channel';
      let resolvedChannelId = channelId || '';
      let resolvedChannelAvatar = channelAvatar || '';
      let resolvedChannelName = channelName;

      try {
        const youtube = await youtubeRoute.getYT();
        if (resolvedChannelId) {
          const ch = await youtube.getChannel(resolvedChannelId);
          if (!resolvedChannelAvatar) {
            resolvedChannelAvatar = youtubeRoute.normalizeImageUrl(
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
            resolvedChannelAvatar = youtubeRoute.extractChannelImage(first) || youtubeRoute.normalizeImageUrl(first.author?.thumbnails?.[0]?.url || '');
          }
        }

        // If still no channel avatar or ID, try video basic info
        if ((!resolvedChannelAvatar || !resolvedChannelId) && id) {
          const info = await youtube.getBasicInfo(id);
          if (info?.basic_info?.channel_id) {
            resolvedChannelId = resolvedChannelId || info.basic_info.channel_id;
            resolvedChannelName = resolvedChannelName || info.basic_info.author || info.basic_info.channel?.name;
            const ch = await youtube.getChannel(info.basic_info.channel_id);
            resolvedChannelAvatar = resolvedChannelAvatar || youtubeRoute.normalizeImageUrl(
              ch.metadata?.avatar?.[0]?.url ||
              ch.header?.author?.thumbnails?.[0]?.url ||
              ''
            );
          }
        }
      } catch (err) {
        console.warn('Credits YouTube channel lookup failed:', err.message);
      }

      return res.json({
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
          }
        ],
        composers: [],
        lyricists: [],
        producers: [],
        starring: [],
        trivia: '',
        source: 'YouTube',
      });
    }

    const fallback = { id, title, artist, album, duration, source, albumArt };
    let songData = null;

    // 1. Try directly by JioSaavn id if provided and not explicitly youtube
    if (id && source !== 'youtube' && isValidId(id)) {
      try {
        const data = await saavnApi('song.getDetails', `&pids=${encodeURIComponent(id)}`);
        songData = data[id] || data.songs?.[0];
      } catch (err) {
        console.warn('Credits lookup by ID failed, falling back to search:', err.message);
      }
    }

    // 2. If no song data yet, search by clean title + artist
    if (!songData && (title || artist)) {
      try {
        const cleaned = cleanTitle(title || '');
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

    const credits = parseCredits(songData, fallback);
    res.json(credits);
  } catch (err) {
    console.error('Credits error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
