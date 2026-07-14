const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, 'data');
const DEFAULT_DOWNLOADS_DIR = path.join(DATA_DIR, 'downloads');
const DB_FILE = path.join(DATA_DIR, 'luids.json');

// Ensure directories exist
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DEFAULT_DOWNLOADS_DIR)) fs.mkdirSync(DEFAULT_DOWNLOADS_DIR, { recursive: true });

// Default DB structure
const DEFAULT_DB = {
  downloads: [],
  liked_songs: [],
  playlists: [],
  playlist_songs: [],
  followed_artists: [],
  saved_albums: [],
  recently_played: [],
  search_history: [],
  settings: {},
};

// Simple synchronous JSON database
class JsonDB {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        return { ...DEFAULT_DB, ...JSON.parse(raw) };
      }
    } catch (e) {
      console.warn('DB load error, using default:', e.message);
    }
    const data = { ...DEFAULT_DB };
    this._save(data);
    return data;
  }

  _save(data) {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
      console.error('DB save error:', e.message);
    }
  }

  get(table) {
    return this.data[table] || [];
  }

  save() {
    this._save(this.data);
  }
}

const db = new JsonDB(DB_FILE);

const getDownloadsDir = () => {
  const custom = db.data.settings?.downloadLocation;
  if (custom) {
    try {
      if (!fs.existsSync(custom)) fs.mkdirSync(custom, { recursive: true });
      return custom;
    } catch (e) {
      console.error('Custom download dir invalid:', e.message);
    }
  }
  return DEFAULT_DOWNLOADS_DIR;
};

module.exports = { db, getDownloadsDir, DATA_DIR };
