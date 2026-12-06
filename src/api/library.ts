import type { Song } from './jiosaavn';
import axios from 'axios';
import * as localDb from '../lib/libraryDB';
import { MASTER_PLAYLIST_ID } from '../lib/libraryDB';
import * as sync from '../lib/librarySync';
import { auth } from '../lib/firebase';

const api = axios.create({ baseURL: 'http://localhost:3001/api' });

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
  // Auto-add to Master Playlist
  await addToMasterPlaylist(song);
};

export const unlikeSong = async (id: string) => {
  await localDb.removeLocalLikedSong(id);
  if (auth.currentUser) {
    await sync.removeItemFromFirebase('likedSongs', id);
  }
  // Remove from Master Playlist only if the song is not in any other source
  if (!(await isSongInOtherSources(id, ''))) {
    await localDb.removeSongFromLocalPlaylist(MASTER_PLAYLIST_ID, id);
  }
};

export const checkLiked = async (id: string): Promise<boolean> => {
  return localDb.isLocalLikedSong(id);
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
  // The Master Playlist cannot be deleted
  if (id === MASTER_PLAYLIST_ID) return;

  // Fetch songs from this playlist before deleting so we can clean up the Master Playlist
  let songIds: string[] = [];
  try {
    songIds = await localDb.getAllLocalPlaylistSongIds(id);
  } catch (e) {
    console.warn('Failed to fetch songs for deleted playlist:', e);
  }

  await localDb.deleteLocalPlaylist(id);
  if (auth.currentUser) {
    await sync.deletePlaylistFromFirebase(id);
  }

  // Clean up any songs in Master Playlist that are no longer in any remaining source
  let masterModified = false;
  for (const songId of songIds) {
    try {
      if (!(await isSongInOtherSources(songId, id))) {
        await localDb.removeSongFromLocalPlaylist(MASTER_PLAYLIST_ID, songId);
        masterModified = true;
      }
    } catch {}
  }
  if (masterModified) {
    await localDb.updateLocalPlaylist(MASTER_PLAYLIST_ID, { updated_at: Date.now() });
  }
};

export const getPlaylistSongs = async (id: string) => {
  const playlist = await localDb.getLocalPlaylistById(id);
  const songs = await localDb.getLocalPlaylistSongs(id);
  return { playlist, songs };
};


// --- Master Playlist Helpers ------------------------------------

/**
 * Ensures the Master Playlist record exists in the local DB.
 * Creates it if it's missing. Safe to call multiple times (idempotent).
 */
export const ensureMasterPlaylistExists = async () => {
  const db = await localDb.initLibraryDB();
  const existing = await db.get('playlists', MASTER_PLAYLIST_ID);
  if (!existing) {
    await localDb.createLocalPlaylist({
      id: MASTER_PLAYLIST_ID,
      name: 'Master Playlist',
      description: 'All your music in one place',
      created_at: Date.now(),
      updated_at: Date.now(),
      songCount: 0,
    });
  }
};

/**
 * Checks whether a song is present in any source EXCEPT the Master Playlist
 * and optionally except one specified playlist (used when removing from that playlist).
 * Uses O(1) point lookups in IndexedDB.
 */
const isSongInOtherSources = async (songId: string, excludePlaylistId: string): Promise<boolean> => {
  // Check liked songs in O(1)
  if (await localDb.isLocalLikedSong(songId)) return true;

  // Check all regular playlists via O(1) point lookups
  const allPlaylistIds = await localDb.getAllLocalPlaylistIds();
  for (const pid of allPlaylistIds) {
    if (pid === excludePlaylistId || pid === MASTER_PLAYLIST_ID) continue;
    if (await localDb.isSongInLocalPlaylist(pid, songId)) return true;
  }
  return false;
};

/**
 * Adds a song to the Master Playlist if it's not already there.
 * Uses an O(1) point lookup before inserting.
 */
const addToMasterPlaylist = async (song: Song) => {
  await ensureMasterPlaylistExists();
  const exists = await localDb.isSongInLocalPlaylist(MASTER_PLAYLIST_ID, song.id);
  if (!exists) {
    await localDb.addSongToLocalPlaylist(MASTER_PLAYLIST_ID, song);
    await localDb.updateLocalPlaylist(MASTER_PLAYLIST_ID, { updated_at: Date.now() });
  }
};

/**
 * Smartly reconciles the Master Playlist using all liked songs + all regular playlist songs.
 * Only deletes removed songs and only inserts new songs in a single atomic transaction.
 * Returns true if changes occurred, false if already in sync.
 */
export const rebuildMasterPlaylist = async (): Promise<boolean> => {
  await ensureMasterPlaylistExists();

  // Collect all unique songs from liked + all regular playlists
  const seen = new Set<string>();
  const desiredSongs: Song[] = [];

  const likedSongs = await localDb.getLocalLikedSongs();
  for (const song of likedSongs) {
    if (!seen.has(song.id)) {
      seen.add(song.id);
      desiredSongs.push(song);
    }
  }

  const allPlaylistIds = await localDb.getAllLocalPlaylistIds();
  for (const pid of allPlaylistIds) {
    if (pid === MASTER_PLAYLIST_ID) continue;
    const songs = await localDb.getLocalPlaylistSongs(pid);
    for (const song of songs) {
      if (!seen.has(song.id)) {
        seen.add(song.id);
        desiredSongs.push(song as unknown as Song);
      }
    }
  }

  const hasChanges = await localDb.reconcileMasterPlaylistInDb(desiredSongs);
  if (hasChanges) {
    await localDb.updateLocalPlaylist(MASTER_PLAYLIST_ID, { updated_at: Date.now() });
  }
  return hasChanges;
};
import { generatePlaylistCover } from '@/lib/imageUtils';

export const addToPlaylist = async (playlistId: string, song: Song, skipCoverRegen = false) => {
  const newOrder = await localDb.addSongToLocalPlaylist(playlistId, song);
  if (auth.currentUser && playlistId !== MASTER_PLAYLIST_ID) {
    await sync.pushPlaylistSongToFirebase(playlistId, song.id, { id: song.id, song, addedAt: Date.now(), order: newOrder });
  }
  // Auto-add to Master Playlist when adding to any regular playlist
  if (playlistId !== MASTER_PLAYLIST_ID) {
    await addToMasterPlaylist(song);
  }

  if (skipCoverRegen) return;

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

export const refreshPlaylistCover = async (playlistId: string) => {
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
    console.error('Failed to refresh playlist cover:', err);
  }
};

export const removeFromPlaylist = async (playlistId: string, songId: string) => {
  const updatedSongs = await localDb.removeSongFromLocalPlaylist(playlistId, songId);
  if (auth.currentUser && playlistId !== MASTER_PLAYLIST_ID) {
    await sync.removePlaylistSongFromFirebase(playlistId, songId);
    for (const record of updatedSongs) {
      await sync.pushPlaylistSongToFirebase(playlistId, record.song.id, record);
    }
  }
  // Remove from Master Playlist only if the song is no longer in any other source
  if (playlistId !== MASTER_PLAYLIST_ID) {
    if (!(await isSongInOtherSources(songId, playlistId))) {
      await localDb.removeSongFromLocalPlaylist(MASTER_PLAYLIST_ID, songId);
    }
  }
};

// ─── Artists ───────────────────────────────────────────────────
export function cleanArtist(artist: any) {
  if (!artist) return artist;
  const id = String(artist.id || '');
  const name = artist.name || artist.title || '';
  let rawImg = artist.image_url || (typeof artist.image === 'string' ? artist.image : (Array.isArray(artist.image) ? (artist.image[artist.image.length - 1]?.url || artist.image[0]?.url) : artist.image?.url)) || (typeof artist.thumbnail === 'string' ? artist.thumbnail : artist.thumbnail?.url) || '';
  if (typeof rawImg === 'string' && rawImg.startsWith('//')) rawImg = 'https:' + rawImg;
  const source = artist.source || (artist.type === 'channel' ? 'youtube' : id.startsWith('UC') ? 'ytmusic' : 'jiosaavn');
  const type = artist.type || (source === 'youtube' ? 'channel' : 'artist');
  return { id, name, image: rawImg, image_url: rawImg, source, type };
}

export function cleanAlbum(album: any) {
  if (!album) return album;
  const id = String(album.id || '');
  const name = album.name || album.title || '';
  const artist = album.artist || album.subtitle || (album.artists?.primary?.[0]?.name) || '';
  let rawImg = album.coverArt || album.cover_url || (typeof album.image === 'string' ? album.image : album.image?.[2]?.url || album.image?.[0]?.url) || (typeof album.thumbnail === 'string' ? album.thumbnail : album.thumbnail?.[0]?.url) || '';
  if (typeof rawImg === 'string' && rawImg.startsWith('//')) rawImg = 'https:' + rawImg;
  const year = album.year ? String(album.year) : '';
  const songCount = album.songCount || album.songs?.length || album.tracks?.length || 0;
  const source = album.source || (id.startsWith('MPREb_') || id.startsWith('OLAK5uy_') ? 'ytmusic' : 'jiosaavn');
  return { id, name, title: name, artist, coverArt: rawImg, image: rawImg, year, songCount, source, type: 'album' };
}

export const getFollowedArtists = async () => {
  const local = await localDb.getLocalFollowedArtists();
  if (local && local.length > 0) return local;
  try {
    const { data } = await api.get('/library/artists');
    if (Array.isArray(data) && data.length > 0) {
      for (const a of data) {
        await localDb.addLocalFollowedArtist(cleanArtist(a));
      }
      return await localDb.getLocalFollowedArtists();
    }
  } catch (e) {}
  return local;
};

export const followArtist = async (rawArtist: any) => {
  const artist = cleanArtist(rawArtist);
  await localDb.addLocalFollowedArtist(artist);
  // Persist to backend database
  api.post('/library/artists', artist).catch(err => {
    console.warn('Failed to save followed artist to backend database:', err?.message);
  });
  // Sync to Firebase Firestore
  if (auth.currentUser) {
    await sync.pushItemToFirebase('followedArtists', artist.id, { ...artist, addedAt: Date.now() });
  }
};

export const unfollowArtist = async (id: string) => {
  await localDb.removeLocalFollowedArtist(id);
  // Delete from backend database
  api.delete(`/library/artists/${encodeURIComponent(id)}`).catch(err => {
    console.warn('Failed to delete followed artist from backend database:', err?.message);
  });
  // Remove from Firebase Firestore
  if (auth.currentUser) {
    await sync.removeItemFromFirebase('followedArtists', id);
  }
};

// ─── Albums ────────────────────────────────────────────────────
export const getSavedAlbums = async () => {
  const local = await localDb.getLocalSavedAlbums();
  if (local && local.length > 0) return local;
  try {
    const { data } = await api.get('/library/albums');
    if (Array.isArray(data) && data.length > 0) {
      for (const a of data) {
        await localDb.addLocalSavedAlbum(cleanAlbum(a));
      }
      return await localDb.getLocalSavedAlbums();
    }
  } catch (e) {}
  return local;
};

export const saveAlbum = async (rawAlbum: any) => {
  const album = cleanAlbum(rawAlbum);
  await localDb.addLocalSavedAlbum(album);
  // Persist to backend database
  api.post('/library/albums', album).catch(err => {
    console.warn('Failed to save album to backend database:', err?.message);
  });
  // Sync to Firebase Firestore
  if (auth.currentUser) {
    await sync.pushItemToFirebase('savedAlbums', album.id, { ...album, addedAt: Date.now() });
  }
};

export const unsaveAlbum = async (id: string) => {
  await localDb.removeLocalSavedAlbum(id);
  // Delete from backend database
  api.delete(`/library/albums/${encodeURIComponent(id)}`).catch(err => {
    console.warn('Failed to delete album from backend database:', err?.message);
  });
  // Remove from Firebase Firestore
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

  // If the song is from YouTube, add it to Recently Played Channels
  if (song.source === 'youtube' || song.type === 'video' || (song.id && song.id.length === 11)) {
    const channelName = ((song as any).channelTitle || song.artist || '').trim();
    const channelId = (song as any).channelId || channelName;
    const channelAvatar = (song as any).channelAvatar || '';
    if (channelName && channelName.toLowerCase() !== 'unknown' && channelName.toLowerCase() !== 'youtube') {
      await addChannelToRecent({
        id: channelId,
        name: channelName,
        image: channelAvatar,
      });
    }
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

// ─── Recently Played YouTube Channels ──────────────────────────
export interface RecentChannel {
  id: string;
  name: string;
  image?: string;
  playedAt?: number;
  type?: 'channel';
  source?: 'youtube';
}

export const getRecentlyPlayedChannels = async (limit = 10): Promise<RecentChannel[]> => {
  let saved: RecentChannel[] = [];
  try {
    const raw = localStorage.getItem('lucid_recent_yt_channels');
    if (raw) saved = JSON.parse(raw);
  } catch {}

  const recentSongs = await getRecentlyPlayed(100);
  const map = new Map<string, RecentChannel>();

  for (const ch of saved) {
    if (ch.name) map.set(ch.name.toLowerCase().trim(), ch);
  }

  for (const song of recentSongs) {
    const isYt = song.source === 'youtube' || song.type === 'video' || (song.id && song.id.length === 11);
    if (!isYt) continue;
    const name = ((song as any).channelTitle || song.artist || '').trim();
    if (!name || name.toLowerCase() === 'unknown' || name.toLowerCase() === 'youtube') continue;

    const key = name.toLowerCase();
    const existing = map.get(key);
    const channelId = (song as any).channelId || existing?.id || name;
    const image = (song as any).channelAvatar || existing?.image || '';
    const playedAt = Math.max(existing?.playedAt || 0, (song as any).playedAt || 0);

    map.set(key, {
      id: channelId,
      name,
      image,
      playedAt,
      type: 'channel',
      source: 'youtube',
    });
  }

  return Array.from(map.values())
    .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
    .slice(0, limit);
};

export const addChannelToRecent = async (channel: { id?: string; name: string; image?: string }) => {
  if (!channel.name) return;
  try {
    const raw = localStorage.getItem('lucid_recent_yt_channels');
    let list: RecentChannel[] = raw ? JSON.parse(raw) : [];
    const key = channel.name.toLowerCase().trim();
    const existing = list.find(c => c.name.toLowerCase().trim() === key);
    list = list.filter(c => c.name.toLowerCase().trim() !== key);
    list.unshift({
      id: channel.id || existing?.id || channel.name,
      name: channel.name,
      image: channel.image || existing?.image || '',
      playedAt: Date.now(),
      type: 'channel',
      source: 'youtube',
    });
    if (list.length > 20) list = list.slice(0, 20);
    localStorage.setItem('lucid_recent_yt_channels', JSON.stringify(list));
    queryClient.invalidateQueries({ queryKey: ['recent-yt-channels'] });
  } catch {}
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
