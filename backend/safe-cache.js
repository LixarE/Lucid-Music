const fs = require('fs');
const path = require('path');

class SafeCache {
  constructor(dir) {
    this.map = new Map();
    this.dir = dir;
    if (this.dir) {
      try {
        if (!fs.existsSync(this.dir)) fs.mkdirSync(this.dir, { recursive: true });
      } catch (e) {
        this.dir = null;
      }
    }
  }

  async get(key) {
    if (this.map.has(key)) return this.map.get(key);
    if (this.dir) {
      try {
        const safeKey = encodeURIComponent(String(key || '')).slice(0, 100);
        const filePath = path.join(this.dir, safeKey);
        if (fs.existsSync(filePath)) {
          const buf = (await fs.promises.readFile(filePath)).buffer;
          this.map.set(key, buf);
          return buf;
        }
      } catch (e) {}
    }
    return undefined;
  }

  async set(key, value) {
    this.map.set(key, value);
    if (this.dir) {
      try {
        const safeKey = encodeURIComponent(String(key || '')).slice(0, 100);
        const filePath = path.join(this.dir, safeKey);
        await fs.promises.writeFile(filePath, Buffer.from(value));
      } catch (e) {}
    }
  }

  async remove(key) {
    this.map.delete(key);
    if (this.dir) {
      try {
        const safeKey = encodeURIComponent(String(key || '')).slice(0, 100);
        const filePath = path.join(this.dir, safeKey);
        if (fs.existsSync(filePath)) await fs.promises.unlink(filePath);
      } catch (e) {}
    }
  }
}

const defaultCacheDir = path.join(__dirname, 'data', 'cache');
const sharedCache = new SafeCache(defaultCacheDir);

module.exports = { SafeCache, sharedCache };
