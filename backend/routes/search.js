/**
 * Hybrid Semantic & Fuzzy Song Search API Route
 * Combines:
 * - Typo-tolerant lexical search (Fuse.js)
 * - Semantic vector embeddings (all-MiniLM-L6-v2)
 * - Reciprocal Rank Fusion (RRF)
 * - Lightweight engagement ranking (Mini-BaRT)
 */

const express = require('express');
const router = express.Router();
const searchEngine = require('../services/searchEngine');
const { stripProtoPollutionKeys } = require('../utils/security');

const ALLOWED_INTERACTIONS = new Set(['play', 'skip', 'like', 'unlike']);

// ─── GET /api/search?q=<query>&limit=20 ─────────────────────────────────────────
router.get('/', async (req, res) => {
  const startTime = Date.now();
  try {
    const { q = '', limit = 20 } = req.query;
    if (!q || typeof q !== 'string' || !q.trim()) {
      return res.json({
        query: '',
        total: 0,
        results: [],
        artists: [],
        executionTimeMs: 0,
      });
    }

    const searchResponse = await searchEngine.search(q.trim(), {
      limit: Math.max(1, Math.min(50, parseInt(limit, 10) || 20)),
    });

    const executionTimeMs = Date.now() - startTime;

    res.json({
      ...searchResponse,
      executionTimeMs,
    });
  } catch (err) {
    console.error('[SearchRoute] error:', err.message);
    res.status(500).json({
      error: 'Hybrid search failed',
      results: [],
      artists: [],
      executionTimeMs: Date.now() - startTime,
    });
  }
});

// ─── POST /api/search/index ────────────────────────────────────────────────────
// Ingest one or more tracks into the hybrid index
router.post('/index', async (req, res) => {
  try {
    const { track, tracks } = req.body || {};
    if (Array.isArray(tracks) && tracks.length > 0) {
      let count = 0;
      for (const rawT of tracks.slice(0, 500)) {
        const t = stripProtoPollutionKeys(rawT);
        if (t && t.id && t.title) {
          await searchEngine.indexTrack(t, false);
          count++;
        }
      }
      searchEngine.rebuildFuse();
      searchEngine.saveDiskIndex();
      return res.json({ success: true, count });
    }

    const cleanTrack = stripProtoPollutionKeys(track);
    if (cleanTrack && cleanTrack.id && cleanTrack.title) {
      const indexed = await searchEngine.indexTrack(cleanTrack, true);
      return res.json({ success: true, track: indexed });
    }

    res.status(400).json({ error: 'Valid track or tracks array required' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/search/reindex ──────────────────────────────────────────────────
// Trigger a full re-indexing of the local library and seed catalog
router.post('/reindex', async (req, res) => {
  try {
    const count = await searchEngine.ingestAll();
    res.json({ success: true, indexedCount: count });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/search/interaction ──────────────────────────────────────────────
// Record user engagement (play, skip < 30s, like, unlike) for Mini-BaRT ranking
router.post('/interaction', (req, res) => {
  try {
    const { songId, type = 'play' } = req.body || {};
    if (!songId || typeof songId !== 'string') {
      return res.status(400).json({ error: 'songId required' });
    }
    if (!ALLOWED_INTERACTIONS.has(type)) {
      return res.status(400).json({ error: 'Invalid interaction type' });
    }
    const success = searchEngine.recordInteraction(songId, type);
    res.json({ success });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/search/stats ─────────────────────────────────────────────────────
router.get('/stats', (req, res) => {
  try {
    res.json(searchEngine.getStats());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
