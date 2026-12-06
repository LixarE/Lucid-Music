/**
 * Hybrid Semantic & Fuzzy Search Engine
 * Combines:
 * 1. Typo-tolerant lexical search (Fuse.js)
 * 2. Semantic vector search (384-d Cosine Similarity via all-MiniLM-L6-v2)
 * 3. Reciprocal Rank Fusion (RRF)
 * 4. Lightweight Engagement Ranking (Mini-BaRT: plays, likes, skip penalties)
 */

const path = require('path');
const fs = require('fs');
const Fuse = require('fuse.js');
const embeddingService = require('./embeddingService');
const { db } = require('../database');

const INDEX_FILE = path.join(__dirname, '..', 'data', 'vector_index.json');

// Curated seed catalog representing diverse moods, genres, and languages
// so the semantic & mood search performs brilliantly out of the box
const SEED_CATALOG = [
  {
    id: 'tum_hi_ho',
    source: 'jiosaavn',
    title: 'Tum Hi Ho',
    artist: 'Arijit Singh, Mithoon',
    album: 'Aashiqui 2',
    albumArt: 'https://c.saavncdn.com/264/Aashiqui-2-Hindi-2013-500x500.jpg',
    duration: 262,
    genre: 'Bollywood, Romantic, Acoustic Ballad',
    mood: 'Emotional, Sad, Heartfelt, Romantic, Late Night, Love',
    language: 'Hindi',
    description: 'Iconic soulful romantic ballad expressing intense devotion, emotional longing, and heartbreak.',
    playCount: 18,
    isLiked: true,
  },
  {
    id: 'kesariya',
    source: 'jiosaavn',
    title: 'Kesariya',
    artist: 'Arijit Singh, Pritam, Amitabh Bhattacharya',
    album: 'Brahmastra',
    albumArt: 'https://c.saavncdn.com/391/Kesariya-From-Brahmastra-Hindi-2022-20220717092820-500x500.jpg',
    duration: 268,
    genre: 'Bollywood, Romantic Pop',
    mood: 'Happy, Uplifting, Romantic, Warm, Summer, Love, Joyful',
    language: 'Hindi',
    description: 'Vibrant celebratory romantic track filled with saffron colors, love, and sunny positive vibes.',
    playCount: 12,
    isLiked: true,
  },
  {
    id: 'channa_mereya',
    source: 'jiosaavn',
    title: 'Channa Mereya',
    artist: 'Arijit Singh, Pritam',
    album: 'Ae Dil Hai Mushkil',
    albumArt: 'https://c.saavncdn.com/257/Ae-Dil-Hai-Mushkil-Hindi-2016-500x500.jpg',
    duration: 289,
    genre: 'Sufi Rock, Emotional Ballad',
    mood: 'Sad, Heartbreak, Unrequited Love, Melancholy, Tearjerker, Pain',
    language: 'Hindi',
    description: 'Ultimate wedding farewell and heartbreak anthem depicting grief, unrequited love, and sorrow.',
    playCount: 9,
    isLiked: false,
  },
  {
    id: '11k_seedhe_maut',
    source: 'jiosaavn',
    title: '11K',
    artist: 'Seedhe Maut',
    album: '11K',
    albumArt: 'https://c.saavncdn.com/831/11K-Hindi-2023-20250319053257-500x500.jpg',
    duration: 174,
    genre: 'Desi Hip Hop, Underground Rap, Drill',
    mood: 'Energetic, Aggressive, Workout, Hype, High Energy, Gym, Confidence',
    language: 'Hindi',
    description: 'Fast-paced aggressive Indian rap flow with hard hitting trap drums, heavy bass, and swagger.',
    playCount: 25,
    isLiked: true,
  },
  {
    id: 'namastute',
    source: 'jiosaavn',
    title: 'Namastute',
    artist: 'Seedhe Maut, Sez on the Beat',
    album: 'Nayaab',
    albumArt: 'https://c.saavncdn.com/624/Nayaab-Hindi-2022-20220519092820-500x500.jpg',
    duration: 201,
    genre: 'Desi Hip Hop, Trap',
    mood: 'Hardcore, Raw, Intense, Workout, Motivation, Energetic',
    language: 'Hindi',
    description: 'Power-packed explosive hip hop anthem full of adrenaline, lyrical agility, and punchy 808s.',
    playCount: 14,
    isLiked: true,
  },
  {
    id: 'starboy_weekend',
    source: 'youtube',
    title: 'Starboy',
    artist: 'The Weeknd, Daft Punk',
    album: 'Starboy',
    albumArt: 'https://i.ytimg.com/vi/34Na4j8AVgA/hqdefault.jpg',
    duration: 230,
    genre: 'R&B, Synthwave, Electro Pop',
    mood: 'Late Night, Dark Pop, Night Drive, Cool, Confident, Stylish',
    language: 'English',
    description: 'Sleek nocturnal electronic R&B beat perfect for night drives and urban city vibes.',
    playCount: 10,
    isLiked: true,
  },
  {
    id: 'blinding_lights',
    source: 'youtube',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    album: 'After Hours',
    albumArt: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/hqdefault.jpg',
    duration: 200,
    genre: 'Synthwave, 80s Retro, Dance Pop',
    mood: 'Fast, Cardio Workout, Running, Upbeat, Night Drive, Euphoric',
    language: 'English',
    description: 'High-octane 80s synth-pop rush with driving synthesizer beats and nostalgic neon energy.',
    playCount: 15,
    isLiked: false,
  },
  {
    id: 'fix_you_coldplay',
    source: 'youtube',
    title: 'Fix You',
    artist: 'Coldplay',
    album: 'X&Y',
    albumArt: 'https://i.ytimg.com/vi/k4V3Mo61fJM/hqdefault.jpg',
    duration: 295,
    genre: 'Alternative Rock, Post-Britpop',
    mood: 'Sad, Comforting, Healing, Late Night, Emotional, Hopeful, Cathartic',
    language: 'English',
    description: 'Deeply emotional anthem about grief, loss, learning from mistakes, and soothing comfort.',
    playCount: 7,
    isLiked: true,
  },
  {
    id: 'stay_kid_laroi',
    source: 'youtube',
    title: 'STAY',
    artist: 'The Kid LAROI, Justin Bieber',
    album: 'F*CK LOVE 3',
    albumArt: 'https://i.ytimg.com/vi/kTJczUoc26U/hqdefault.jpg',
    duration: 141,
    genre: 'Pop, Synth-rock',
    mood: 'Catchy, Energetic, Party, Fast, Upbeat, Youthful',
    language: 'English',
    description: 'Addictive high-tempo pop track with rapid vocal melodies and bouncy electronic drums.',
    playCount: 8,
    isLiked: false,
  },
  {
    id: 'lofi_chill_beats',
    source: 'youtube',
    title: 'Late Night Chill Study Beats',
    artist: 'Lofi Girl, ChilledCow',
    album: 'Lofi Sleep & Study',
    albumArt: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    duration: 180,
    genre: 'Lofi Hip Hop, Instrumental, Chillhop',
    mood: 'Chill, Relaxing, Study, Sleep, Calm, Peaceful, Cozy, Rain',
    language: 'Instrumental',
    description: 'Gentle vinyl crackles, mellow piano chords, and soft hip hop drum loops for focus and relaxation.',
    playCount: 22,
    isLiked: true,
  },
  {
    id: 'illuminate_nirvair',
    source: 'jiosaavn',
    title: '295',
    artist: 'Sidhu Moose Wala',
    album: 'Moosetape',
    albumArt: 'https://c.saavncdn.com/131/Moosetape-Punjabi-2021-20210514124921-500x500.jpg',
    duration: 270,
    genre: 'Punjabi Hip Hop, Gangsta Rap',
    mood: 'Bold, Aggressive, Gym Workout, Intense, Powerful, Defiant',
    language: 'Punjabi',
    description: 'Iconic hard-hitting Punjabi rap track with powerful social commentary and heavy brass beats.',
    playCount: 30,
    isLiked: true,
  },
  {
    id: 'raataan_lambiyan',
    source: 'jiosaavn',
    title: 'Raataan Lambiyan',
    artist: 'Jubin Nautiyal, Asees Kaur, Tanishk Bagchi',
    album: 'Shershaah',
    albumArt: 'https://c.saavncdn.com/974/Raataan-Lambiyan-From-Shershaah--Hindi-2021-20210729181107-500x500.jpg',
    duration: 230,
    genre: 'Bollywood Romantic, Acoustic',
    mood: 'Sweet, Romantic, Relaxing, Peaceful, Love, Melodious, Monsoon',
    language: 'Hindi',
    description: 'Gentle romantic duet celebrating quiet moments, long nights together, and sweet tender affection.',
    playCount: 11,
    isLiked: true,
  },
];

class SearchEngine {
  constructor() {
    this.index = new Map(); // id -> TrackRecord (with Float32Array vector)
    this.fuse = null;
    this.isInitialized = false;
    this.initPromise = null;
  }

  buildDocumentText(track) {
    const parts = [];
    if (track.title) parts.push(`Title: ${track.title}`);
    if (track.artist) parts.push(`Artist: ${track.artist}`);
    if (track.album && track.album !== track.title) parts.push(`Album: ${track.album}`);
    if (track.genre) parts.push(`Genre: ${track.genre}`);
    if (track.mood) parts.push(`Mood: ${track.mood}`);
    if (track.language) parts.push(`Language: ${track.language}`);
    if (track.description) parts.push(`Description: ${track.description}`);
    if (track.lyricsSnippet) parts.push(`Lyrics: ${track.lyricsSnippet}`);
    return parts.join(' | ');
  }

  inferMoodAndGenre(track) {
    const combined = `${track.title || ''} ${track.artist || ''} ${track.album || ''}`.toLowerCase();
    const moods = [];
    const genres = [];

    if (combined.includes('arijit') || combined.includes('jubin') || combined.includes('atif') || combined.includes('love') || combined.includes('dil')) {
      moods.push('Romantic', 'Heartfelt', 'Emotional');
      genres.push('Bollywood Romantic');
    }
    if (combined.includes('sad') || combined.includes('dard') || combined.includes('alone') || combined.includes('crying') || combined.includes('judai')) {
      moods.push('Sad', 'Heartbreak', 'Melancholy');
    }
    if (combined.includes('seedhe maut') || combined.includes('krsna') || combined.includes('raftaar') || combined.includes('rap') || combined.includes('hip hop') || combined.includes('drill')) {
      moods.push('Energetic', 'Aggressive', 'Workout', 'Hype');
      genres.push('Desi Hip Hop', 'Trap');
    }
    if (combined.includes('chill') || combined.includes('lofi') || combined.includes('relax') || combined.includes('night') || combined.includes('sleep') || combined.includes('study')) {
      moods.push('Chill', 'Late Night', 'Relaxing', 'Peaceful');
      genres.push('Lo-fi', 'Ambient');
    }
    if (combined.includes('party') || combined.includes('dance') || combined.includes('club') || combined.includes('remix')) {
      moods.push('Party', 'High Energy', 'Fun');
      genres.push('Dance Pop', 'EDM');
    }
    if (combined.includes('punjabi') || combined.includes('moose wala') || combined.includes('diljit') || combined.includes('karan aujla')) {
      moods.push('Bold', 'Upbeat', 'Workout');
      genres.push('Punjabi');
    }

    return {
      genre: track.genre || (genres.length ? genres.join(', ') : 'Pop'),
      mood: track.mood || (moods.length ? moods.join(', ') : 'Melodious, Chill'),
    };
  }

  rebuildFuse() {
    const items = Array.from(this.index.values()).map(t => ({
      id: t.id,
      title: t.title || '',
      artist: t.artist || '',
      album: t.album || '',
      genre: t.genre || '',
      mood: t.mood || '',
    }));

    this.fuse = new Fuse(items, {
      keys: [
        { name: 'title', weight: 0.50 },
        { name: 'artist', weight: 0.25 },
        { name: 'album', weight: 0.10 },
        { name: 'genre', weight: 0.08 },
        { name: 'mood', weight: 0.07 },
      ],
      threshold: 0.45,
      distance: 100,
      includeScore: true,
      minMatchCharLength: 2,
      ignoreLocation: true,
    });
  }

  saveDiskIndex() {
    try {
      const records = [];
      for (const t of this.index.values()) {
        records.push({
          ...t,
          vector: Array.from(t.vector), // Convert TypedArray to JSON array
        });
      }
      const dir = path.dirname(INDEX_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(INDEX_FILE, JSON.stringify(records, null, 2), 'utf8');
      console.log(`[SearchEngine] Persisted index (${records.length} tracks) to ${INDEX_FILE}`);
    } catch (e) {
      console.warn('[SearchEngine] Failed to save disk index:', e.message);
    }
  }

  loadDiskIndex() {
    try {
      if (fs.existsSync(INDEX_FILE)) {
        const raw = fs.readFileSync(INDEX_FILE, 'utf8');
        const list = JSON.parse(raw);
        for (const item of list) {
          this.index.set(item.id, {
            ...item,
            vector: new Float32Array(item.vector),
          });
        }
        console.log(`[SearchEngine] Loaded ${this.index.size} tracks from vector index`);
        this.rebuildFuse();
        return true;
      }
    } catch (e) {
      console.warn('[SearchEngine] Failed to load disk index:', e.message);
    }
    return false;
  }

  async initialize() {
    if (this.isInitialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        console.log('[SearchEngine] Initializing hybrid search pipeline...');
        const loaded = this.loadDiskIndex();

        // On Android, initialize instantly in lightweight mode
        if (process.platform === 'android') {
          if (!loaded) {
            for (const t of SEED_CATALOG) {
              this.index.set(t.id, {
                ...t,
                docText: this.buildDocumentText(t),
                vector: new Float32Array(384),
                updatedAt: Date.now(),
              });
            }
            this.rebuildFuse();
          }
          this.isInitialized = true;
          console.log(`[SearchEngine] Ready on Android with ${this.index.size} indexed tracks`);
          return;
        }

        // If index is empty or fresh, perform initial ingestion
        if (!loaded || this.index.size === 0) {
          await this.ingestAll();
        }

        this.isInitialized = true;
        console.log(`[SearchEngine] Ready with ${this.index.size} indexed tracks`);
      } catch (err) {
        console.warn('[SearchEngine] Initialization non-fatal warning:', err.message);
        this.rebuildFuse();
        this.isInitialized = true;
      }
    })();

    return this.initPromise;
  }

  /**
   * Ingests songs from:
   * 1. SEED_CATALOG
   * 2. backend/data/luids.json (liked_songs, playlist_songs, downloads, recently_played)
   */
  async ingestAll() {
    console.log('[SearchEngine] Starting full ingestion...');
    const allTracks = new Map();

    // 1. Add seed tracks
    for (const t of SEED_CATALOG) {
      allTracks.set(t.id, { ...t });
    }

    // 2. Add tracks from database
    try {
      const liked = db.get('liked_songs') || [];
      const playlistSongs = db.get('playlist_songs') || [];
      const downloads = db.get('downloads') || [];
      const recent = db.get('recently_played') || [];

      for (const s of liked) {
        if (!s || !s.id) continue;
        allTracks.set(s.id, {
          ...s,
          isLiked: true,
          playCount: (allTracks.get(s.id)?.playCount || 0) + 5,
        });
      }

      for (const s of playlistSongs) {
        if (!s || !s.id) continue;
        const existing = allTracks.get(s.id);
        allTracks.set(s.id, {
          ...(existing || s),
          playCount: (existing?.playCount || 0) + 2,
        });
      }

      for (const s of downloads) {
        if (!s || !s.id) continue;
        const existing = allTracks.get(s.id);
        allTracks.set(s.id, {
          ...(existing || s),
          isDownloaded: true,
          playCount: (existing?.playCount || 0) + 3,
        });
      }

      for (const s of recent) {
        if (!s || !s.id) continue;
        const existing = allTracks.get(s.id);
        allTracks.set(s.id, {
          ...(existing || s),
          playCount: (existing?.playCount || 0) + 1,
        });
      }
    } catch (e) {
      console.warn('[SearchEngine] DB ingestion warning:', e.message);
    }

    // 3. Process, embed and index each track
    let count = 0;
    for (const track of allTracks.values()) {
      await this.indexTrack(track, false);
      count++;
    }

    this.rebuildFuse();
    this.saveDiskIndex();
    console.log(`[SearchEngine] Ingestion complete: ${count} tracks indexed.`);
    return count;
  }

  /**
   * Indexes a single track: extracts metadata, infers mood/genre, computes vector embedding.
   */
  async indexTrack(track, save = true) {
    if (!track || !track.id || !track.title) return null;

    const { genre, mood } = this.inferMoodAndGenre(track);
    const enriched = {
      id: String(track.id),
      source: track.source || 'jiosaavn',
      title: track.title,
      artist: track.artist || 'Unknown Artist',
      album: track.album || track.title,
      albumArt: track.albumArt || track.coverArt || track.image || '',
      duration: track.duration || 0,
      genre,
      mood,
      language: track.language || '',
      description: track.description || '',
      playCount: track.playCount || 0,
      skipCount: track.skipCount || 0,
      isLiked: !!track.isLiked,
    };

    const docText = this.buildDocumentText(enriched);
    const vector = await embeddingService.embed(docText);

    const record = {
      ...enriched,
      docText,
      vector,
      updatedAt: Date.now(),
    };

    this.index.set(record.id, record);

    if (save) {
      this.rebuildFuse();
      this.saveDiskIndex();
    }

    return record;
  }

  /**
   * Main Hybrid Search pipeline:
   * 1. Lexical / Fuzzy Match
   * 2. Semantic Vector Similarity Search
   * 3. Reciprocal Rank Fusion (RRF)
   * 4. Mini-BaRT Engagement Boost (play count, likes, skip penalty)
   * @param {string} query
   * @param {object} options
   */
  async search(query, options = {}) {
    await this.initialize();

    const q = (query || '').trim();
    if (!q) {
      return { query: '', total: 0, results: [], artists: [] };
    }

    const limit = Math.max(1, Math.min(options.limit || 20, 50));
    const k = 60; // Standard RRF smoothing constant
    const qLower = q.toLowerCase();

    // ─────────────────────────────────────────────────────────────
    // Stage 1: Lexical / Fuzzy Search via Fuse.js
    // ─────────────────────────────────────────────────────────────
    const lexicalResults = this.fuse ? this.fuse.search(q, { limit: 40 }) : [];
    const lexicalRanks = new Map(); // id -> { rank, score }

    lexicalResults.forEach((res, idx) => {
      // Fuse.js score: 0 is perfect match, 1 is poor match
      const normScore = Math.max(0, 1 - (res.score || 0));
      lexicalRanks.set(res.item.id, {
        rank: idx + 1,
        score: normScore,
      });
    });

    // Special bonus for exact substring or title equality
    for (const track of this.index.values()) {
      const tLower = track.title.toLowerCase();
      const aLower = track.artist.toLowerCase();
      if (tLower === qLower || aLower === qLower) {
        lexicalRanks.set(track.id, { rank: 1, score: 1.0 });
      } else if (tLower.startsWith(qLower) || aLower.startsWith(qLower)) {
        if (!lexicalRanks.has(track.id) || lexicalRanks.get(track.id).rank > 3) {
          lexicalRanks.set(track.id, { rank: 2, score: 0.95 });
        }
      }
    }

    // ─────────────────────────────────────────────────────────────
    // Stage 2: Semantic Vector Similarity Search
    // ─────────────────────────────────────────────────────────────
    const qVector = await embeddingService.embed(q);
    const semanticScores = [];

    for (const track of this.index.values()) {
      const similarity = embeddingService.cosineSimilarity(qVector, track.vector);
      semanticScores.push({ id: track.id, similarity });
    }

    // Rank all tracks by cosine similarity
    semanticScores.sort((a, b) => b.similarity - a.similarity);
    
    // Select top semantic candidates (up to 30, requiring positive similarity > 0.10)
    const topSemantic = semanticScores.slice(0, 30).filter(item => item.similarity > 0.10);
    const semanticRanks = new Map(); // id -> { rank, score }
    
    topSemantic.forEach((item, idx) => {
      semanticRanks.set(item.id, {
        rank: idx + 1,
        score: Math.max(0, item.similarity),
      });
    });

    // ─────────────────────────────────────────────────────────────
    // Stage 3: Reciprocal Rank Fusion (RRF) & Engagement Weighting
    // ─────────────────────────────────────────────────────────────
    // Candidates are the union of lexical and semantic matches
    const candidateIds = new Set([...lexicalRanks.keys(), ...semanticRanks.keys()]);
    const fused = [];

    for (const id of candidateIds) {
      const track = this.index.get(id);
      if (!track) continue;

      const lex = lexicalRanks.get(id);
      const sem = semanticRanks.get(id);

      const r_lex = lex ? lex.rank : null;
      const r_sem = sem ? sem.rank : null;

      const lexScoreVal = lex ? lex.score : 0;
      const semScoreVal = sem ? sem.score : 0;

      // Base RRF formula weighted by relevance confidence
      const rrfLexical = r_lex ? (1.0 / (k + r_lex)) * (1.0 + lexScoreVal) : 0;
      const rrfSemantic = r_sem ? (1.0 / (k + r_sem)) * (1.0 + semScoreVal * 2.5) : 0;
      let rrfScore = rrfLexical + rrfSemantic;

      // If a song has zero lexical match, only allow it to rank high if semantic similarity is genuinely strong
      if (!r_lex && semScoreVal < 0.20) {
        rrfScore *= Math.max(0.1, Math.pow(semScoreVal / 0.20, 2));
      }

      // ───────────────────────────────────────────────────────────
      // Stage 4: Lightweight Engagement Weighting (Mini-BaRT)
      // ───────────────────────────────────────────────────────────
      // 1. Play count boost: logarithmic curve (up to +35%)
      const playCount = track.playCount || 0;
      const playBoost = Math.min(Math.log2(1 + playCount) * 0.10, 0.35);

      // 2. Liked / Favorited status boost: (+25%)
      const likedBoost = track.isLiked ? 0.25 : 0.0;

      // 3. Skip Penalty: penalize songs skipped in first 30 seconds
      const skipCount = track.skipCount || 0;
      const skipPenalty = Math.min(skipCount * 0.08, 0.25);

      const engagementMultiplier = Math.max(0.6, 1.0 + playBoost + likedBoost - skipPenalty);
      const finalScore = rrfScore * engagementMultiplier;

      // Determine match classification
      let matchType = 'hybrid';
      let matchedReason = '';

      if (r_lex && r_sem) {
        matchType = 'hybrid';
        matchedReason = `Matched title/artist and mood (${track.mood || 'vibe'})`;
      } else if (r_lex && !r_sem) {
        matchType = (lex.score > 0.85) ? 'exact' : 'fuzzy';
        matchedReason = matchType === 'exact' ? 'Exact title/artist match' : 'Fuzzy keyword match';
      } else if (!r_lex && r_sem) {
        matchType = 'semantic';
        matchedReason = `Matched mood & theme (${track.mood || track.genre || 'concept'})`;
      }

      fused.push({
        id: track.id,
        source: track.source,
        title: track.title,
        artist: track.artist,
        album: track.album,
        albumArt: track.albumArt,
        duration: track.duration,
        genre: track.genre,
        mood: track.mood,
        matchType,
        matchedReason,
        similarityScore: sem ? Number(sem.score.toFixed(3)) : 0,
        lexicalScore: lex ? Number(lex.score.toFixed(3)) : 0,
        engagementBoost: Number((engagementMultiplier - 1.0).toFixed(2)),
        finalScore: Number((finalScore * 1000).toFixed(2)), // Scale for readability
      });
    }

    // Sort by final score descending
    fused.sort((a, b) => b.finalScore - a.finalScore);

    // Extract unique matched artists
    const artistMap = new Map();
    for (const item of fused) {
      if (!artistMap.has(item.artist)) {
        artistMap.set(item.artist, {
          name: item.artist,
          image: item.albumArt,
          source: item.source,
        });
      }
    }

    return {
      query: q,
      total: fused.length,
      results: fused.slice(0, limit),
      artists: Array.from(artistMap.values()).slice(0, 6),
    };
  }

  /**
   * Records an engagement signal (play or skip) to continuously improve ranking.
   */
  recordInteraction(songId, type = 'play') {
    const track = this.index.get(String(songId));
    if (!track) return false;

    if (type === 'play') {
      track.playCount = (track.playCount || 0) + 1;
    } else if (type === 'skip') {
      track.skipCount = (track.skipCount || 0) + 1;
    } else if (type === 'like') {
      track.isLiked = true;
    } else if (type === 'unlike') {
      track.isLiked = false;
    }

    track.updatedAt = Date.now();
    return true;
  }

  getStats() {
    return {
      totalIndexed: this.index.size,
      model: embeddingService.modelName,
      vectorDimension: 384,
      isInitialized: this.isInitialized,
    };
  }
}

const searchEngine = new SearchEngine();
// Start initialization in background
searchEngine.initialize().catch(() => {});

module.exports = searchEngine;
