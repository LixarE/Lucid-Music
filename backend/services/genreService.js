const GENRE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GENRE_CACHE_MAX = 300;
const LOOKUP_TIMEOUT_MS = 2500;

const artistGenreCache = new Map();

const DESI_LANGS = new Set(['hindi', 'urdu', 'punjabi', 'haryanvi', 'bhojpuri']);
const GENERIC_GENRES = new Set(['worldwide', 'indian', 'asia', 'music', 'other', 'unknown', '']);

const KEYWORD_GENRE_RULES = [
  { genre: 'Desi Hip Hop', pattern: /\b(seedhe maut|talha anjum|talhah yunus|young stunners|kr\$na|krsna|raftaar|divine|emiway|mc stan|umair|jokhay|sikander kahlon|bella|raw[al]|panther|dhh|desi hip hop|drill|rap)\b/i },
  { genre: 'Punjabi Pop', pattern: /\b(karan aujla|diljit dosanjh|sidhu moose|ap dhillon|shubh|gurinder gill|ammy virk|harrdy sandhu|jass manak|b praak|parmish verma|prem dhillon|arjan dhillon|punjabi)\b/i },
  { genre: 'Bollywood', pattern: /\b(arijit singh|pritam|shreya ghoshal|sonu nigam|atif aslam|vishal-shekhar|sachin-jigar|amit trivedi|mohit chauhan|kk|jubin nautiyal|armaan malik|neha kakkar|bollywood|from ")\b/i },
  { genre: 'Sufi', pattern: /\b(nusrat fateh|rahat fateh|kailash kher|sufi|qawwali|coke studio|bayaan)\b/i },
  { genre: 'Lo-fi', pattern: /\b(lofi|lo-fi|chillhop|study beats|slowed|reverb|ambient)\b/i },
  { genre: 'R&B/Soul', pattern: /\b(the weeknd|frank ocean|sza|bryson tiller|brent faiyaz|daniel caesar|khalid|h\.e\.r|r&b|soul)\b/i },
  { genre: 'Hip-Hop/Rap', pattern: /\b(kendrick lamar|drake|travis scott|j\. cole|kanye|future|metro boomin|xxxtentacion|juice wrld|lil uzi|playboi carti|eminem|21 savage|hip-hop|hip hop)\b/i },
  { genre: 'Synthwave', pattern: /\b(synthwave|retrowave|outrun|vaporwave|80s retro)\b/i },
  { genre: 'Electronic', pattern: /\b(edm|electronic|house|techno|dubstep|marshmello|martin garrix|calvin harris|alan walker|fred again|nucleya|ritviz)\b/i },
  { genre: 'Rock', pattern: /\b(linkin park|coldplay|arctic monkeys|the 1975|imagine dragons|green day|nirvana|radiohead|local train|rock|grunge|britpop)\b/i },
  { genre: 'Indie', pattern: /\b(prateek kuhad|anuv jain|when chai met toast|aditya rikhari|tame impala|clairo|mac demarco|indie)\b/i },
  { genre: 'Pop', pattern: /\b(charlie puth|taylor swift|billie eilish|dua lipa|ed sheeran|justin bieber|shawn mendes|sabrina carpenter|olivia rodrigo|pop)\b/i },
];

const LANGUAGE_DEFAULT_GENRES = {
  hindi: ['Bollywood', 'Desi Hip Hop', 'Indie', 'Sufi', 'Lo-fi'],
  punjabi: ['Punjabi Pop', 'Desi Hip Hop', 'Bhangra', 'Pop', 'Hip-Hop/Rap'],
  urdu: ['Desi Hip Hop', 'Sufi', 'Ghazal', 'Indie', 'Pop'],
  english: ['Pop', 'Hip-Hop/Rap', 'R&B/Soul', 'Alternative', 'Electronic'],
  tamil: ['Kollywood', 'Indian Pop', 'Melody', 'Hip-Hop/Rap', 'Electronic'],
  telugu: ['Tollywood', 'Indian Pop', 'Melody', 'Electronic', 'Pop'],
  korean: ['K-Pop', 'R&B/Soul', 'Hip-Hop/Rap', 'Pop', 'Indie'],
  spanish: ['Latin Pop', 'Reggaeton', 'Hip-Hop/Rap', 'Pop', 'R&B/Soul'],
};

function normalizeArtistKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF\u0900-\u097F]+/g, ' ')
    .trim();
}

function getCachedGenre(key) {
  const entry = artistGenreCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > GENRE_CACHE_TTL_MS) {
    artistGenreCache.delete(key);
    return null;
  }
  artistGenreCache.delete(key);
  artistGenreCache.set(key, entry);
  return entry.genres;
}

function setCachedGenre(key, genres) {
  if (artistGenreCache.has(key)) {
    artistGenreCache.delete(key);
  } else if (artistGenreCache.size >= GENRE_CACHE_MAX) {
    const oldest = artistGenreCache.keys().next().value;
    if (oldest !== undefined) artistGenreCache.delete(oldest);
  }
  artistGenreCache.set(key, { ts: Date.now(), genres });
}

function canonicalizeGenre(rawGenre, artistName = '', language = '') {
  const raw = String(rawGenre || '').trim();
  const lower = raw.toLowerCase();
  const lang = String(language || '').trim().toLowerCase();
  const artistLower = String(artistName || '').trim().toLowerCase();

  // Check explicit regional/style keyword override first for sharper labels
  for (const rule of KEYWORD_GENRE_RULES) {
    if (rule.pattern.test(artistLower)) {
      return rule.genre;
    }
  }

  if (!lower || GENERIC_GENRES.has(lower)) {
    if (lang === 'punjabi') return 'Punjabi Pop';
    if (lang === 'hindi') return 'Bollywood';
    if (lang === 'urdu') return 'Desi Hip Hop';
    return '';
  }

  if (lower === 'hip-hop' || lower === 'hip hop' || lower === 'hip-hop/rap' || lower === 'rap') {
    return DESI_LANGS.has(lang) ? 'Desi Hip Hop' : 'Hip-Hop/Rap';
  }
  if (lower === 'r&b' || lower === 'r&b/soul' || lower === 'soul' || lower === 'contemporary r&b') {
    return 'R&B/Soul';
  }
  if (lower === 'indian pop' || lower === 'indipop') {
    return lang === 'punjabi' ? 'Punjabi Pop' : 'Indian Pop';
  }
  if (lower === 'bollywood') return 'Bollywood';
  if (lower === 'soundtrack' || lower === 'film') {
    return DESI_LANGS.has(lang) ? 'Bollywood' : 'Soundtrack';
  }
  if (lower === 'alternative' || lower === 'alternative rock' || lower === 'indie rock') {
    return 'Alternative';
  }
  if (lower === 'electronic' || lower === 'dance' || lower === 'edm' || lower === 'house') {
    return 'Electronic';
  }
  if (lower === 'pop') return 'Pop';
  if (lower === 'rock') return 'Rock';
  if (lower === 'punjabi') return 'Punjabi Pop';
  if (lower === 'devotional & spiritual' || lower === 'sufi') return 'Sufi';

  return raw;
}

function inferKeywordGenres(text) {
  const found = [];
  for (const rule of KEYWORD_GENRE_RULES) {
    if (rule.pattern.test(text)) {
      found.push(rule.genre);
    }
  }
  return found;
}

async function fetchItunesArtistGenres(artistName, language = '') {
  const key = normalizeArtistKey(artistName);
  if (!key) return [];

  const cached = getCachedGenre(key);
  if (cached) return cached;

  const genres = [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

  try {
    const url = `https://itunes.apple.com/search?entity=musicArtist&limit=3&term=${encodeURIComponent(artistName)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (res.ok) {
      const json = await res.json();
      const results = Array.isArray(json?.results) ? json.results : [];
      const exactMatch = results.find(
        (r) => normalizeArtistKey(r.artistName) === key && r.primaryGenreName
      );
      const picked = exactMatch || results.find((r) => r.primaryGenreName);
      if (picked?.primaryGenreName) {
        const mapped = canonicalizeGenre(picked.primaryGenreName, artistName, language);
        if (mapped) genres.push(mapped);
      }
      // Capture a secondary genre if present on a distinct matching entry
      for (const r of results) {
        if (normalizeArtistKey(r.artistName) !== key || !r.primaryGenreName) continue;
        const mapped = canonicalizeGenre(r.primaryGenreName, artistName, language);
        if (mapped && !genres.includes(mapped)) {
          genres.push(mapped);
          break;
        }
      }
    }
  } catch {
    // Gracefully fall through to keyword / language inference
  } finally {
    clearTimeout(timer);
  }

  for (const kwGenre of inferKeywordGenres(`${artistName} ${language}`)) {
    if (!genres.includes(kwGenre)) {
      genres.push(kwGenre);
    }
  }

  if (genres.length === 0) {
    const fallback = canonicalizeGenre('', artistName, language);
    if (fallback) genres.push(fallback);
  }

  setCachedGenre(key, genres.slice(0, 3));
  return genres.slice(0, 3);
}

async function resolveTopGenres(artists = [], { seedTracks = [], topLanguages = [], limit = 5 } = {}) {
  const targetArtists = (Array.isArray(artists) ? artists : []).slice(0, 8).filter((a) => a && a.name);
  const scoreMap = new Map();

  const addScore = (genre, delta) => {
    const clean = String(genre || '').trim();
    if (!clean || delta <= 0) return;
    scoreMap.set(clean, (scoreMap.get(clean) || 0) + delta);
  };

  const settled = await Promise.allSettled(
    targetArtists.map((a) => fetchItunesArtistGenres(a.name, a.language || ''))
  );

  settled.forEach((res, idx) => {
    if (res.status !== 'fulfilled') return;
    const artist = targetArtists[idx];
    const baseWeight = Number(artist.score) > 0 ? Math.min(12, Math.max(1, Number(artist.score))) : Math.max(1, 8 - idx);
    res.value.forEach((genre, gIdx) => {
      addScore(genre, baseWeight * (gIdx === 0 ? 1.0 : 0.45));
    });
  });

  // Add mild reinforcement from seed track titles/artists
  for (const seed of (Array.isArray(seedTracks) ? seedTracks : []).slice(0, 8)) {
    const combinedText = `${seed.title || ''} ${seed.artist || ''} ${seed.language || ''}`;
    for (const kwGenre of inferKeywordGenres(combinedText)) {
      addScore(kwGenre, 0.8);
    }
  }

  // Ensure up to `limit` diverse genres using language-appropriate fallbacks if user has fewer detected
  const sorted = Array.from(scoreMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([genre]) => genre);

  const GENRE_NEIGHBORS = {
    'Rock': ['Alternative', 'Indie', 'Pop', 'Electronic'],
    'Alternative': ['Indie', 'Rock', 'Pop', 'Electronic'],
    'Indie': ['Alternative', 'Pop', 'Lo-fi', 'R&B/Soul'],
    'Metal': ['Rock', 'Alternative', 'Punk', 'Indie'],
    'Hip-Hop/Rap': ['R&B/Soul', 'Pop', 'Alternative', 'Electronic'],
    'R&B/Soul': ['Pop', 'Hip-Hop/Rap', 'Indie', 'Lo-fi'],
    'Pop': ['R&B/Soul', 'Electronic', 'Indie', 'Alternative'],
    'Electronic': ['Pop', 'Synthwave', 'Alternative', 'Lo-fi'],
    'Synthwave': ['Electronic', 'Pop', 'Alternative', 'Indie'],
    'Lo-fi': ['Indie', 'R&B/Soul', 'Electronic', 'Pop'],
    'Desi Hip Hop': ['Hip-Hop/Rap', 'Punjabi Pop', 'Bollywood', 'Indie'],
    'Punjabi Pop': ['Desi Hip Hop', 'Bollywood', 'Pop', 'Hip-Hop/Rap'],
    'Bollywood': ['Indian Pop', 'Sufi', 'Indie', 'Lo-fi'],
    'Indian Pop': ['Bollywood', 'Punjabi Pop', 'Pop', 'Indie'],
    'Sufi': ['Bollywood', 'Indie', 'Acoustic', 'Lo-fi'],
    'K-Pop': ['Pop', 'R&B/Soul', 'Hip-Hop/Rap', 'Electronic'],
    'Latin Pop': ['Pop', 'Reggaeton', 'R&B/Soul', 'Electronic'],
  };

  // First expand from neighbors of the user's actually detected genres
  const result = [...sorted.slice(0, limit)];
  for (const detected of sorted) {
    if (result.length >= limit) break;
    const neighbors = GENRE_NEIGHBORS[detected] || [];
    for (const n of neighbors) {
      if (result.length >= limit) break;
      if (!result.includes(n)) result.push(n);
    }
  }

  // Only use explicit topLanguages defaults when the user actually has those language signals
  const langs = Array.isArray(topLanguages) && topLanguages.length > 0 ? topLanguages : [];
  for (const lang of langs) {
    const defaults = LANGUAGE_DEFAULT_GENRES[String(lang || '').toLowerCase()] || [];
    for (const g of defaults) {
      if (result.length >= limit) break;
      if (!result.includes(g)) result.push(g);
    }
    if (result.length >= limit) break;
  }

  // Neutral global fallback only if neither detected genres nor language signals exist
  for (const g of ['Pop', 'Hip-Hop/Rap', 'R&B/Soul', 'Rock', 'Indie']) {
    if (result.length >= limit) break;
    if (!result.includes(g)) result.push(g);
  }

  return result.slice(0, limit);
}

function getGenreSearchQueries(genre, topLanguages = []) {
  const cleanGenre = String(genre || '').trim();
  const lower = cleanGenre.toLowerCase();
  const primaryLang = Array.isArray(topLanguages) && topLanguages[0] ? String(topLanguages[0]).toLowerCase() : '';

  if (lower === 'desi hip hop') {
    return {
      playlistQuery: 'desi hip hop top hits',
      songQueries: ['desi hip hop hits', 'indian rap best songs'],
    };
  }
  if (lower === 'punjabi pop') {
    return {
      playlistQuery: 'top punjabi hits',
      songQueries: ['punjabi pop hits', 'trending punjabi songs'],
    };
  }
  if (lower === 'bollywood') {
    return {
      playlistQuery: 'bollywood hits playlist',
      songQueries: ['best bollywood songs', 'hindi romantic hits'],
    };
  }
  if (lower === 'indian pop') {
    return {
      playlistQuery: 'indian pop hits',
      songQueries: ['indian pop top songs', 'indipop hits'],
    };
  }
  if (lower === 'lo-fi') {
    return {
      playlistQuery: primaryLang ? `${primaryLang} lofi chill` : 'lofi chill beats',
      songQueries: [primaryLang ? `${primaryLang} lofi songs` : 'lofi chill songs', 'chillhop lofi'],
    };
  }
  if (lower === 'sufi') {
    return {
      playlistQuery: 'sufi hits playlist',
      songQueries: ['best sufi songs', 'coke studio sufi'],
    };
  }
  if (lower === 'r&b/soul') {
    return {
      playlistQuery: 'r&b soul hits',
      songQueries: ['best r&b songs', 'modern r&b soul'],
    };
  }
  if (lower === 'hip-hop/rap') {
    return {
      playlistQuery: 'hip hop rap hits',
      songQueries: ['top hip hop rap songs', 'best rap hits'],
    };
  }

  return {
    playlistQuery: `${cleanGenre} hits playlist`,
    songQueries: [`best ${cleanGenre} songs`, `${cleanGenre} top hits`],
  };
}

module.exports = {
  resolveTopGenres,
  getGenreSearchQueries,
  fetchItunesArtistGenres,
  canonicalizeGenre,
};
