import {
  collection,
  getDocs,
  setDoc,
  doc,
  deleteDoc,
  writeBatch,
  query,
  orderBy,
  limit,
  onSnapshot,
  type Unsubscribe,
  type DocumentData,
} from 'firebase/firestore';
import { db, auth } from './firebase';
import * as localDb from './libraryDB';
import { MASTER_PLAYLIST_ID } from './libraryDB';
import type {
  Song,
  LocalPlaylist,
  FollowedArtistRecord,
  SavedAlbumRecord,
} from '@/types/media';

interface FirestorePlaylistSongDoc {
  id?: string;
  song?: Song;
  addedAt?: number;
  order?: number;
}

interface FirestoreRecentAlbumDoc {
  id?: string;
  name?: string;
  artist?: string;
  coverArt?: string;
  playedAt?: number;
}

let unsubscribeListeners: Unsubscribe[] = [];
let playlistSongsUnsubscribers: Record<string, Unsubscribe> = {};

let lastFullSyncTime = 0;
const FULL_SYNC_INTERVAL_MS = 2 * 60 * 1000;

const DOWNLOAD_METADATA_KEYS = [
  'file_path',
  'file_size',
  'quality',
  'format',
  'downloaded_at',
  'play_count',
  'last_played',
  'streamLocalUrl',
] as const;

export const syncNonRealtimeData = async () => {
  const user = auth.currentUser;
  if (!user || !db) return;

  const now = Date.now();
  if (now - lastFullSyncTime < FULL_SYNC_INTERVAL_MS) {
    return;
  }
  lastFullSyncTime = now;

  try {
    const userRef = doc(db, 'users', user.uid);

    // ── Liked Songs ──────────────────────────────────────────────────────────
    const likedSnap = await getDocs(collection(userRef, 'likedSongs'));
    const cloudLikedIds = new Set(likedSnap.docs.map(d => d.id));
    const localLikedIds = await localDb.getAllLocalLikedSongIds();
    for (const id of localLikedIds) {
      if (!cloudLikedIds.has(id)) await localDb.removeLocalLikedSong(id);
    }
    for (const d of likedSnap.docs) {
      await localDb.addLocalLikedSong({ ...(d.data() as Song), id: d.id });
    }

    // ── Followed Artists ─────────────────────────────────────────────────────
    const artistSnap = await getDocs(collection(userRef, 'followedArtists'));
    const cloudArtists = artistSnap.docs.map(
      d => ({ ...(d.data() as Omit<FollowedArtistRecord, 'id'>), id: d.id }) as FollowedArtistRecord & { addedAt?: number }
    );
    const cloudArtistIds = new Set(cloudArtists.map(a => a.id));
    const localArtists = await localDb.getLocalFollowedArtists();
    for (const localArtist of localArtists) {
      if (localArtist.id && !cloudArtistIds.has(localArtist.id)) {
        await pushItemToFirebase('followedArtists', localArtist.id, localArtist);
      }
    }
    for (const cloudArtist of cloudArtists) {
      await localDb.addLocalFollowedArtist(cloudArtist);
    }

    // ── Saved Albums ─────────────────────────────────────────────────────────
    const albumSnap = await getDocs(collection(userRef, 'savedAlbums'));
    const cloudAlbums = albumSnap.docs.map(
      d => ({ ...(d.data() as Omit<SavedAlbumRecord, 'id'>), id: d.id }) as SavedAlbumRecord & { addedAt?: number }
    );
    const cloudAlbumIds = new Set(cloudAlbums.map(a => a.id));
    const localAlbums = await localDb.getLocalSavedAlbums();
    for (const localAlbum of localAlbums) {
      if (localAlbum.id && !cloudAlbumIds.has(localAlbum.id)) {
        await pushItemToFirebase('savedAlbums', localAlbum.id, localAlbum);
      }
    }
    for (const cloudAlbum of cloudAlbums) {
      await localDb.addLocalSavedAlbum(cloudAlbum);
    }

    // ── Playlists (metadata + songs subcollection) ───────────────────────────
    const playlistSnap = await getDocs(collection(userRef, 'playlists'));
    const cloudPlaylistIds = new Set(playlistSnap.docs.map(d => d.id));
    const localPlaylistIds = await localDb.getAllLocalPlaylistIds();
    for (const id of localPlaylistIds) {
      if (id === MASTER_PLAYLIST_ID) continue;
      if (!cloudPlaylistIds.has(id)) await localDb.deleteLocalPlaylist(id);
    }
    for (const d of playlistSnap.docs) {
      const pId = d.id;
      if (pId === MASTER_PLAYLIST_ID) continue;
      const playlistData = d.data() as Partial<LocalPlaylist>;
      const existingLocal = await localDb.getLocalPlaylistById(pId);

      await localDb.createLocalPlaylist({
        name: playlistData.name || 'Untitled Playlist',
        created_at: playlistData.created_at || Date.now(),
        updated_at: playlistData.updated_at || Date.now(),
        ...playlistData,
        id: pId,
      });

      const shouldSyncSongs =
        !existingLocal ||
        !existingLocal.updated_at ||
        (playlistData.updated_at ?? 0) > existingLocal.updated_at;
      if (shouldSyncSongs) {
        const songSnap = await getDocs(collection(d.ref, 'songs'));
        const cloudSongIds = new Set(songSnap.docs.map(s => s.id));
        const localSongIds = await localDb.getAllLocalPlaylistSongIds(pId);
        for (const songId of localSongIds) {
          if (!cloudSongIds.has(songId)) await localDb.removeSongFromLocalPlaylist(pId, songId);
        }
        for (const s of songSnap.docs) {
          const songData = s.data() as FirestorePlaylistSongDoc & Partial<Song>;
          const resolvedSong = songData.song ?? (songData.id ? (songData as Song) : null);
          if (resolvedSong) {
            await localDb.addSongToLocalPlaylist(pId, resolvedSong, {
              addedAt: songData.addedAt,
              order: songData.order,
            });
          }
        }
      }
    }

    // ── Recently Played (append-only) ────────────────────────────────────────
    const recentSnap = await getDocs(
      query(collection(userRef, 'recentlyPlayed'), orderBy('playedAt', 'desc'), limit(50))
    );
    for (const d of recentSnap.docs) {
      await localDb.addLocalRecentlyPlayed({ ...(d.data() as Song), id: d.id });
    }

    // ── Recently Played Albums (append-only) ─────────────────────────────────
    const recentAlbumsSnap = await getDocs(
      query(collection(userRef, 'recentlyPlayedAlbums'), orderBy('playedAt', 'desc'), limit(10))
    );
    for (const d of recentAlbumsSnap.docs) {
      const albumData = d.data() as FirestoreRecentAlbumDoc;
      await localDb.addLocalRecentlyPlayedAlbum({
        id: d.id,
        name: albumData.name || '',
        artist: albumData.artist || '',
        coverArt: albumData.coverArt || '',
        playedAt: albumData.playedAt,
      });
    }

    // ── Search History (append-only) ─────────────────────────────────────────
    const historySnap = await getDocs(collection(userRef, 'searchHistory'));
    for (const d of historySnap.docs) {
      const data = d.data() as { query?: string };
      if (data.query) await localDb.addLocalSearchHistory(data.query);
    }
  } catch (error) {
    console.error('Failed to reconcile library data from Firebase:', error);
  }
};

export const setupRealtimeSync = (onUpdate: () => void) => {
  const user = auth.currentUser;
  if (!user || !db) return;

  const userRef = doc(db, 'users', user.uid);

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const notifyStore = () => {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
    timeoutId = setTimeout(() => {
      onUpdate();
    }, 100);
  };

  // Liked Songs
  const unsubLiked = onSnapshot(collection(userRef, 'likedSongs'), async snap => {
    let changed = false;
    for (const change of snap.docChanges()) {
      if (change.type === 'added' || change.type === 'modified') {
        await localDb.addLocalLikedSong({ ...(change.doc.data() as Song), id: change.doc.id });
        changed = true;
      }
      if (change.type === 'removed') {
        await localDb.removeLocalLikedSong(change.doc.id);
        changed = true;
      }
    }
    if (changed) notifyStore();
  });
  unsubscribeListeners.push(unsubLiked);

  // Playlists
  const unsubPlaylists = onSnapshot(collection(userRef, 'playlists'), async snap => {
    let changed = false;
    for (const change of snap.docChanges()) {
      const pId = change.doc.id;
      if (pId === MASTER_PLAYLIST_ID) continue;
      if (change.type === 'added' || change.type === 'modified') {
        const playlistData = change.doc.data() as Partial<LocalPlaylist>;
        const playlist: LocalPlaylist = {
          name: playlistData.name || 'Untitled Playlist',
          created_at: playlistData.created_at || Date.now(),
          updated_at: playlistData.updated_at || Date.now(),
          ...playlistData,
          id: pId,
        };
        await localDb.createLocalPlaylist(playlist);
        changed = true;

        if (!playlistSongsUnsubscribers[pId]) {
          const unsubSongs = onSnapshot(collection(change.doc.ref, 'songs'), async songSnap => {
            let songsChanged = false;
            for (const sChange of songSnap.docChanges()) {
              if (sChange.type === 'added' || sChange.type === 'modified') {
                const songData = sChange.doc.data() as FirestorePlaylistSongDoc & Partial<Song>;
                const resolvedSong = songData.song ?? (songData.id ? (songData as Song) : null);
                if (resolvedSong) {
                  await localDb.addSongToLocalPlaylist(pId, resolvedSong, {
                    addedAt: songData.addedAt,
                    order: songData.order,
                  });
                  songsChanged = true;
                }
              }
              if (sChange.type === 'removed') {
                await localDb.removeSongFromLocalPlaylist(pId, sChange.doc.id);
                songsChanged = true;
              }
            }
            if (songsChanged) notifyStore();
          });
          playlistSongsUnsubscribers[pId] = unsubSongs;
        }
      }
      if (change.type === 'removed') {
        await localDb.deleteLocalPlaylist(pId);
        if (playlistSongsUnsubscribers[pId]) {
          playlistSongsUnsubscribers[pId]();
          delete playlistSongsUnsubscribers[pId];
        }
        changed = true;
      }
    }
    if (changed) notifyStore();
  });
  unsubscribeListeners.push(unsubPlaylists);

  // Followed Artists
  const unsubArtists = onSnapshot(collection(userRef, 'followedArtists'), async snap => {
    let changed = false;
    for (const change of snap.docChanges()) {
      if (change.type === 'added' || change.type === 'modified') {
        await localDb.addLocalFollowedArtist({
          ...(change.doc.data() as Omit<FollowedArtistRecord, 'id'>),
          id: change.doc.id,
        });
        changed = true;
      }
      if (change.type === 'removed') {
        await localDb.removeLocalFollowedArtist(change.doc.id);
        changed = true;
      }
    }
    if (changed) notifyStore();
  });
  unsubscribeListeners.push(unsubArtists);

  // Saved Albums
  const unsubAlbums = onSnapshot(collection(userRef, 'savedAlbums'), async snap => {
    let changed = false;
    for (const change of snap.docChanges()) {
      if (change.type === 'added' || change.type === 'modified') {
        await localDb.addLocalSavedAlbum({
          ...(change.doc.data() as Omit<SavedAlbumRecord, 'id'>),
          id: change.doc.id,
        });
        changed = true;
      }
      if (change.type === 'removed') {
        await localDb.removeLocalSavedAlbum(change.doc.id);
        changed = true;
      }
    }
    if (changed) notifyStore();
  });
  unsubscribeListeners.push(unsubAlbums);
};

export const cleanupRealtimeSync = () => {
  unsubscribeListeners.forEach(u => u());
  unsubscribeListeners = [];
  Object.values(playlistSongsUnsubscribers).forEach(u => u());
  playlistSongsUnsubscribers = {};
};

export const sanitizeForFirestore = (val: unknown): unknown => {
  if (val === undefined || val === null) return null;
  if (typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map(sanitizeForFirestore).filter(item => item !== undefined && item !== null);
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (v !== undefined) {
      const sanitized = sanitizeForFirestore(v);
      if (sanitized !== undefined) {
        clean[k] = sanitized;
      }
    }
  }
  return clean;
};

const stripDownloadInfo = (data: Record<string, unknown>): Record<string, unknown> => {
  const rest: Record<string, unknown> = { ...data };
  for (const key of DOWNLOAD_METADATA_KEYS) {
    delete rest[key];
  }

  if (rest.song && typeof rest.song === 'object' && !Array.isArray(rest.song)) {
    const cleanSong: Record<string, unknown> = { ...(rest.song as Record<string, unknown>) };
    for (const key of DOWNLOAD_METADATA_KEYS) {
      delete cleanSong[key];
    }
    rest.song = cleanSong;
  }

  return rest;
};

export const pushItemToFirebase = async (
  collectionName: string,
  id: string,
  data: object
) => {
  const user = auth.currentUser;
  if (!user || !db) return;
  try {
    const docRef = doc(db, `users/${user.uid}/${collectionName}`, id);
    const strippedData = stripDownloadInfo(data as Record<string, unknown>);
    const cleanData = sanitizeForFirestore(strippedData) as DocumentData;
    await setDoc(docRef, cleanData, { merge: true });
  } catch (e) {
    console.error(`Failed to push to ${collectionName}:`, e);
  }
};

export const removeItemFromFirebase = async (collectionName: string, id: string) => {
  const user = auth.currentUser;
  if (!user || !db) return;
  try {
    const docRef = doc(db, `users/${user.uid}/${collectionName}`, id);
    await deleteDoc(docRef);
  } catch (e) {
    console.error(`Failed to remove from ${collectionName}:`, e);
  }
};

export const pushPlaylistSongToFirebase = async (
  playlistId: string,
  songId: string,
  data: object
) => {
  const user = auth.currentUser;
  if (!user || !db) return;
  try {
    const docRef = doc(db, `users/${user.uid}/playlists/${playlistId}/songs`, songId);
    const strippedData = stripDownloadInfo(data as Record<string, unknown>);
    const cleanData = sanitizeForFirestore(strippedData) as DocumentData;
    await setDoc(docRef, cleanData, { merge: true });
  } catch (e) {
    console.error('Failed to push playlist song:', e);
  }
};

export const removePlaylistSongFromFirebase = async (playlistId: string, songId: string) => {
  const user = auth.currentUser;
  if (!user || !db) return;
  try {
    const docRef = doc(db, `users/${user.uid}/playlists/${playlistId}/songs`, songId);
    await deleteDoc(docRef);
  } catch (e) {
    console.error('Failed to remove playlist song:', e);
  }
};

export const deletePlaylistFromFirebase = async (playlistId: string) => {
  const user = auth.currentUser;
  if (!user || !db) return;
  try {
    const songsSnap = await getDocs(collection(db, `users/${user.uid}/playlists/${playlistId}/songs`));
    const batch = writeBatch(db);
    for (const d of songsSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, `users/${user.uid}/playlists`, playlistId));
    await batch.commit();
  } catch (e) {
    console.error('Failed to delete playlist from Firebase:', e);
  }
};

let lastPruneRecentTime = 0;
let lastPruneAlbumsTime = 0;
const PRUNE_COOLDOWN_MS = 10 * 60 * 1000;

export const pruneRecentlyPlayedFirebase = async () => {
  const user = auth.currentUser;
  if (!user || !db) return;
  const now = Date.now();
  if (now - lastPruneRecentTime < PRUNE_COOLDOWN_MS) return;
  lastPruneRecentTime = now;

  try {
    const q = query(collection(db, `users/${user.uid}/recentlyPlayed`), orderBy('playedAt', 'desc'));
    const snap = await getDocs(q);
    if (snap.docs.length > 15) {
      const toDelete = snap.docs.slice(15);
      const batch = writeBatch(db);
      for (const d of toDelete) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  } catch (e) {
    console.error('Failed to prune recently played from Firebase:', e);
  }
};

export const pruneRecentlyPlayedAlbumsFirebase = async () => {
  const user = auth.currentUser;
  if (!user || !db) return;
  const now = Date.now();
  if (now - lastPruneAlbumsTime < PRUNE_COOLDOWN_MS) return;
  lastPruneAlbumsTime = now;

  try {
    const q = query(collection(db, `users/${user.uid}/recentlyPlayedAlbums`), orderBy('playedAt', 'desc'));
    const snap = await getDocs(q);
    if (snap.docs.length > 10) {
      const toDelete = snap.docs.slice(10);
      const batch = writeBatch(db);
      for (const d of toDelete) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  } catch (e) {
    console.error('Failed to prune recently played albums from Firebase:', e);
  }
};
