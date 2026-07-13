import { create } from 'zustand';
import { addPlayEvent, getAllPlayEvents } from '@/lib/trackerDB';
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
      const localEvents = await getAllPlayEvents();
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
      
      const remoteEvents = snapshot.docs.map(doc => doc.data() as PlayEvent);
      const localEvents = await getAllPlayEvents();
      
      const localIds = new Set(localEvents.map(e => e.id));
      
      // Merge remote into local (only missing ones)
      let added = false;
      for (const re of remoteEvents) {
        if (!localIds.has(re.id)) {
          await addPlayEvent(re);
          added = true;
        }
      }
      
      if (added) {
        await get().loadEvents();
      }
    } catch (e) {
      console.error('Failed to sync from Firebase', e);
    }
  }
}));
