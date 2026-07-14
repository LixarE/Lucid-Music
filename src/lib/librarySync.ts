import { collection, getDocs, setDoc, doc, deleteDoc, writeBatch, query, orderBy, limit } from 'firebase/firestore';
import { db, auth } from './firebase';
import * as localDb from './libraryDB';

// Sync from Firebase to Local (Cloud is source of truth)
export const syncLibraryFromFirebase = async () => {
  const user = auth.currentUser;
  if (!user || !db) return;

  try {
    const userRef = doc(db, 'users', user.uid);

    // Fetch and sync Liked Songs
    const likedSnap = await getDocs(collection(userRef, 'likedSongs'));
    for (const d of likedSnap.docs) {
      await localDb.addLocalLikedSong(d.data() as any);
    }

    // Fetch and sync Playlists
    const playlistSnap = await getDocs(collection(userRef, 'playlists'));
    console.log(`[SYNC] Found ${playlistSnap.docs.length} playlists in Firebase`);
    
    for (const d of playlistSnap.docs) {
      const playlistData = d.data();
      console.log(`[SYNC] Processing playlist:`, d.id, playlistData);
      
      const playlist = { 
        id: d.id, 
        created_at: Date.now(), 
        updated_at: Date.now(), 
        ...playlistData 
      } as any;
      
      await localDb.createLocalPlaylist(playlist);
      
      // Fetch songs for this playlist
      const songsSnap = await getDocs(collection(d.ref, 'songs'));
      console.log(`[SYNC] Found ${songsSnap.docs.length} songs for playlist ${d.id}`);
      
      for (const songDoc of songsSnap.docs) {
        const songData = songDoc.data();
        if (songData && (songData.song || songData.id)) {
           await localDb.addSongToLocalPlaylist(playlist.id, songData.song || songData, {
             addedAt: songData.addedAt,
             order: songData.order
           });
        }
      }
    }

    // Fetch and sync Followed Artists
    const artistSnap = await getDocs(collection(userRef, 'followedArtists'));
    for (const d of artistSnap.docs) {
      await localDb.addLocalFollowedArtist(d.data());
    }

    // Fetch and sync Saved Albums
    const albumSnap = await getDocs(collection(userRef, 'savedAlbums'));
    for (const d of albumSnap.docs) {
      await localDb.addLocalSavedAlbum(d.data());
    }

    // Fetch and sync Recently Played
    const recentSnap = await getDocs(query(collection(userRef, 'recentlyPlayed'), orderBy('playedAt', 'desc'), limit(50)));
    for (const d of recentSnap.docs) {
      const recentData = d.data();
      await localDb.addLocalRecentlyPlayed({ id: d.id, ...recentData });
    }

    // Fetch and sync Recently Played Albums
    const recentAlbumsSnap = await getDocs(query(collection(userRef, 'recentlyPlayedAlbums'), orderBy('playedAt', 'desc'), limit(10)));
    for (const d of recentAlbumsSnap.docs) {
      const recentAlbumData = d.data();
      await localDb.addLocalRecentlyPlayedAlbum({ id: d.id, ...recentAlbumData } as any);
    }

    // Fetch and sync Search History
    const historySnap = await getDocs(collection(userRef, 'searchHistory'));
    for (const d of historySnap.docs) {
      const data = d.data();
      // Only push query strings since that's what addLocalSearchHistory expects
      if (data.query) {
        await localDb.addLocalSearchHistory(data.query);
      }
    }

  } catch (error) {
    console.error('Failed to sync library from Firebase:', error);
  }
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
