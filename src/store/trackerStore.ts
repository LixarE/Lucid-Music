import { create } from 'zustand';
import { addPlayEvent, addPlayEventsBatch, getAllPlayEvents } from '@/lib/trackerDB';
import type { PlayEvent } from '@/lib/trackerDB';
import { db, auth } from '@/lib/firebase';
import { collection, addDoc, getDocs, query, orderBy } from 'firebase/firestore';

interface FirestoreTimestampLike {
  toMillis?: () => number;
  seconds?: number;
}

interface FirestorePlayEventDoc {
  id?: string;
  songId?: string;
  title?: string;
  artist?: string;
  albumArt?: string;
  timestamp?: number | string | FirestoreTimestampLike;
  listenDuration?: number;
  duration?: number;
  trackDuration?: number;
  language?: string;
  source?: string;
  sessionId?: string;
}

interface TrackerState {
  events: PlayEvent[];
  isLoading: boolean;

  loadEvents: () => Promise<void>;
  logPlay: (event: Omit<PlayEvent, 'id' | 'timestamp'>) => Promise<void>;
  syncFromFirebase: () => Promise<void>;
}

export const useTrackerStore = create<TrackerState>((set, get) => ({
  events: [],
  isLoading: true,

  loadEvents: async () => {
    set({ isLoading: true });
    try {
      const rawEvents = await getAllPlayEvents();
      const localEvents = rawEvents.map(e => ({
        ...e,
        id: e.id || crypto.randomUUID(),
        timestamp:
          typeof e.timestamp === 'number' && !isNaN(e.timestamp)
            ? e.timestamp
            : Number(e.timestamp) || Date.now(),
        listenDuration: Number(e.listenDuration) || 0,
      }));
      set({ events: localEvents, isLoading: false });
    } catch (err) {
      console.error('Failed to load local tracker events', err);
      set({ isLoading: false });
    }
  },

  logPlay: async eventData => {
    const rawEvent: PlayEvent = {
      ...eventData,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    };

    const event = Object.fromEntries(
      Object.entries(rawEvent).filter(([, v]) => v !== undefined)
    ) as PlayEvent;

    try {
      await addPlayEvent(event);
      set(state => ({ events: [...state.events, event] }));
    } catch (e) {
      console.error('Local IDB save failed', e);
    }

    const user = auth.currentUser;
    if (user && db) {
      try {
        const historyRef = collection(db, `users/${user.uid}/history`);
        await addDoc(historyRef, event);
      } catch (e) {
        console.error('Firebase sync failed', e);
      }
    }
  },

  syncFromFirebase: async () => {
    const user = auth.currentUser;
    if (!user || !db) return;

    try {
      const historyRef = collection(db, `users/${user.uid}/history`);
      const q = query(historyRef, orderBy('timestamp', 'asc'));
      const snapshot = await getDocs(q);

      const remoteEvents: PlayEvent[] = snapshot.docs.map(docSnap => {
        const data = docSnap.data() as FirestorePlayEventDoc;
        const id = data.id || docSnap.id || crypto.randomUUID();
        const rawTs = data.timestamp;
        let ts: number;

        if (rawTs && typeof rawTs === 'object' && typeof rawTs.toMillis === 'function') {
          ts = rawTs.toMillis();
        } else if (rawTs && typeof rawTs === 'object' && typeof rawTs.seconds === 'number') {
          ts = rawTs.seconds * 1000;
        } else if (typeof rawTs === 'string') {
          const parsed = new Date(rawTs).getTime();
          ts = isNaN(parsed) ? Date.now() : parsed;
        } else if (typeof rawTs === 'number' && !isNaN(rawTs)) {
          ts = rawTs;
        } else {
          ts = Date.now();
        }

        return {
          id,
          songId: data.songId || '',
          title: data.title || '',
          artist: data.artist || '',
          albumArt: data.albumArt,
          timestamp: ts,
          listenDuration: Number(data.listenDuration ?? data.duration ?? 0),
          trackDuration: Number(data.trackDuration) || undefined,
          language: data.language || undefined,
          source: data.source,
          sessionId: data.sessionId,
        };
      });

      const localEvents = await getAllPlayEvents();
      const localIds = new Set(localEvents.map(e => e.id));
      const toAdd = remoteEvents.filter(re => !localIds.has(re.id));

      if (toAdd.length > 0) {
        await addPlayEventsBatch(toAdd);
        await get().loadEvents();
      }
    } catch (e) {
      console.error('Failed to sync from Firebase', e);
    }
  },
}));
