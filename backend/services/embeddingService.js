/**
 * Local Vector Embedding Service using @xenova/transformers
 * Model: Xenova/all-MiniLM-L6-v2 (384-dimensional dense vectors)
 * Runs 100% locally and offline.
 */

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const CACHE_FILE = path.join(__dirname, '..', 'data', 'embeddings_cache.json');

class EmbeddingService {
  constructor() {
    this.pipeline = null;
    this.initPromise = null;
    this.modelName = 'Xenova/all-MiniLM-L6-v2';
    this.cache = new Map();
    this.loadCache();
  }

  loadCache() {
    try {
      if (fs.existsSync(CACHE_FILE)) {
        const raw = fs.readFileSync(CACHE_FILE, 'utf8');
        const data = JSON.parse(raw);
        for (const [key, vec] of Object.entries(data)) {
          this.cache.set(key, new Float32Array(vec));
        }
      }
    } catch (e) {
      console.warn('[EmbeddingService] Failed to load cache:', e.message);
    }
  }

  saveCache() {
    try {
      const obj = {};
      for (const [key, vec] of this.cache.entries()) {
        obj[key] = Array.from(vec);
      }
      const dir = path.dirname(CACHE_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(CACHE_FILE, JSON.stringify(obj), 'utf8');
    } catch (e) {
      console.warn('[EmbeddingService] Failed to save cache:', e.message);
    }
  }

  getHash(text) {
    return crypto.createHash('sha256').update(text.trim().toLowerCase()).digest('hex');
  }

  async getPipeline() {
    if (process.platform === 'android') {
      return null;
    }
    if (this.pipeline) return this.pipeline;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const { pipeline, env } = await import('@xenova/transformers');
        // Point cache to backend node_modules/@xenova/transformers/.cache
        const extractor = await pipeline('feature-extraction', this.modelName, {
          quantized: true,
        });
        this.pipeline = extractor;
        console.log(`[EmbeddingService] Loaded local model: ${this.modelName}`);
        return extractor;
      } catch (err) {
        console.warn('[EmbeddingService] Model initialization unavailable:', err.message);
        this.initPromise = null;
        return null;
      }
    })();

    return this.initPromise;
  }

  /**
   * Generates a 384-dimensional normalized vector for a text string.
   * @param {string} text
   * @returns {Promise<Float32Array>}
   */
  async embed(text) {
    if (!text || typeof text !== 'string' || process.platform === 'android') {
      return new Float32Array(384);
    }

    const clean = text.trim();
    if (!clean) return new Float32Array(384);

    const hash = this.getHash(clean);
    if (this.cache.has(hash)) {
      return this.cache.get(hash);
    }

    try {
      const extractor = await this.getPipeline();
      if (!extractor) {
        return new Float32Array(384);
      }

      const output = await extractor(clean, {
        pooling: 'mean',
        normalize: true,
      });

      const vector = new Float32Array(output.data);
      this.cache.set(hash, vector);

      // Save cache asynchronously when it grows
      if (this.cache.size % 20 === 0) {
        this.saveCache();
      }

      return vector;
    } catch (err) {
      console.warn('[EmbeddingService] Failed to embed text, using fallback vector:', err.message);
      return new Float32Array(384);
    }
  }

  /**
   * Batch embeds multiple texts sequentially or concurrently.
   * @param {string[]} texts
   * @returns {Promise<Float32Array[]>}
   */
  async embedBatch(texts) {
    const results = [];
    for (const text of texts) {
      results.push(await this.embed(text));
    }
    this.saveCache();
    return results;
  }

  /**
   * Fast Cosine Similarity between two L2-normalized 384-dimensional vectors.
   * Dot product is mathematically identical to cosine similarity when vectors are unit length.
   * @param {Float32Array|number[]} a
   * @param {Float32Array|number[]} b
   * @returns {number} Score between -1 and 1 (typically 0 to 1 for embeddings)
   */
  cosineSimilarity(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let dot = 0;
    const len = a.length;
    for (let i = 0; i < len; i++) {
      dot += a[i] * b[i];
    }
    return dot;
  }
}

const embeddingService = new EmbeddingService();
// Pre-warm the model
embeddingService.getPipeline().catch(() => {});

module.exports = embeddingService;
