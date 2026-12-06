import { openDB } from 'idb';

export interface PlayEvent {
  id: string; // uuid
  songId: string;
  title: string;
  artist: string;
  albumArt?: string;
  timestamp: number; // unix ms
  listenDuration: number; // seconds
  source?: string; // e.g., 'youtube', 'jiosaavn'
  sessionId?: string; // unique per single playback session so mid-song flushes never double-count plays
}

let dbPromise: Promise<any> | null = null;

export const initTrackerDB = async () => {
  if (!dbPromise) {
    dbPromise = openDB('luids-tracker', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('history')) {
          const store = db.createObjectStore('history', { keyPath: 'id' });
          store.createIndex('timestamp', 'timestamp');
          store.createIndex('songId', 'songId');
        }
      },
    });
  }
  return dbPromise;
};

export const addPlayEvent = async (event: PlayEvent) => {
  const db = await initTrackerDB();
  await db.put('history', event);
};

export const addPlayEventsBatch = async (events: PlayEvent[]) => {
  if (!events.length) return;
  const db = await initTrackerDB();
  const tx = db.transaction('history', 'readwrite');
  for (const event of events) {
    await tx.store.put(event);
  }
  await tx.done;
};

export const getAllPlayEvents = async (): Promise<PlayEvent[]> => {
  const db = await initTrackerDB();
  return db.getAllFromIndex('history', 'timestamp'); // Returns sorted by timestamp
};

export const getRecentPlayEvents = async (limitCount = 1000): Promise<PlayEvent[]> => {
  const db = await initTrackerDB();
  const index = db.transaction('history').store.index('timestamp');
  let cursor = await index.openCursor(null, 'prev');
  const items: PlayEvent[] = [];
  while (cursor && items.length < limitCount) {
    items.push(cursor.value);
    cursor = await cursor.continue();
  }
  return items.reverse(); // Return in chronological order
};

export const clearPlayEvents = async () => {
  const db = await initTrackerDB();
  await db.clear('history');
};
