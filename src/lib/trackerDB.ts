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
}

export const initTrackerDB = async () => {
  return openDB('luids-tracker', 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('history')) {
        const store = db.createObjectStore('history', { keyPath: 'id' });
        store.createIndex('timestamp', 'timestamp');
        store.createIndex('songId', 'songId');
      }
    },
  });
};

export const addPlayEvent = async (event: PlayEvent) => {
  const db = await initTrackerDB();
  await db.add('history', event);
};

export const getAllPlayEvents = async (): Promise<PlayEvent[]> => {
  const db = await initTrackerDB();
  return db.getAllFromIndex('history', 'timestamp'); // Returns sorted by timestamp
};

export const clearPlayEvents = async () => {
  const db = await initTrackerDB();
  await db.clear('history');
};
