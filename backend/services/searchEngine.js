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
const { SEED_CATALOG } = require('../data/seedCatalog');

const INDEX_FILE = path.join(__dirname, '..', 'data', 'vector_index.json');

class SearchEngine {
  constructor() {
    this.index = new Map(); // id -> TrackRecord (with Float32Array vector)
    this.fuse = null;
    this.isInitialized = false;
    this.initPromise = null;
    this.saveTimer = null;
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
    const items = Array.from(this.index.values()).map((t) => ({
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

  _serializeRecords() {
    const records = [];
    for (const t of this.index.values()) {
      records.push({
        ...t,
        vector: Array.from(t.vector),
      });
    }
    return records;
  }

  saveDiskIndex() {
    try {
      const records = this._serializeRecords();
      const dir = path.dirname(INDEX_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(INDEX_FILE, JSON.stringify(records), 'utf8');
      console.log(`[SearchEngine] Persisted index (${records.length} tracks) to ${INDEX_FILE}`);
    } catch (e) {
      console.warn('[SearchEngine] Failed to save disk index:', e.message);
    }
  }

  scheduleSaveDiskIndex(delayMs = 2000) {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      this.saveTimer = null;
      try {
        const records = this._serializeRecords();
        const dir = path.dirname(INDEX_FILE);
        await fs.promises.mkdir(dir, { recursive: true });
        await fs.promises.writeFile(INDEX_FILE, JSON.stringify(records), 'utf8');
      } catch (err) {
        console.warn('[SearchEngine] Async disk index save failed:', err.message);
      }
    }, delayMs);
    if (typeof this.saveTimer.unref === 'function') {
      this.saveTimer.unref();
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

  async ingestAll() {
    console.log('[SearchEngine] Starting full ingestion...');
    const allTracks = new Map();

    for (const t of SEED_CATALOG) {
      allTracks.set(t.id, { ...t });
    }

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

    let count = 0;
    for (const track of allTracks.values()) {
      const prevIndexed = this.index.get(String(track.id));
      const mergedTrack = prevIndexed?.skipCount
        ? { ...track, skipCount: Math.max(track.skipCount || 0, prevIndexed.skipCount) }
        : track;
      await this.indexTrack(mergedTrack, false);
      count++;
    }

    this.rebuildFuse();
    this.saveDiskIndex();
    console.log(`[SearchEngine] Ingestion complete: ${count} tracks indexed.`);
    return count;
  }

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

  async search(query, options = {}) {
    await this.initialize();

    const q = (query || '').trim();
    if (!q) {
      return { query: '', total: 0, results: [], artists: [] };
    }

    const limit = Math.max(1, Math.min(options.limit || 20, 50));
    const k = 60;
    const qLower = q.toLowerCase();

    const lexicalResults = this.fuse ? this.fuse.search(q, { limit: 40 }) : [];
    const lexicalRanks = new Map();

    lexicalResults.forEach((res, idx) => {
      const normScore = Math.max(0, 1 - (res.score || 0));
      lexicalRanks.set(res.item.id, { rank: idx + 1, score: normScore });
    });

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

    const qVector = await embeddingService.embed(q);
    const semanticScores = [];

    for (const track of this.index.values()) {
      const similarity = embeddingService.cosineSimilarity(qVector, track.vector);
      semanticScores.push({ id: track.id, similarity });
    }

    semanticScores.sort((a, b) => b.similarity - a.similarity);
    const topSemantic = semanticScores.slice(0, 30).filter((item) => item.similarity > 0.10);
    const semanticRanks = new Map();

    topSemantic.forEach((item, idx) => {
      semanticRanks.set(item.id, { rank: idx + 1, score: Math.max(0, item.similarity) });
    });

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

      const rrfLexical = r_lex ? (1.0 / (k + r_lex)) * (1.0 + lexScoreVal) : 0;
      const rrfSemantic = r_sem ? (1.0 / (k + r_sem)) * (1.0 + semScoreVal * 2.5) : 0;
      let rrfScore = rrfLexical + rrfSemantic;

      if (!r_lex && semScoreVal < 0.20) {
        rrfScore *= Math.max(0.1, Math.pow(semScoreVal / 0.20, 2));
      }

      const playCount = track.playCount || 0;
      const playBoost = Math.min(Math.log2(1 + playCount) * 0.10, 0.35);
      const likedBoost = track.isLiked ? 0.25 : 0.0;
      const skipCount = track.skipCount || 0;
      const skipPenalty = Math.min(skipCount * 0.08, 0.25);

      const engagementMultiplier = Math.max(0.6, 1.0 + playBoost + likedBoost - skipPenalty);
      const finalScore = rrfScore * engagementMultiplier;

      let matchType = 'hybrid';
      let matchedReason = '';

      if (r_lex && r_sem) {
        matchType = 'hybrid';
        matchedReason = `Matched title/artist and mood (${track.mood || 'vibe'})`;
      } else if (r_lex && !r_sem) {
        matchType = lex.score > 0.85 ? 'exact' : 'fuzzy';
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
        finalScore: Number((finalScore * 1000).toFixed(2)),
      });
    }

    fused.sort((a, b) => b.finalScore - a.finalScore);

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
    this.scheduleSaveDiskIndex();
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
searchEngine.initialize().catch((err) => {
  console.warn('[SearchEngine] Startup initialization failed:', err.message);
});

module.exports = searchEngine;
