const crypto = require('crypto');
const { decodeHtml, cleanTrackTitle } = require('../utils/html');
const { stripProtoPollutionKeys } = require('../utils/security');
const { getYT } = require('./ytStreamResolver');
const {
  getYTMusic,
  normalizeImage,
  transformSong: transformYtmSong,
  getArtistDetails: getYtmArtistDetails,
  getPlaylistDetails: getYtmPlaylistDetails,
} = require('./ytmusicClient');
const {
  saavnApi,
  normalizeLanguages,
  toArray,
  transformSong: transformSaavnSong,
  getHomePayload: getJioSaavnHomePayload,
} = require('./jiosaavnClient');

const HOME_CACHE_MAX = 40;
const HOME_CACHE_TTL_MS = 30 * 60 * 1000;
const CHART_CACHE_MAX = 80;
const CHART_CACHE_TTL_MS = 2 * 60 * 60 * 1000;

const YT_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

const homeCache = new Map();
const chartCache = new Map();

function getCacheEntry(cache, key, ttlMs) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttlMs) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.data;
}

function setCacheEntry(cache, key, data, maxEntries) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { ts: Date.now(), data });
}

function getReadyEmbeddingService() {
  if (process.platform === 'android') return null;
  try {
    const resolved = require.resolve('./embeddingService');
    const cached = require.cache[resolved];
    const svc = cached?.exports;
    if (svc && svc.pipeline) return svc;
  } catch {
    // Optional; never block or download models during discovery
  }
  return null;
}

function sanitizeArtistEntry(raw) {
  if (typeof raw === 'string') {
    const name = raw.trim().slice(0, 128);
    return name ? { id: '', name, playCount: 0, source: '' } : null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = stripProtoPollutionKeys(raw);
  const name = typeof obj.name === 'string'
    ? obj.name.trim().slice(0, 128)
    : typeof obj.title === 'string'
      ? obj.title.trim().slice(0, 128)
      : '';
  if (!name) return null;
  const id = typeof obj.id === 'string'
    ? obj.id.trim().slice(0, 128)
    : typeof obj.id === 'number'
      ? String(obj.id)
      : '';
  const source = typeof obj.source === 'string' ? obj.source.trim().slice(0, 32) : '';
  const language = typeof obj.language === 'string' ? obj.language.trim().toLowerCase().slice(0, 32) : '';
  const playCount = Math.max(0, parseInt(obj.playCount, 10) || 0);
  return { id, name, playCount, source, language };
}

function sanitizeSeedTrack(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = stripProtoPollutionKeys(raw);
  const id = typeof obj.id === 'string'
    ? obj.id.trim().slice(0, 128)
    : typeof obj.videoId === 'string'
      ? obj.videoId.trim().slice(0, 128)
      : '';
  const title = typeof obj.title === 'string'
    ? obj.title.trim().slice(0, 200)
    : typeof obj.name === 'string'
      ? obj.name.trim().slice(0, 200)
      : '';
  if (!id && !title) return null;
  const artist = typeof obj.artist === 'string' ? obj.artist.trim().slice(0, 200) : '';
  const album = typeof obj.album === 'string' ? obj.album.trim().slice(0, 200) : '';
  const albumArt = typeof obj.albumArt === 'string' ? obj.albumArt.trim().slice(0, 512) : '';
  const source = typeof obj.source === 'string' ? obj.source.trim().slice(0, 32) : '';
  return { id, title, artist, album, albumArt, source };
}

function sanitizeProfile(rawProfile) {
  const clean = stripProtoPollutionKeys(rawProfile);
  const topArtists = (Array.isArray(clean.topArtists) ? clean.topArtists : [])
    .slice(0, 8)
    .map(sanitizeArtistEntry)
    .filter(Boolean);

  const starterArtists = (Array.isArray(clean.starterArtists) ? clean.starterArtists : [])
    .slice(0, 6)
    .map(sanitizeArtistEntry)
    .filter(Boolean);

  const explicitLanguages = normalizeLanguages(clean.topLanguages);
  const derivedArtistLanguages = normalizeLanguages([
    ...topArtists.map((a) => a.language),
    ...starterArtists.map((a) => a.language),
  ]);
  const topLanguages = explicitLanguages.length > 0 ? explicitLanguages : derivedArtistLanguages;

  const seedTracks = (Array.isArray(clean.seedTracks) ? clean.seedTracks : [])
    .slice(0, 8)
    .map(sanitizeSeedTrack)
    .filter(Boolean);

  const excludeIds = [];
  if (Array.isArray(clean.excludeIds)) {
    for (const rawId of clean.excludeIds.slice(0, 500)) {
      if (typeof rawId === 'string' && rawId.trim()) {
        excludeIds.push(rawId.trim().slice(0, 128));
      } else if (typeof rawId === 'number' && Number.isFinite(rawId)) {
        excludeIds.push(String(rawId));
      }
    }
  }

  const totalPlays = Math.max(0, parseInt(clean.totalPlays, 10) || 0);

  return {
    totalPlays,
    topArtists,
    topLanguages,
    seedTracks,
    starterArtists,
    excludeIds,
  };
}

function computeHash(payload) {
  return crypto.createHash('sha1').update(JSON.stringify(payload)).digest('hex').slice(0, 10);
}

function normalizeTextKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF\u0900-\u097F]+/g, ' ')
    .trim();
}

function getTrackDedupKey(track) {
  const cleanTitle = cleanTrackTitle(track.title || '', {
    stripFeaturing: true,
    stripPipe: true,
    stripOfficialDash: true,
  });
  const primaryArtist = String(track.artist || '').split(/[,&]/)[0] || '';
  return `${normalizeTextKey(cleanTitle)}::${normalizeTextKey(primaryArtist)}`;
}

function getPrimaryArtistKey(track) {
  const primary = String(track.artist || 'Unknown').split(/[,&]/)[0] || 'Unknown';
  return normalizeTextKey(primary) || 'unknown';
}

function collectUniqueTracks(tracks, excludeSet, options = {}) {
  const { maxTracks = 25, maxPerArtist = 3, existingIds, existingKeys } = options;
  const seenIds = new Set(existingIds || []);
  const seenKeys = new Set(existingKeys || []);
  const artistCounts = new Map();
  const result = [];

  for (const track of tracks) {
    if (!track || !track.id || !track.title) continue;
    if (excludeSet.has(track.id) || seenIds.has(track.id)) continue;

    const dedupKey = getTrackDedupKey(track);
    if (dedupKey !== '::' && seenKeys.has(dedupKey)) continue;

    const artistKey = getPrimaryArtistKey(track);
    const currentArtistCount = artistCounts.get(artistKey) || 0;
    if (currentArtistCount >= maxPerArtist) continue;

    seenIds.add(track.id);
    if (dedupKey !== '::') seenKeys.add(dedupKey);
    artistCounts.set(artistKey, currentArtistCount + 1);
    result.push(track);

    if (result.length >= maxTracks) break;
  }

  return result;
}

function extractFlexArtist(item) {
  const runs = item?.flex_columns?.[1]?.title?.runs;
  if (!Array.isArray(runs) || runs.length === 0) return '';

  const parts = [];
  for (const run of runs) {
    const txt = run?.text || '';
    if (!txt) continue;
    if (txt.includes('•')) break;
    parts.push(txt);
  }
  const joined = decodeHtml(parts.join('').trim());
  if (joined && !/\bviews?\b/i.test(joined) && !/^\d+:\d+$/.test(joined)) {
    return joined;
  }
  return decodeHtml(runs[0]?.text || '');
}

function parseInnertubeMusicItem(item) {
  if (!item || typeof item !== 'object') return null;

  const id = item.id || item.videoId || item.endpoint?.payload?.videoId || '';
  if (!id || typeof id !== 'string') return null;

  if (
    item.item_type === 'album' ||
    item.item_type === 'playlist' ||
    item.item_type === 'artist' ||
    id.startsWith('PL') ||
    id.startsWith('VL') ||
    id.startsWith('MPRE') ||
    id.startsWith('UC')
  ) {
    return null;
  }

  const rawTitle =
    typeof item.title === 'string'
      ? item.title
      : item.title?.text || item.flex_columns?.[0]?.title?.text || item.name || '';
  const title = decodeHtml(rawTitle);
  if (!title) return null;

  let artist = '';
  if (Array.isArray(item.artists) && item.artists.length > 0) {
    artist = item.artists.map((a) => decodeHtml(a?.name || '')).filter(Boolean).join(', ');
  }
  if (!artist && item.author) {
    artist = decodeHtml(typeof item.author === 'string' ? item.author : item.author?.name || '');
  }
  if (!artist) {
    artist = extractFlexArtist(item);
  }

  const thumbSource = item.thumbnail?.contents || item.thumbnails || item.thumbnail;
  const albumArt = normalizeImage(thumbSource) || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  const album = decodeHtml(item.album?.name || (typeof item.album === 'string' ? item.album : '') || '');
  const albumId = item.album?.id || item.album?.albumId || '';
  const artistId =
    item.artists?.[0]?.channel_id ||
    item.artists?.[0]?.artistId ||
    item.author?.channel_id ||
    '';
  const duration =
    item.duration?.seconds ||
    item.duration?.totalSeconds ||
    (typeof item.duration === 'number' ? item.duration : 0);

  return {
    id,
    source: 'ytmusic',
    title,
    artist: artist || 'Unknown',
    album,
    albumArt,
    duration,
    type: 'music',
    albumId,
    artistId,
  };
}

function parseExploreSections(explore) {
  const trendingSongs = [];
  const newReleaseSongs = [];
  const sections = Array.isArray(explore?.sections) ? explore.sections : [];

  for (const section of sections) {
    const headerTitle = section?.header?.title?.text || section?.title?.text || '';
    const contents = Array.isArray(section?.contents) ? section.contents : [];
    if (/trending/i.test(headerTitle)) {
      for (const item of contents) {
        const parsed = parseInnertubeMusicItem(item);
        if (parsed) trendingSongs.push(parsed);
      }
    } else if (/new music|new releases/i.test(headerTitle)) {
      for (const item of contents) {
        const parsed = parseInnertubeMusicItem(item);
        if (parsed) newReleaseSongs.push(parsed);
      }
    }
  }

  return { trendingSongs, newReleaseSongs };
}

function parseRelatedTracks(related) {
  const tracks = [];
  const shelves = Array.isArray(related?.contents) ? related.contents : [];

  for (const shelf of shelves) {
    if (!Array.isArray(shelf?.contents) || shelf.contents.length === 0) continue;
    const headerTitle = shelf?.header?.title?.text || '';
    if (
      /recommended playlists|similar artists/i.test(headerTitle) &&
      !/you might also like|songs/i.test(headerTitle)
    ) {
      continue;
    }
    if (
      !headerTitle ||
      /you might also like|songs|similar|related|other performances/i.test(headerTitle) ||
      shelf.type === 'MusicCarouselShelf'
    ) {
      for (const item of shelf.contents) {
        const parsed = parseInnertubeMusicItem(item);
        if (parsed) tracks.push(parsed);
      }
    }
  }

  return tracks;
}

async function resolveYtmVideoId(seed, ytm) {
  if (seed?.id && YT_VIDEO_ID_RE.test(seed.id)) {
    return seed.id;
  }
  const query = `${cleanTrackTitle(seed?.title || '')} ${seed?.artist || ''}`.trim();
  if (!query) return null;
  try {
    const results = await ytm.searchSongs(query);
    const match = (results || []).map(transformYtmSong).find((s) => s && YT_VIDEO_ID_RE.test(s.id));
    return match ? match.id : null;
  } catch {
    return null;
  }
}

async function fetchArtistSongsAndRelated(artist, ytm) {
  let ownSongs = [];
  let resolvedArtistName = artist.name;

  try {
    if (artist.id && artist.id.startsWith('UC')) {
      const details = await getYtmArtistDetails(artist.id).catch(() => null);
      if (details?.name) resolvedArtistName = details.name;
      ownSongs = details?.topSongs || [];
    } else if (artist.id && /^\d+$/.test(artist.id)) {
      const data = await saavnApi(
        'artist.getArtistPageDetails',
        `&artistId=${encodeURIComponent(artist.id)}&n_song=30&n_album=10`
      ).catch(() => null);
      if (data?.name) resolvedArtistName = decodeHtml(data.name);
      ownSongs = toArray(data?.topSongs || data?.songs).map(transformSaavnSong);
    }

    if (ownSongs.length === 0 && artist.name) {
      const foundArtists = await ytm.searchArtists(artist.name).catch(() => []);
      const bestMatch = (foundArtists || []).find(
        (a) => a?.artistId && a.artistId.startsWith('UC')
      );
      if (bestMatch) {
        const details = await getYtmArtistDetails(bestMatch.artistId).catch(() => null);
        if (details?.topSongs?.length) {
          resolvedArtistName = details.name || resolvedArtistName;
          ownSongs = details.topSongs;
        }
      }
      if (ownSongs.length === 0) {
        const searched = await ytm.searchSongs(artist.name).catch(() => []);
        ownSongs = (searched || []).map(transformYtmSong).filter(Boolean);
      }
    }
  } catch (err) {
    console.warn(`[Discover] Failed fetching artist "${artist.name}":`, err.message);
  }

  let relatedSongs = [];
  if (ownSongs.length > 0) {
    const leadTrack = ownSongs[0];
    const leadVideoId = await resolveYtmVideoId(leadTrack, ytm);
    if (leadVideoId) {
      const upNextRaw = await ytm.getUpNexts(leadVideoId).catch(() => []);
      relatedSongs = (upNextRaw || []).map(transformYtmSong).filter(Boolean);
    }
  }

  return {
    artistName: resolvedArtistName,
    ownSongs,
    relatedSongs,
  };
}

function buildChartPayload({
  id,
  title,
  subtitle,
  description,
  songs,
  chartType = 'dynamic',
  source = 'discover',
}) {
  const validSongs = (songs || []).filter((s) => s && s.id && s.title);
  const images = [];
  const seenImages = new Set();
  for (const s of validSongs) {
    if (s.albumArt && !seenImages.has(s.albumArt)) {
      seenImages.add(s.albumArt);
      images.push(s.albumArt);
      if (images.length >= 4) break;
    }
  }
  const coverArt = images[0] || '';
  return {
    id,
    name: title,
    title,
    subtitle,
    description,
    coverArt,
    image: coverArt,
    images,
    songCount: validSongs.length,
    songs: validSongs,
    chartType,
    source,
  };
}

function toChartSummary(chart) {
  return {
    id: chart.id,
    name: chart.name,
    title: chart.title,
    subtitle: chart.subtitle,
    description: chart.description,
    coverArt: chart.coverArt,
    image: chart.image,
    images: chart.images,
    songCount: chart.songCount,
    chartType: chart.chartType,
    source: chart.source,
  };
}

function cacheDynamicCharts(charts) {
  for (const chart of charts) {
    if (chart && chart.id && chart.songs?.length > 0) {
      setCacheEntry(chartCache, chart.id, chart, CHART_CACHE_MAX);
    }
  }
}

function formatTrendingCharts(jioCharts) {
  return (jioCharts || [])
    .filter((c) => c && c.id && Number(c.songCount) > 0)
    .map((c) => {
      const img = c.coverArt || c.image || '';
      return {
        id: c.id,
        name: c.name || c.title || '',
        title: c.title || c.name || '',
        subtitle: c.subtitle || '',
        description: c.description || c.subtitle || '',
        coverArt: img,
        image: img,
        images: Array.isArray(c.images) && c.images.length > 0 ? c.images : (img ? [img] : []),
        songCount: Number(c.songCount),
        chartType: 'editorial',
        source: 'jiosaavn',
      };
    });
}

async function maybeRerankByEmbeddings(tracks, tasteQuery) {
  const emb = getReadyEmbeddingService();
  if (!emb || !tasteQuery || tracks.length < 2) return tracks;
  try {
    const queryVec = await emb.embed(tasteQuery);
    const scored = await Promise.all(
      tracks.map(async (t) => {
        const vec = await emb.embed(`${t.title} ${t.artist} ${t.album || ''}`);
        return { track: t, score: emb.cosineSimilarity(queryVec, vec) };
      })
    );
    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.track);
  } catch {
    return tracks;
  }
}

async function buildDailyMixChart(profile, excludeSet, tasteHash, yt, ytm) {
  let seeds = profile.seedTracks.slice(0, 4);

  if (seeds.length === 0) {
    const fallbackArtists = [...profile.topArtists, ...profile.starterArtists].slice(0, 2);
    const searched = await Promise.allSettled(
      fallbackArtists.map((a) => ytm.searchSongs(a.name))
    );
    const synth = [];
    for (const res of searched) {
      if (res.status === 'fulfilled' && Array.isArray(res.value) && res.value[0]) {
        const t = transformYtmSong(res.value[0]);
        if (t) synth.push(t);
      }
    }
    seeds = synth;
  }

  if (seeds.length === 0) return null;

  const resolvedIds = (
    await Promise.allSettled(seeds.map((s) => resolveYtmVideoId(s, ytm)))
  )
    .map((r) => (r.status === 'fulfilled' ? r.value : null))
    .filter(Boolean);

  if (resolvedIds.length === 0) return null;

  const candidateSets = await Promise.allSettled(
    resolvedIds.map(async (videoId) => {
      const [upNextRes, relatedRes] = await Promise.allSettled([
        ytm.getUpNexts(videoId),
        yt.music.getRelated(videoId),
      ]);
      const upNextSongs =
        upNextRes.status === 'fulfilled'
          ? (upNextRes.value || []).map(transformYtmSong).filter(Boolean)
          : [];
      const relatedSongs =
        relatedRes.status === 'fulfilled' ? parseRelatedTracks(relatedRes.value) : [];
      return [...upNextSongs, ...relatedSongs];
    })
  );

  const allCandidates = [];
  for (const res of candidateSets) {
    if (res.status === 'fulfilled') {
      allCandidates.push(...res.value);
    }
  }

  const knownArtistKeys = new Set(
    [
      ...profile.topArtists.map((a) => a.name),
      ...profile.starterArtists.map((a) => a.name),
      ...seeds.map((s) => String(s.artist || '').split(/[,&]/)[0]),
    ]
      .map(normalizeTextKey)
      .filter(Boolean)
  );

  const unfamiliarPool = [];
  const familiarPool = [];
  for (const track of allCandidates) {
    if (knownArtistKeys.has(getPrimaryArtistKey(track))) {
      familiarPool.push(track);
    } else {
      unfamiliarPool.push(track);
    }
  }

  const tasteQuery = [...knownArtistKeys].slice(0, 5).join(' ');
  const [rankedUnfamiliar, rankedFamiliar] = await Promise.all([
    maybeRerankByEmbeddings(unfamiliarPool, tasteQuery),
    maybeRerankByEmbeddings(familiarPool, tasteQuery),
  ]);

  // Balance ~60% unfamiliar (15) + ~40% familiar (10), backfilling up to 25
  const pickedUnfamiliar = collectUniqueTracks(rankedUnfamiliar, excludeSet, {
    maxTracks: 15,
    maxPerArtist: 3,
  });
  const usedIds = new Set(pickedUnfamiliar.map((t) => t.id));
  const usedKeys = new Set(pickedUnfamiliar.map(getTrackDedupKey));

  const pickedFamiliar = collectUniqueTracks(rankedFamiliar, excludeSet, {
    maxTracks: 25 - pickedUnfamiliar.length,
    maxPerArtist: 3,
    existingIds: usedIds,
    existingKeys: usedKeys,
  });
  for (const t of pickedFamiliar) {
    usedIds.add(t.id);
    usedKeys.add(getTrackDedupKey(t));
  }

  const combined = [...pickedUnfamiliar, ...pickedFamiliar];
  if (combined.length < 25) {
    const backfill = collectUniqueTracks(allCandidates, excludeSet, {
      maxTracks: 25 - combined.length,
      maxPerArtist: 3,
      existingIds: usedIds,
      existingKeys: usedKeys,
    });
    combined.push(...backfill);
  }

  if (combined.length === 0) return null;

  const seedNames = [...new Set(seeds.map((s) => s.artist).filter(Boolean))].slice(0, 3);
  return buildChartPayload({
    id: `disc_daily_${tasteHash}`,
    title: 'Daily Mix — Top 25 For You',
    subtitle: seedNames.length > 0 ? `Inspired by ${seedNames.join(', ')}` : 'Personalized daily rotation',
    description: 'A balanced mix of fresh discoveries and familiar favorites tailored to your recent plays.',
    songs: combined,
    chartType: 'dynamic',
    source: 'discover',
  });
}

async function buildArtistCharts(mergedArtists, excludeSet, tasteHash, ytm) {
  const targetArtists = mergedArtists.slice(0, 2);
  if (targetArtists.length === 0) return [];

  const settled = await Promise.allSettled(
    targetArtists.map((artist) => fetchArtistSongsAndRelated(artist, ytm))
  );

  const charts = [];
  settled.forEach((res, idx) => {
    if (res.status !== 'fulfilled') return;
    const { artistName, ownSongs, relatedSongs } = res.value;
    const artistKey = normalizeTextKey(artistName);

    const ownFiltered = collectUniqueTracks(ownSongs, excludeSet, {
      maxTracks: 10,
      maxPerArtist: 10,
    });
    const usedIds = new Set(ownFiltered.map((t) => t.id));
    const usedKeys = new Set(ownFiltered.map(getTrackDedupKey));

    // Surface collaborators and unheard related tracks cleanly
    const sortedRelated = [...relatedSongs].sort((a, b) => {
      const aSame = getPrimaryArtistKey(a) === artistKey ? 1 : 0;
      const bSame = getPrimaryArtistKey(b) === artistKey ? 1 : 0;
      return aSame - bSame;
    });

    const relatedFiltered = collectUniqueTracks(sortedRelated, excludeSet, {
      maxTracks: 20 - ownFiltered.length,
      maxPerArtist: 3,
      existingIds: usedIds,
      existingKeys: usedKeys,
    });

    const songs = [...ownFiltered, ...relatedFiltered].slice(0, 20);
    if (songs.length === 0) return;

    charts.push(
      buildChartPayload({
        id: `disc_artist_${idx}_${tasteHash}`,
        title: `Because You Listen to ${artistName}`,
        subtitle: `${artistName} & similar collaborators`,
        description: `Top tracks from ${artistName} paired with related voices and collaborations.`,
        songs,
        chartType: 'dynamic',
        source: 'discover',
      })
    );
  });

  return charts;
}

async function buildTasteTrendingChart(profile, exploreTrending, excludeSet, tasteHash, ytm) {
  const langs = profile.topLanguages.slice(0, 2);
  const topArtist = profile.topArtists[0]?.name || profile.starterArtists[0]?.name || '';

  const queries = [];
  for (const lang of langs) {
    queries.push(ytm.searchSongs(`${lang} top hits`).catch(() => []));
  }
  if (topArtist) {
    queries.push(ytm.searchSongs(`${topArtist} similar`).catch(() => []));
  }

  let playlistTracks = [];
  if (langs[0]) {
    try {
      const playlists = await ytm.searchPlaylists(`${langs[0]} hits`);
      const firstPlId = playlists?.[0]?.playlistId;
      if (firstPlId) {
        const plDetails = await getYtmPlaylistDetails(firstPlId).catch(() => null);
        playlistTracks = plDetails?.songs || [];
      }
    } catch {
      // ignore playlist fallback errors
    }
  }

  const searchResults = await Promise.allSettled(queries);
  const tasteSongs = [];
  for (const res of searchResults) {
    if (res.status === 'fulfilled') {
      tasteSongs.push(...(res.value || []).map(transformYtmSong).filter(Boolean));
    }
  }

  const tasteKeywords = new Set(
    [...langs, ...profile.topArtists.map((a) => a.name), ...profile.starterArtists.map((a) => a.name)]
      .map(normalizeTextKey)
      .filter(Boolean)
  );

  const prioritizedExplore = [...exploreTrending].sort((a, b) => {
    const aText = normalizeTextKey(`${a.title} ${a.artist} ${a.album}`);
    const bText = normalizeTextKey(`${b.title} ${b.artist} ${b.album}`);
    const aMatch = [...tasteKeywords].some((kw) => aText.includes(kw)) ? 1 : 0;
    const bMatch = [...tasteKeywords].some((kw) => bText.includes(kw)) ? 1 : 0;
    return bMatch - aMatch;
  });

  const combinedPool = [...tasteSongs, ...playlistTracks, ...prioritizedExplore];
  const songs = collectUniqueTracks(combinedPool, excludeSet, {
    maxTracks: 25,
    maxPerArtist: 3,
  });

  if (songs.length === 0) return null;

  const langLabel = langs.length > 0 ? langs.map(capitalize).join(' & ') : 'Your';
  return buildChartPayload({
    id: `disc_taste_${tasteHash}`,
    title: 'Trending in Your Taste',
    subtitle: `${langLabel} chart movers & similar vibes`,
    description: 'Trending tracks prioritized for your preferred languages and listening taste.',
    songs,
    chartType: 'dynamic',
    source: 'discover',
  });
}

async function buildFreshForYouChart(profile, exploreNewReleases, jioTrending, excludeSet, tasteHash, ytm) {
  const primaryLang = profile.topLanguages[0] || '';
  const leadArtist = profile.topArtists[0]?.name || profile.starterArtists[0]?.name || '';
  const query = primaryLang
    ? `${primaryLang} new music releases`
    : leadArtist
      ? `${leadArtist} new songs`
      : 'new music releases';

  const searchRes = await ytm.searchSongs(query).catch(() => []);
  const searchedSongs = (searchRes || []).map(transformYtmSong).filter(Boolean);

  const pool = [...searchedSongs, ...exploreNewReleases, ...(jioTrending || [])];
  const songs = collectUniqueTracks(pool, excludeSet, {
    maxTracks: 20,
    maxPerArtist: 3,
  });

  if (songs.length < 12 && thirdArtist) {
    const extraSongs = await ytm.searchSongs(`${thirdArtist.name} songs`).catch(() => []);
    const mergedPool = [
      ...pool,
      ...(extraSongs || []).map(transformYtmSong).filter(Boolean),
    ];
    songs.splice(
      0,
      songs.length,
      ...collectUniqueTracks(mergedPool, excludeSet, {
        maxTracks: 20,
        maxPerArtist: 3,
      })
    );
  }

  if (songs.length === 0) return null;

  return buildChartPayload({
    id: `disc_fresh_${tasteHash}`,
    title: 'New & Fresh For You',
    subtitle: primaryLang ? `Fresh ${capitalize(primaryLang)} picks & new drops` : 'Latest releases matching your taste',
    description: 'Recent releases and fresh drops curated from your languages and favorite sounds.',
    songs,
    chartType: 'dynamic',
    source: 'discover',
  });
}

async function buildRadarChart(profile, mergedArtists, excludeSet, tasteHash, yt, ytm) {
  const thirdArtist = mergedArtists[2];
  const primaryLang = profile.topLanguages[0];
  if (!thirdArtist && !primaryLang && profile.seedTracks.length < 2) return null;

  const query = thirdArtist
    ? `${thirdArtist.name} hits`
    : primaryLang
      ? `${primaryLang} essential hits`
      : `${profile.seedTracks[1].artist || profile.seedTracks[1].title} radio`;

  const [searchRes, secondaryRelated] = await Promise.allSettled([
    ytm.searchSongs(query),
    (async () => {
      const altSeed = profile.seedTracks[1] || profile.seedTracks[0];
      if (!altSeed) return [];
      const vid = await resolveYtmVideoId(altSeed, ytm);
      if (!vid) return [];
      const rel = await yt.music.getRelated(vid);
      return parseRelatedTracks(rel);
    })(),
  ]);

  const pool = [
    ...(searchRes.status === 'fulfilled' ? (searchRes.value || []).map(transformYtmSong).filter(Boolean) : []),
    ...(secondaryRelated.status === 'fulfilled' ? secondaryRelated.value : []),
  ];

  const songs = collectUniqueTracks(pool, excludeSet, {
    maxTracks: 20,
    maxPerArtist: 3,
  });

  if (songs.length < 12 && thirdArtist) {
    const extraSongs = await ytm.searchSongs(`${thirdArtist.name} songs`).catch(() => []);
    const mergedPool = [
      ...pool,
      ...(extraSongs || []).map(transformYtmSong).filter(Boolean),
    ];
    songs.splice(
      0,
      songs.length,
      ...collectUniqueTracks(mergedPool, excludeSet, {
        maxTracks: 20,
        maxPerArtist: 3,
      })
    );
  }

  if (songs.length === 0) return null;

  const title = thirdArtist
    ? `More Like ${thirdArtist.name}`
    : primaryLang
      ? `${capitalize(primaryLang)} Essentials Radar`
      : 'Deep Cuts & Hidden Gems';

  return buildChartPayload({
    id: `disc_radar_${tasteHash}`,
    title,
    subtitle: 'Curated deep cuts & essentials',
    description: 'Hand-picked essentials and adjacent tracks to expand your rotation.',
    songs,
    chartType: 'dynamic',
    source: 'discover',
  });
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function mergeArtists(topArtists, starterArtists) {
  const seen = new Set();
  const merged = [];
  for (const artist of [...topArtists, ...starterArtists]) {
    const key = normalizeTextKey(artist.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(artist);
  }
  return merged;
}

async function generateColdStartHome(profile, excludeSet, yt) {
  const [exploreRes, jioRes] = await Promise.allSettled([
    yt.music.getExplore(),
    getJioSaavnHomePayload(profile.topLanguages),
  ]);

  const exploreParsed =
    exploreRes.status === 'fulfilled'
      ? parseExploreSections(exploreRes.value)
      : { trendingSongs: [], newReleaseSongs: [] };

  const exploreSongs = collectUniqueTracks(
    [...exploreParsed.trendingSongs, ...exploreParsed.newReleaseSongs],
    excludeSet,
    { maxTracks: 25, maxPerArtist: 3 }
  );

  const exploreChart =
    exploreSongs.length > 0
      ? buildChartPayload({
          id: 'disc_explore_ytm',
          title: 'Trending on YouTube Music',
          subtitle: 'Popular tracks & new music videos',
          description: 'What listeners are playing right now across YouTube Music.',
          songs: exploreSongs,
          chartType: 'editorial',
          source: 'discover',
        })
      : null;

  if (exploreChart) {
    cacheDynamicCharts([exploreChart]);
  }

  const jioHome = jioRes.status === 'fulfilled' ? jioRes.value : { charts: [] };
  const trendingCharts = formatTrendingCharts(jioHome.charts);

  return {
    madeForYouCharts: exploreChart ? [toChartSummary(exploreChart)] : [],
    trendingCharts,
    isColdStart: true,
    languages: profile.topLanguages,
    generatedAt: new Date().toISOString(),
  };
}

async function generateDiscoverHome(rawProfile = {}, { forceRefresh = false } = {}) {
  const profile = sanitizeProfile(rawProfile);
  const excludeSet = new Set(profile.excludeIds);
  const tasteHash = computeHash({
    topArtists: profile.topArtists.map((a) => a.id || a.name.toLowerCase()),
    topLanguages: profile.topLanguages,
    seedTracks: profile.seedTracks.map((s) => s.id || `${s.title}:${s.artist}`.toLowerCase()),
    starterArtists: profile.starterArtists.map((a) => a.id || a.name.toLowerCase()),
  });
  const homeCacheKey = `${tasteHash}:${profile.topLanguages.join(',')}:${profile.totalPlays < 5 ? 'c' : 'p'}:${profile.excludeIds.length}`;

  if (!forceRefresh) {
    const cached = getCacheEntry(homeCache, homeCacheKey, HOME_CACHE_TTL_MS);
    if (cached) return cached;
  }

  const [yt, ytm] = await Promise.all([getYT(), getYTMusic()]);

  const isColdStart =
    profile.totalPlays < 5 &&
    profile.starterArtists.length === 0 &&
    profile.seedTracks.length === 0;

  if (isColdStart) {
    const coldPayload = await generateColdStartHome(profile, excludeSet, yt);
    setCacheEntry(homeCache, homeCacheKey, coldPayload, HOME_CACHE_MAX);
    return coldPayload;
  }

  const mergedArtists = mergeArtists(profile.topArtists, profile.starterArtists);

  // Fetch shared upstream sources (explore + JioSaavn home) once in parallel with artist & daily builds
  const explorePromise = yt.music.getExplore().catch(() => null);
  const jioPromise = getJioSaavnHomePayload(profile.topLanguages).catch(() => ({
    charts: [],
    trending: [],
  }));

  const [dailyRes, artistChartsRes, exploreRes, jioHome] = await Promise.all([
    buildDailyMixChart(profile, excludeSet, tasteHash, yt, ytm).catch((err) => {
      console.warn('[Discover] Daily Mix error:', err.message);
      return null;
    }),
    buildArtistCharts(mergedArtists, excludeSet, tasteHash, ytm).catch((err) => {
      console.warn('[Discover] Artist charts error:', err.message);
      return [];
    }),
    explorePromise,
    jioPromise,
  ]);

  const exploreParsed = exploreRes
    ? parseExploreSections(exploreRes)
    : { trendingSongs: [], newReleaseSongs: [] };

  const [tasteRes, freshRes, radarRes] = await Promise.allSettled([
    buildTasteTrendingChart(profile, exploreParsed.trendingSongs, excludeSet, tasteHash, ytm),
    buildFreshForYouChart(profile, exploreParsed.newReleaseSongs, jioHome.trending, excludeSet, tasteHash, ytm),
    buildRadarChart(profile, mergedArtists, excludeSet, tasteHash, yt, ytm),
  ]);

  const dynamicCharts = [];
  if (dailyRes) dynamicCharts.push(dailyRes);
  if (Array.isArray(artistChartsRes)) dynamicCharts.push(...artistChartsRes);
  if (tasteRes.status === 'fulfilled' && tasteRes.value) dynamicCharts.push(tasteRes.value);
  if (freshRes.status === 'fulfilled' && freshRes.value) dynamicCharts.push(freshRes.value);
  if (dynamicCharts.length < 6 && radarRes.status === 'fulfilled' && radarRes.value) {
    dynamicCharts.push(radarRes.value);
  }

  // Graceful fallback if all personalized builders returned empty
  if (dynamicCharts.length === 0 && exploreParsed.trendingSongs.length > 0) {
    const fallbackSongs = collectUniqueTracks(exploreParsed.trendingSongs, excludeSet, {
      maxTracks: 25,
      maxPerArtist: 3,
    });
    if (fallbackSongs.length > 0) {
      dynamicCharts.push(
        buildChartPayload({
          id: `disc_explore_${tasteHash}`,
          title: 'Trending on YouTube Music',
          subtitle: 'Popular tracks & new music videos',
          description: 'Fallback trending tracks while personalized sources are unavailable.',
          songs: fallbackSongs,
          chartType: 'editorial',
          source: 'discover',
        })
      );
    }
  }

  cacheDynamicCharts(dynamicCharts);

  const trendingCharts = formatTrendingCharts(jioHome.charts);
  const responsePayload = {
    madeForYouCharts: dynamicCharts.slice(0, 6).map(toChartSummary),
    trendingCharts,
    isColdStart: false,
    languages: profile.topLanguages,
    generatedAt: new Date().toISOString(),
  };

  setCacheEntry(homeCache, homeCacheKey, responsePayload, HOME_CACHE_MAX);
  return responsePayload;
}

function getChartById(id) {
  if (!id || typeof id !== 'string') return null;
  const cached = getCacheEntry(chartCache, id, CHART_CACHE_TTL_MS);
  if (!cached) return null;
  return {
    id: cached.id,
    name: cached.name || cached.title,
    title: cached.title || cached.name,
    subtitle: cached.subtitle || '',
    description: cached.description || '',
    coverArt: cached.coverArt || cached.image || '',
    image: cached.image || cached.coverArt || '',
    images: Array.isArray(cached.images) ? cached.images : [],
    songCount: Array.isArray(cached.songs) ? cached.songs.length : Number(cached.songCount || 0),
    songs: Array.isArray(cached.songs) ? cached.songs : [],
    chartType: cached.chartType || 'dynamic',
    source: 'discover',
  };
}

module.exports = {
  sanitizeProfile,
  parseInnertubeMusicItem,
  parseExploreSections,
  parseRelatedTracks,
  generateDiscoverHome,
  getChartById,
};
