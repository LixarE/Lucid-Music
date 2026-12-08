const fs = require('fs');
const path = require('path');

class SafeCache {
  constructor(dir) {
    this.map = new Map();
    this.dir = dir;
    if (this.dir) {
      try {
        if (!fs.existsSync(this.dir)) fs.mkdirSync(this.dir, { recursive: true });
      } catch (err) {
        console.warn('[SafeCache] Cache directory unavailable:', err.message);
        this.dir = null;
      }
    }
  }

  _filePath(key) {
    const safeKey = encodeURIComponent(String(key || '')).slice(0, 100);
    return path.join(this.dir, safeKey);
  }

  async get(key) {
    if (this.map.has(key)) return this.map.get(key);
    if (this.dir) {
      try {
        const filePath = this._filePath(key);
        if (fs.existsSync(filePath)) {
          const buf = (await fs.promises.readFile(filePath)).buffer;
          this.map.set(key, buf);
          return buf;
        }
      } catch (err) {
        if (err.code !== 'ENOENT') console.warn('[SafeCache] Read error:', err.message);
      }
    }
    return undefined;
  }

  async set(key, value) {
    this.map.set(key, value);
    if (this.dir) {
      try {
        await fs.promises.writeFile(this._filePath(key), Buffer.from(value));
      } catch (err) {
        console.warn('[SafeCache] Write error:', err.message);
      }
    }
  }

  async remove(key) {
    this.map.delete(key);
    if (this.dir) {
      try {
        const filePath = this._filePath(key);
        if (fs.existsSync(filePath)) await fs.promises.unlink(filePath);
      } catch (err) {
        if (err.code !== 'ENOENT') console.warn('[SafeCache] Remove error:', err.message);
      }
    }
  }
}

const defaultCacheDir = path.join(__dirname, 'data', 'cache');
const sharedCache = new SafeCache(defaultCacheDir);

module.exports = { SafeCache, sharedCache };
