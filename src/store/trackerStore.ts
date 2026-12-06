import { create } from 'zustand';
import { addPlayEvent, addPlayEventsBatch, getAllPlayEvents } from '@/lib/trackerDB';
import type { PlayEvent } from '@/lib/trackerDB';
import { db, auth } from '@/lib/firebase';
import { collection, addDoc, getDocs, query, orderBy } from 'firebase/firestore';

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
        timestamp: typeof e.timestamp === 'number' && !isNaN(e.timestamp) ? e.timestamp : Number(e.timestamp) || Date.now(),
        listenDuration: Number(e.listenDuration) || 0,
      }));
      set({ events: localEvents, isLoading: false });
    } catch (err) {
      console.error('Failed to load local tracker events', err);
      set({ isLoading: false });
    }
  },

  logPlay: async (eventData) => {
    const rawEvent: PlayEvent = {
      ...eventData,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    };

    // Remove undefined values to prevent Firestore crashes
    const event = Object.fromEntries(
      Object.entries(rawEvent).filter(([_, v]) => v !== undefined)
    ) as PlayEvent;

    // Save locally
    try {
      await addPlayEvent(event);
      set(state => ({ events: [...state.events, event] }));
    } catch (e) {
      console.error('Local IDB save failed', e);
    }

    // Sync to Firebase if logged in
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
      
      const remoteEvents = snapshot.docs.map(doc => {
        const data = doc.data() as any;
        const id = data.id || doc.id || crypto.randomUUID();
        let ts = data.timestamp;
        if (ts && typeof ts === 'object' && typeof ts.toMillis === 'function') {
          ts = ts.toMillis();
        } else if (ts && typeof ts === 'object' && typeof ts.seconds === 'number') {
          ts = ts.seconds * 1000;
        } else if (typeof ts === 'string') {
          const parsed = new Date(ts).getTime();
          ts = isNaN(parsed) ? Date.now() : parsed;
        } else if (typeof ts !== 'number' || isNaN(ts)) {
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
          source: data.source,
          sessionId: data.sessionId,
        } as PlayEvent;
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
  }
}));
