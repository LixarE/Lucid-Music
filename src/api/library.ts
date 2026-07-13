import type { Song } from './jiosaavn';
import * as localDb from '../lib/libraryDB';
import * as sync from '../lib/librarySync';
import { auth } from '../lib/firebase';

export interface LocalPlaylist {
  id: string;
  name: string;
  description?: string;
  cover_url?: string;
  created_at: number;
  updated_at: number;
  songCount?: number;
  pinned?: boolean;
}

// ─── Liked Songs ───────────────────────────────────────────────
export const getLikedSongs = async (): Promise<Song[]> => {
  return localDb.getLocalLikedSongs();
};

export const likeSong = async (song: Song) => {
  await localDb.addLocalLikedSong(song);
  if (auth.currentUser) {
    await sync.pushItemToFirebase('likedSongs', song.id, { ...song, addedAt: Date.now() });
  }
};

export const unlikeSong = async (id: string) => {
  await localDb.removeLocalLikedSong(id);
  if (auth.currentUser) {
    await sync.removeItemFromFirebase('likedSongs', id);
  }
};

export const checkLiked = async (id: string): Promise<boolean> => {
  const songs = await localDb.getLocalLikedSongs();
  return songs.some(s => s.id === id);
};

// ─── Playlists ─────────────────────────────────────────────────
export const getPlaylists = async (): Promise<LocalPlaylist[]> => {
  return localDb.getLocalPlaylists();
};

export const createPlaylist = async (name: string, description?: string, cover_url?: string): Promise<LocalPlaylist> => {
  const playlist: LocalPlaylist = {
    id: crypto.randomUUID(),
    name,
    description: description || null,
    cover_url: cover_url || null,
    created_at: Date.now(),
    updated_at: Date.now(),
    songCount: 0
  };
  
  // Remove keys with undefined or null so Firestore doesn't complain about undefined
  const cleanPlaylist = Object.fromEntries(Object.entries(playlist).filter(([_, v]) => v !== undefined && v !== null)) as LocalPlaylist;
  
  await localDb.createLocalPlaylist(cleanPlaylist);
  if (auth.currentUser) {
    await sync.pushItemToFirebase('playlists', cleanPlaylist.id, cleanPlaylist);
  }
  return cleanPlaylist;
};

export const updatePlaylist = async (id: string, updates: Partial<LocalPlaylist>) => {
  await localDb.updateLocalPlaylist(id, updates);
  if (auth.currentUser) {
    await sync.pushItemToFirebase('playlists', id, updates);
  }
};

export const deletePlaylist = async (id: string) => {
  await localDb.deleteLocalPlaylist(id);
  if (auth.currentUser) {
    await sync.deletePlaylistFromFirebase(id);
  }
};

export const getPlaylistSongs = async (id: string) => {
  const playlists = await localDb.getLocalPlaylists();
  const playlist = playlists.find(p => p.id === id);
  const songs = await localDb.getLocalPlaylistSongs(id);
  return { playlist, songs };
};

import { generatePlaylistCover } from '@/lib/imageUtils';

export const addToPlaylist = async (playlistId: string, song: Song) => {
  const newOrder = await localDb.addSongToLocalPlaylist(playlistId, song);
  if (auth.currentUser) {
    await sync.pushPlaylistSongToFirebase(playlistId, song.id, { id: song.id, song, addedAt: Date.now(), order: newOrder });
  }

  // Update playlist cover
  try {
    const songs = await localDb.getLocalPlaylistSongs(playlistId);
    const images = [...new Set(songs.map(s => s.albumArt || (s as any).image_url))].filter(Boolean) as string[];
    const coverUrl = await generatePlaylistCover(images);
    
    if (coverUrl) {
      await localDb.updateLocalPlaylist(playlistId, { cover_url: coverUrl, updated_at: Date.now() });
      if (auth.currentUser) {
        const playlists = await localDb.getLocalPlaylists();
        const updatedPlaylist = playlists.find(p => p.id === playlistId);
        if (updatedPlaylist) {
          await sync.pushItemToFirebase('playlists', playlistId, updatedPlaylist);
        }
      }
    }
  } catch (err) {
    console.error('Failed to update playlist cover:', err);
  }
};

export const removeFromPlaylist = async (playlistId: string, songId: string) => {
  const updatedSongs = await localDb.removeSongFromLocalPlaylist(playlistId, songId);
  if (auth.currentUser) {
    await sync.removePlaylistSongFromFirebase(playlistId, songId);
    for (const record of updatedSongs) {
      await sync.pushPlaylistSongToFirebase(playlistId, record.song.id, record);
    }
  }
};

// ─── Artists ───────────────────────────────────────────────────
export const getFollowedArtists = async () => {
  return localDb.getLocalFollowedArtists();
};

export const followArtist = async (artist: { id: string; name: string; image_url?: string }) => {
  await localDb.addLocalFollowedArtist(artist);
  if (auth.currentUser) {
    await sync.pushItemToFirebase('followedArtists', artist.id, { ...artist, addedAt: Date.now() });
  }
};

export const unfollowArtist = async (id: string) => {
  await localDb.removeLocalFollowedArtist(id);
  if (auth.currentUser) {
    await sync.removeItemFromFirebase('followedArtists', id);
  }
};

// ─── Albums ────────────────────────────────────────────────────
export const getSavedAlbums = async () => {
  return localDb.getLocalSavedAlbums();
};

export const saveAlbum = async (album: any) => {
  await localDb.addLocalSavedAlbum(album);
  if (auth.currentUser) {
    await sync.pushItemToFirebase('savedAlbums', album.id, { ...album, addedAt: Date.now() });
  }
};

export const unsaveAlbum = async (id: string) => {
  await localDb.removeLocalSavedAlbum(id);
  if (auth.currentUser) {
    await sync.removeItemFromFirebase('savedAlbums', id);
  }
};

// ─── Recently Played ───────────────────────────────────────────
export const getRecentlyPlayed = async (limit = 10): Promise<Song[]> => {
  return localDb.getLocalRecentlyPlayed(limit);
};

import { queryClient } from '@/lib/queryClient';

export const addToRecent = async (song: Song) => {
  const playedAt = Date.now();
  const recentEntry = { ...song, playedAt };
  
  await localDb.addLocalRecentlyPlayed(recentEntry);
  if (auth.currentUser) {
    await sync.pushItemToFirebase('recentlyPlayed', song.id, recentEntry);
    await sync.pruneRecentlyPlayedFirebase();
  }
  
  // If the song has album details, add it to Recently Played Albums as well
  if (song.albumId && song.album) {
    await addAlbumToRecent({
      id: song.albumId,
      name: song.album,
      artist: song.artist,
      coverArt: song.albumArt
    });
  }

  // Invalidate react-query cache so the UI updates instantly
  queryClient.invalidateQueries({ queryKey: ['recent'] });
};

export const getRecentlyPlayedAlbums = async (limit = 5): Promise<any[]> => {
  return localDb.getLocalRecentlyPlayedAlbums(limit);
};

export const addAlbumToRecent = async (album: { id: string; name: string; artist: string; coverArt: string }) => {
  if (!album.id) return;
  const playedAt = Date.now();
  const recentAlbumEntry = { ...album, playedAt };

  await localDb.addLocalRecentlyPlayedAlbum(recentAlbumEntry);
  if (auth.currentUser) {
    await sync.pushItemToFirebase('recentlyPlayedAlbums', album.id, recentAlbumEntry);
    await sync.pruneRecentlyPlayedAlbumsFirebase();
  }

  queryClient.invalidateQueries({ queryKey: ['recent-albums'] });
};

// ─── Search History ────────────────────────────────────────────
export const getSearchHistory = async (): Promise<string[]> => {
  return localDb.getLocalSearchHistory();
};

export const addToHistory = async (query: string) => {
  await localDb.addLocalSearchHistory(query);
  if (auth.currentUser) {
    // encode query string to use as document id
    const encoded = encodeURIComponent(query).replace(/\./g, '%2E');
    await sync.pushItemToFirebase('searchHistory', encoded, { query, searchedAt: Date.now() });
  }
};

export const clearHistory = async () => {
  await localDb.clearLocalSearchHistory();
  // We won't wipe firebase history for now on clear to avoid complex batch deletes, or we can just ignore cloud delete
};
