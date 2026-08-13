import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { Song } from '@/api/jiosaavn';
import type { LocalPlaylist } from '@/api/library';

interface LibraryDB extends DBSchema {
  likedSongs: {
    key: string;
    value: Song & { addedAt: number };
  };
  playlists: {
    key: string;
    value: LocalPlaylist;
  };
  playlistSongs: {
    key: string;
    value: { id: string; playlistId: string; song: Song; addedAt: number; order?: number };
    indexes: { 'by-playlist': string };
  };
  followedArtists: {
    key: string;
    value: any & { addedAt: number };
  };
  savedAlbums: {
    key: string;
    value: any & { addedAt: number };
  };
  recentlyPlayed: {
    key: string;
    value: Song & { playedAt: number };
    indexes: { 'by-playedAt': number };
  };
  recentlyPlayedAlbums: {
    key: string;
    value: { id: string; name: string; artist: string; coverArt: string; playedAt: number };
    indexes: { 'by-playedAt': number };
  };
  searchHistory: {
    key: string;
    value: { query: string; searchedAt: number };
    indexes: { 'by-searchedAt': number };
  };
}

let dbPromise: Promise<IDBPDatabase<LibraryDB>> | null = null;

export const initLibraryDB = () => {
  if (!dbPromise) {
    dbPromise = openDB<LibraryDB>('luids-library', 2, {
      upgrade(db, oldVersion, newVersion, transaction) {
        if (oldVersion < 1) {
          db.createObjectStore('likedSongs', { keyPath: 'id' });
          db.createObjectStore('playlists', { keyPath: 'id' });
          
          const playlistSongsStore = db.createObjectStore('playlistSongs', { keyPath: 'id' });
          playlistSongsStore.createIndex('by-playlist', 'playlistId');
          
          db.createObjectStore('followedArtists', { keyPath: 'id' });
          db.createObjectStore('savedAlbums', { keyPath: 'id' });
          
          const recentStore = db.createObjectStore('recentlyPlayed', { keyPath: 'id' });
          recentStore.createIndex('by-playedAt', 'playedAt');
          
          const historyStore = db.createObjectStore('searchHistory', { keyPath: 'query' });
          historyStore.createIndex('by-searchedAt', 'searchedAt');
        }
        if (oldVersion < 2) {
          const recentAlbumsStore = db.createObjectStore('recentlyPlayedAlbums', { keyPath: 'id' });
          recentAlbumsStore.createIndex('by-playedAt', 'playedAt');
        }
      },
    });
  }
  return dbPromise;
};

// --- Liked Songs ---
export const getLocalLikedSongs = async () => {
  const db = await initLibraryDB();
  const songs = await db.getAll('likedSongs');
  return songs.sort((a, b) => b.addedAt - a.addedAt);
};
export const addLocalLikedSong = async (song: Song & { addedAt?: number }) => {
  const db = await initLibraryDB();
  await db.put('likedSongs', { ...song, addedAt: song.addedAt || Date.now() });
};
export const removeLocalLikedSong = async (id: string) => {
  const db = await initLibraryDB();
  await db.delete('likedSongs', id);
};
export const getAllLocalLikedSongIds = async (): Promise<string[]> => {
  const db = await initLibraryDB();
  return db.getAllKeys('likedSongs');
};

// --- Playlists ---
export const getLocalPlaylists = async () => {
  const db = await initLibraryDB();
  const playlists = await db.getAll('playlists');
  
  const enrichedPlaylists = await Promise.all(playlists.map(async (p) => {
    const songs = await db.transaction('playlistSongs').store.index('by-playlist').getAll(p.id);
    const images = [...new Set(songs.map(s => s.song.albumArt || (s.song as any).image_url))].filter(Boolean);
    
    return {
      ...p,
      songCount: songs.length,
      images: images.slice(0, 4)
    };
  }));

  return enrichedPlaylists.sort((a, b) => b.updated_at - a.updated_at);
};
export const createLocalPlaylist = async (playlist: LocalPlaylist) => {
  const db = await initLibraryDB();
  await db.put('playlists', playlist);
};
export const updateLocalPlaylist = async (id: string, updates: Partial<LocalPlaylist>) => {
  const db = await initLibraryDB();
  const existing = await db.get('playlists', id);
  if (existing) {
    await db.put('playlists', { ...existing, ...updates });
  }
};
export const getAllLocalPlaylistIds = async (): Promise<string[]> => {
  const db = await initLibraryDB();
  return db.getAllKeys('playlists');
};
export const getAllLocalPlaylistSongIds = async (playlistId: string): Promise<string[]> => {
  const db = await initLibraryDB();
  const index = db.transaction('playlistSongs').store.index('by-playlist');
  const songs = await index.getAll(playlistId);
  // The key stored in playlistSongs is `${playlistId}_${songId}`, extract songId
  return songs.map(s => s.song.id);
};
export const deleteLocalPlaylist = async (id: string) => {
  const db = await initLibraryDB();
  await db.delete('playlists', id);
  // Also delete songs
  const tx = db.transaction('playlistSongs', 'readwrite');
  const index = tx.store.index('by-playlist');
  let cursor = await index.openCursor(id);
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
};
export const addSongToLocalPlaylist = async (playlistId: string, song: Song, overrides?: { addedAt?: number; order?: number }) => {
  const db = await initLibraryDB();
  const tx = db.transaction('playlistSongs', 'readwrite');
  const index = tx.store.index('by-playlist');
  const existing = await index.getAll(playlistId);
  const maxOrder = existing.reduce((max, s) => Math.max(max, s.order || 0), 0);
  const newOrder = overrides?.order ?? (maxOrder + 1);

  await tx.store.put({ 
    id: `${playlistId}_${song.id}`, 
    playlistId, 
    song, 
    addedAt: overrides?.addedAt ?? Date.now(),
    order: newOrder
  });
  
  await tx.done;
  return newOrder;
};
export const removeSongFromLocalPlaylist = async (playlistId: string, songId: string) => {
  const db = await initLibraryDB();
  const tx = db.transaction('playlistSongs', 'readwrite');
  const index = tx.store.index('by-playlist');
  
  const idToDelete = `${playlistId}_${songId}`;
  const songToDelete = await tx.store.get(idToDelete);
  
  if (!songToDelete) {
    await tx.done;
    return [];
  }

  const deletedOrder = songToDelete.order || 0;
  await tx.store.delete(idToDelete);

  const updatedSongs = [];

  if (deletedOrder > 0) {
    let cursor = await index.openCursor(playlistId);
    while (cursor) {
      const record = cursor.value;
      if (record.order && record.order > deletedOrder) {
        record.order -= 1;
        await cursor.update(record);
        updatedSongs.push(record);
      }
      cursor = await cursor.continue();
    }
  }

  await tx.done;
  return updatedSongs;
};
export const getLocalPlaylistSongs = async (playlistId: string) => {
  const db = await initLibraryDB();
  const index = db.transaction('playlistSongs').store.index('by-playlist');
  const songs = await index.getAll(playlistId);
  
  // Sort by assigned order first, fallback to addedAt for legacy songs
  songs.sort((a, b) => {
    const orderA = a.order ?? 0;
    const orderB = b.order ?? 0;
    
    if (orderA !== 0 && orderB !== 0) {
      return orderA - orderB;
    }
    
    if (orderA !== 0) return -1;
    if (orderB !== 0) return 1;
    
    return a.addedAt - b.addedAt;
  });

  return songs.map(s => {
    // Inject the permanent order into the song object so the UI can use it
    return { ...s.song, playlistOrder: s.order || 0 };
  });
};

// --- Artists & Albums ---
export const getLocalFollowedArtists = async () => {
  const db = await initLibraryDB();
  const items = await db.getAll('followedArtists');
  return items.sort((a, b) => b.addedAt - a.addedAt);
};
export const addLocalFollowedArtist = async (artist: any & { addedAt?: number }) => {
  const db = await initLibraryDB();
  await db.put('followedArtists', { ...artist, addedAt: artist.addedAt || Date.now() });
};
export const removeLocalFollowedArtist = async (id: string) => {
  const db = await initLibraryDB();
  await db.delete('followedArtists', id);
};
export const getAllLocalFollowedArtistIds = async (): Promise<string[]> => {
  const db = await initLibraryDB();
  return db.getAllKeys('followedArtists');
};

export const getLocalSavedAlbums = async () => {
  const db = await initLibraryDB();
  const items = await db.getAll('savedAlbums');
  return items.sort((a, b) => b.addedAt - a.addedAt);
};
export const addLocalSavedAlbum = async (album: any & { addedAt?: number }) => {
  const db = await initLibraryDB();
  await db.put('savedAlbums', { ...album, addedAt: album.addedAt || Date.now() });
};
export const removeLocalSavedAlbum = async (id: string) => {
  const db = await initLibraryDB();
  await db.delete('savedAlbums', id);
};
export const getAllLocalSavedAlbumIds = async (): Promise<string[]> => {
  const db = await initLibraryDB();
  return db.getAllKeys('savedAlbums');
};

// --- Recently Played & Search History ---
export const getLocalRecentlyPlayed = async (limit = 10) => {
  const db = await initLibraryDB();
  const index = db.transaction('recentlyPlayed').store.index('by-playedAt');
  let cursor = await index.openCursor(null, 'prev');
  const items = [];
  const seen = new Set();
  
  while (cursor && items.length < limit) {
    const song = cursor.value;
    // Fallback unique key logic: handle old IDs with timestamps
    const baseId = song.id.includes('_') ? song.id.substring(0, song.id.lastIndexOf('_')) : song.id;
    const uniqueKey = `${baseId}-${song.title}`; // extra safe deduplication
    
    if (!seen.has(uniqueKey)) {
      seen.add(uniqueKey);
      items.push(song);
    }
    cursor = await cursor.continue();
  }
  return items;
};
export const addLocalRecentlyPlayed = async (song: Song | any) => {
  const db = await initLibraryDB();
  const playedAt = song.playedAt || Date.now();
  await db.put('recentlyPlayed', { ...song, playedAt });

  const keys = await db.getAllKeysFromIndex('recentlyPlayed', 'by-playedAt');
  if (keys.length > 15) {
    const toDelete = keys.length - 15;
    for (let i = 0; i < toDelete; i++) {
      await db.delete('recentlyPlayed', keys[i]);
    }
  }
};

export const getLocalRecentlyPlayedAlbums = async (limit = 5) => {
  const db = await initLibraryDB();
  const index = db.transaction('recentlyPlayedAlbums').store.index('by-playedAt');
  let cursor = await index.openCursor(null, 'prev');
  const items = [];
  while (cursor && items.length < limit) {
    items.push(cursor.value);
    cursor = await cursor.continue();
  }
  return items;
};

export const addLocalRecentlyPlayedAlbum = async (album: { id: string; name: string; artist: string; coverArt: string; playedAt?: number }) => {
  const db = await initLibraryDB();
  const playedAt = album.playedAt || Date.now();
  await db.put('recentlyPlayedAlbums', { ...album, playedAt });

  const keys = await db.getAllKeysFromIndex('recentlyPlayedAlbums', 'by-playedAt');
  if (keys.length > 10) {
    const toDelete = keys.length - 10;
    for (let i = 0; i < toDelete; i++) {
      await db.delete('recentlyPlayedAlbums', keys[i]);
    }
  }
};
export const addLocalSearchHistory = async (query: string) => {
  const db = await initLibraryDB();
  await db.put('searchHistory', { query, searchedAt: Date.now() });
};
export const getLocalSearchHistory = async () => {
  const db = await initLibraryDB();
  const index = db.transaction('searchHistory').store.index('by-searchedAt');
  let cursor = await index.openCursor(null, 'prev');
  const items = [];
  while (cursor && items.length < 10) {
    items.push(cursor.value.query);
    cursor = await cursor.continue();
  }
  return items;
};
export const clearLocalSearchHistory = async () => {
  const db = await initLibraryDB();
  await db.clear('searchHistory');
};
