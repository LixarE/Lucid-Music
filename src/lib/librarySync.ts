import { collection, getDocs, setDoc, doc, deleteDoc, writeBatch, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import type { Unsubscribe } from 'firebase/firestore';
import { db, auth } from './firebase';
import * as localDb from './libraryDB';

let unsubscribeListeners: Unsubscribe[] = [];
let playlistSongsUnsubscribers: Record<string, Unsubscribe> = {};

// Sync from Firebase to Local (Cloud is source of truth).
// This function performs a full reconciliation:
//   1. Fetches all IDs from each Firestore collection.
//   2. Compares against all local IDs.
//   3. Deletes local items that no longer exist in Firestore (deleted on another device).
//   4. Upserts all Firestore items into local storage.
export const syncNonRealtimeData = async () => {
  const user = auth.currentUser;
  if (!user || !db) return;

  try {
    const userRef = doc(db, 'users', user.uid);

    // ── Liked Songs ─────────────────────────────────────────────────
    const likedSnap = await getDocs(collection(userRef, 'likedSongs'));
    const cloudLikedIds = new Set(likedSnap.docs.map(d => d.id));
    const localLikedIds = await localDb.getAllLocalLikedSongIds();
    for (const id of localLikedIds) {
      if (!cloudLikedIds.has(id)) await localDb.removeLocalLikedSong(id);
    }
    for (const d of likedSnap.docs) {
      await localDb.addLocalLikedSong({ id: d.id, ...d.data() } as any);
    }

    // ── Followed Artists ─────────────────────────────────────────────
    const artistSnap = await getDocs(collection(userRef, 'followedArtists'));
    const cloudArtistIds = new Set(artistSnap.docs.map(d => d.id));
    const localArtistIds = await localDb.getAllLocalFollowedArtistIds();
    for (const id of localArtistIds) {
      if (!cloudArtistIds.has(id)) await localDb.removeLocalFollowedArtist(id);
    }
    for (const d of artistSnap.docs) {
      await localDb.addLocalFollowedArtist({ id: d.id, ...d.data() } as any);
    }

    // ── Saved Albums ─────────────────────────────────────────────────
    const albumSnap = await getDocs(collection(userRef, 'savedAlbums'));
    const cloudAlbumIds = new Set(albumSnap.docs.map(d => d.id));
    const localAlbumIds = await localDb.getAllLocalSavedAlbumIds();
    for (const id of localAlbumIds) {
      if (!cloudAlbumIds.has(id)) await localDb.removeLocalSavedAlbum(id);
    }
    for (const d of albumSnap.docs) {
      await localDb.addLocalSavedAlbum({ id: d.id, ...d.data() } as any);
    }

    // ── Playlists (metadata + songs subcollection) ───────────────────
    const playlistSnap = await getDocs(collection(userRef, 'playlists'));
    const cloudPlaylistIds = new Set(playlistSnap.docs.map(d => d.id));
    const localPlaylistIds = await localDb.getAllLocalPlaylistIds();
    // Delete playlists that were removed on another device
    for (const id of localPlaylistIds) {
      if (!cloudPlaylistIds.has(id)) await localDb.deleteLocalPlaylist(id);
    }
    // Upsert playlist metadata and reconcile each playlist's songs
    for (const d of playlistSnap.docs) {
      const pId = d.id;
      const playlistData = d.data();
      await localDb.createLocalPlaylist({
        id: pId,
        created_at: playlistData.created_at || Date.now(),
        updated_at: playlistData.updated_at || Date.now(),
        ...playlistData,
      } as any);

      // Reconcile songs inside this playlist
      const songSnap = await getDocs(collection(d.ref, 'songs'));
      const cloudSongIds = new Set(songSnap.docs.map(s => s.id));
      const localSongIds = await localDb.getAllLocalPlaylistSongIds(pId);
      for (const songId of localSongIds) {
        if (!cloudSongIds.has(songId)) await localDb.removeSongFromLocalPlaylist(pId, songId);
      }
      for (const s of songSnap.docs) {
        const songData = s.data();
        if (songData && (songData.song || songData.id)) {
          await localDb.addSongToLocalPlaylist(pId, songData.song || songData, {
            addedAt: songData.addedAt,
            order: songData.order,
          });
        }
      }
    }

    // ── Recently Played (append-only, no deletion needed) ────────────
    const recentSnap = await getDocs(query(collection(userRef, 'recentlyPlayed'), orderBy('playedAt', 'desc'), limit(50)));
    for (const d of recentSnap.docs) {
      await localDb.addLocalRecentlyPlayed({ id: d.id, ...d.data() });
    }

    // ── Recently Played Albums (append-only) ─────────────────────────
    const recentAlbumsSnap = await getDocs(query(collection(userRef, 'recentlyPlayedAlbums'), orderBy('playedAt', 'desc'), limit(10)));
    for (const d of recentAlbumsSnap.docs) {
      await localDb.addLocalRecentlyPlayedAlbum({ id: d.id, ...d.data() } as any);
    }

    // ── Search History (append-only) ─────────────────────────────────
    const historySnap = await getDocs(collection(userRef, 'searchHistory'));
    for (const d of historySnap.docs) {
      const data = d.data();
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

  // Helper to trigger update with a tiny debounce to prevent rapid re-renders
  let timeoutId: any;
  const notifyStore = () => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => {
      onUpdate();
    }, 100);
  };

  // Liked Songs
  const unsubLiked = onSnapshot(collection(userRef, 'likedSongs'), async (snap) => {
    let changed = false;
    for (const change of snap.docChanges()) {
      if (change.type === 'added' || change.type === 'modified') {
        await localDb.addLocalLikedSong(change.doc.data() as any);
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
  const unsubPlaylists = onSnapshot(collection(userRef, 'playlists'), async (snap) => {
    let changed = false;
    for (const change of snap.docChanges()) {
      const pId = change.doc.id;
      if (change.type === 'added' || change.type === 'modified') {
        const playlistData = change.doc.data();
        const playlist = { 
          id: pId, 
          created_at: playlistData.created_at || Date.now(), 
          updated_at: playlistData.updated_at || Date.now(), 
          ...playlistData 
        } as any;
        await localDb.createLocalPlaylist(playlist);
        changed = true;
        
        if (!playlistSongsUnsubscribers[pId]) {
           const unsubSongs = onSnapshot(collection(change.doc.ref, 'songs'), async (songSnap) => {
             let songsChanged = false;
             for (const sChange of songSnap.docChanges()) {
               if (sChange.type === 'added' || sChange.type === 'modified') {
                 const songData = sChange.doc.data();
                 if (songData && (songData.song || songData.id)) {
                   await localDb.addSongToLocalPlaylist(pId, songData.song || songData, {
                     addedAt: songData.addedAt,
                     order: songData.order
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
  const unsubArtists = onSnapshot(collection(userRef, 'followedArtists'), async (snap) => {
    let changed = false;
    for (const change of snap.docChanges()) {
      if (change.type === 'added' || change.type === 'modified') {
        await localDb.addLocalFollowedArtist(change.doc.data() as any);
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
  const unsubAlbums = onSnapshot(collection(userRef, 'savedAlbums'), async (snap) => {
    let changed = false;
    for (const change of snap.docChanges()) {
      if (change.type === 'added' || change.type === 'modified') {
        await localDb.addLocalSavedAlbum(change.doc.data() as any);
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

// Helper to ensure we don't save local download metadata to Firestore
const stripDownloadInfo = (data: any) => {
  if (!data) return data;
  const { file_path, file_size, quality, format, downloaded_at, play_count, last_played, streamLocalUrl, ...rest } = data;
  
  // If there's a nested song object (like in playlist songs), strip it too
  if (rest.song) {
    const { file_path: _fp, file_size: _fs, quality: _q, format: _f, downloaded_at: _da, play_count: _pc, last_played: _lp, streamLocalUrl: _slu, ...cleanSong } = rest.song;
    rest.song = cleanSong;
  }
  
  return rest;
};

export const pushItemToFirebase = async (collectionName: string, id: string, data: any) => {
  const user = auth.currentUser;
  if (!user || !db) return;
  try {
    const docRef = doc(db, `users/${user.uid}/${collectionName}`, id);
    
    // Remove undefined values and strip download info
    const strippedData = stripDownloadInfo(data);
    const cleanData = Object.fromEntries(
      Object.entries(strippedData).filter(([_, v]) => v !== undefined)
    );
    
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

export const pushPlaylistSongToFirebase = async (playlistId: string, songId: string, data: any) => {
  const user = auth.currentUser;
  if (!user || !db) return;
  try {
    const docRef = doc(db, `users/${user.uid}/playlists/${playlistId}/songs`, songId);
    
    const strippedData = stripDownloadInfo(data);
    const cleanData = Object.fromEntries(
      Object.entries(strippedData).filter(([_, v]) => v !== undefined)
    );
    
    await setDoc(docRef, cleanData, { merge: true });
  } catch (e) {
    console.error(`Failed to push playlist song:`, e);
  }
};

export const removePlaylistSongFromFirebase = async (playlistId: string, songId: string) => {
  const user = auth.currentUser;
  if (!user || !db) return;
  try {
    const docRef = doc(db, `users/${user.uid}/playlists/${playlistId}/songs`, songId);
    await deleteDoc(docRef);
  } catch (e) {
    console.error(`Failed to remove playlist song:`, e);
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
    console.error(`Failed to delete playlist from Firebase:`, e);
  }
};

export const pruneRecentlyPlayedFirebase = async () => {
  const user = auth.currentUser;
  if (!user || !db) return;
  try {
    const q = query(
      collection(db, `users/${user.uid}/recentlyPlayed`),
      orderBy('playedAt', 'desc')
    );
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
  try {
    const q = query(
      collection(db, `users/${user.uid}/recentlyPlayedAlbums`),
      orderBy('playedAt', 'desc')
    );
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
