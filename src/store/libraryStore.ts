import { create } from 'zustand';
import type { Song } from '@/api/jiosaavn';
import type { LocalPlaylist } from '@/api/library';
import {
  getLikedSongs, likeSong, unlikeSong,
  getPlaylists, createPlaylist, deletePlaylist, updatePlaylist, addToPlaylist, removeFromPlaylist,
  getFollowedArtists, followArtist, unfollowArtist,
  getSavedAlbums, saveAlbum, unsaveAlbum,
  rebuildMasterPlaylist,
  refreshPlaylistCover,
} from '@/api/library';
import { MASTER_PLAYLIST_ID } from '@/lib/libraryDB';
import { fetchSpotifyPlaylist } from '@/api/spotify';
import { searchSongs } from '@/api/jiosaavn';

interface LibraryState {
  likedSongs: Song[];
  likedIds: Set<string>;
  playlists: LocalPlaylist[];
  followedArtists: any[];
  followedArtistIds: Set<string>;  // O(1) lookup
  savedAlbums: any[];
  savedAlbumIds: Set<string>;      // O(1) lookup
  isLoaded: boolean;

  // Actions
  loadLibrary: () => Promise<void>;
  toggleLike: (song: Song) => Promise<void>;
  isLiked: (id: string) => boolean;
  createNewPlaylist: (name: string, description?: string) => Promise<LocalPlaylist>;
  removePlaylist: (id: string) => Promise<void>;
  togglePlaylistPin: (id: string) => Promise<void>;
  importSpotifyPlaylist: (url: string, onProgress?: (p: number, currentTrack?: string) => void) => Promise<string>;
  importTextPlaylist: (name: string, tracks: string[], onProgress?: (p: number, currentTrack?: string) => void) => Promise<string>;
  addSongToPlaylist: (playlistId: string, song: Song) => Promise<void>;
  removeSongFromPlaylist: (playlistId: string, songId: string) => Promise<void>;
  followArtistAction: (artist: any) => Promise<void>;
  unfollowArtistAction: (id: string) => Promise<void>;
  saveAlbumAction: (album: any) => Promise<void>;
  unsaveAlbumAction: (id: string) => Promise<void>;
  isArtistFollowed: (id: string) => boolean;
  isAlbumSaved: (id: string) => boolean;
  saveRemotePlaylistAction: (playlist: any, songs: Song[]) => Promise<void>;
}

function sortPlaylistsWithMaster(list: LocalPlaylist[]): LocalPlaylist[] {
  return [...list].sort((a, b) => {
    if (a.id === MASTER_PLAYLIST_ID) return -1;
    if (b.id === MASTER_PLAYLIST_ID) return 1;
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return b.created_at - a.created_at;
  });
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  likedSongs: [],
  likedIds: new Set(),
  playlists: [],
  followedArtists: [],
  followedArtistIds: new Set(),
  savedAlbums: [],
  savedAlbumIds: new Set(),
  isLoaded: false,

  loadLibrary: async () => {
    try {
      const [liked, playlists, artists, albums] = await Promise.allSettled([
        getLikedSongs(),
        getPlaylists(),
        getFollowedArtists(),
        getSavedAlbums(),
      ]);

      const likedSongs = liked.status === 'fulfilled' ? liked.value : [];
      let loadedPlaylists = playlists.status === 'fulfilled' ? playlists.value : [];
      // Reconcile master playlist from all sources (handles existing accounts + sync)
      let masterChanged = false;
      try {
        masterChanged = await rebuildMasterPlaylist();
      } catch (e) {
        console.error('Master playlist rebuild failed:', e);
      }

      // Only re-fetch playlists if master playlist actually changed
      if (masterChanged) {
        try {
          const refreshed = await getPlaylists();
          loadedPlaylists = refreshed;
        } catch {}
      }
      loadedPlaylists = sortPlaylistsWithMaster(loadedPlaylists);

      const followedArtists = artists.status === 'fulfilled' ? artists.value : [];
      const savedAlbums = albums.status === 'fulfilled' ? albums.value : [];

      set({
        likedSongs,
        likedIds: new Set(likedSongs.map(s => s.id)),
        playlists: loadedPlaylists,
        followedArtists,
        followedArtistIds: new Set(followedArtists.map((a: any) => a.id)),
        savedAlbums,
        savedAlbumIds: new Set(savedAlbums.map((a: any) => a.id)),
        isLoaded: true,
      });
    } catch (err) {
      console.error('Library load error:', err);
      set({ isLoaded: true });
    }
  },

  toggleLike: async (song) => {
    const { likedIds } = get();
    const isLiked = likedIds.has(song.id);

    if (isLiked) {
      set(s => {
        const ids = new Set(s.likedIds);
        ids.delete(song.id);
        return { likedSongs: s.likedSongs.filter(s => s.id !== song.id), likedIds: ids };
      });
      await unlikeSong(song.id);
    } else {
      set(s => {
        const ids = new Set(s.likedIds);
        ids.add(song.id);
        return { likedSongs: [song, ...s.likedSongs], likedIds: ids };
      });
      await likeSong(song);
    }

    // Notify hybrid search engine for Mini-BaRT liked status ranking
    fetch('http://localhost:3001/api/search/interaction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        songId: song.id,
        type: isLiked ? 'unlike' : 'like',
      }),
    }).catch(() => {});

    try {
      const refreshed = await getPlaylists();
      set({ playlists: sortPlaylistsWithMaster(refreshed) });
    } catch {}
  },

  isLiked: (id) => get().likedIds.has(id),

  createNewPlaylist: async (name, description) => {
    const playlist = await createPlaylist(name, description);
    set(s => ({ playlists: sortPlaylistsWithMaster([playlist, ...s.playlists]) }));
    return playlist;
  },

  removePlaylist: async (id) => {
    // The Master Playlist cannot be deleted
    if (id === MASTER_PLAYLIST_ID) return;
    set(s => ({ playlists: s.playlists.filter(p => p.id !== id) }));
    await deletePlaylist(id);
    try {
      const refreshed = await getPlaylists();
      set({ playlists: sortPlaylistsWithMaster(refreshed) });
    } catch {}
  },

  togglePlaylistPin: async (id) => {
    const playlist = get().playlists.find(p => p.id === id);
    if (!playlist || playlist.id === MASTER_PLAYLIST_ID) return;
    const newPinned = !playlist.pinned;
    await updatePlaylist(id, { pinned: newPinned });
    set(s => {
      const updatedPlaylists = s.playlists.map(p => p.id === id ? { ...p, pinned: newPinned } : p);
      return { playlists: sortPlaylistsWithMaster(updatedPlaylists) };
    });
  },

  importSpotifyPlaylist: async (url, onProgress) => {
    const data = await fetchSpotifyPlaylist(url);
    const playlist = await createPlaylist(data.title, 'Imported from Spotify', data.cover);
    
    // Add to state immediately so user sees it, songCount will update as we go
    set(s => ({ playlists: sortPlaylistsWithMaster([playlist, ...s.playlists]) }));

    let successCount = 0;
    
    // Process tracks serially to avoid rate limiting
    for (let i = 0; i < data.tracks.length; i++) {
      const track = data.tracks[i];
      if (onProgress) {
        onProgress(Math.round(((i) / data.tracks.length) * 100), `${track.title} - ${track.artist}`);
      }

      try {
        const query = `${track.title} ${track.artist}`.trim();
        const res = await searchSongs(query, 1);
        
        if (res.songs && res.songs.length > 0) {
          // Take the best match (first one)
          const song = res.songs[0];
          await addToPlaylist(playlist.id, song, true);
          successCount++;
        }
      } catch (err) {
        console.warn(`[Importer] Failed to find track: ${track.title} - ${track.artist}`, err);
      }
    }
    
    // Update final count in state
    set(s => ({
      playlists: s.playlists.map(p => 
        p.id === playlist.id ? { ...p, songCount: successCount } : p
      )
    }));

    await refreshPlaylistCover(playlist.id);
    if (onProgress) {
      onProgress(100, 'Import Complete');
    }

    return playlist.id;
  },

  importTextPlaylist: async (name, tracks, onProgress) => {
    const playlist = await createPlaylist(name, 'Imported from Text', undefined);
    
    // Add to state immediately
    set(s => ({ playlists: sortPlaylistsWithMaster([playlist, ...s.playlists]) }));

    let successCount = 0;
    
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i].trim();
      if (!track) continue;

      if (onProgress) {
        onProgress(Math.round(((i) / tracks.length) * 100), track);
      }

      try {
        const res = await searchSongs(track, 1);
        
        if (res.songs && res.songs.length > 0) {
          const song = res.songs[0];
          await addToPlaylist(playlist.id, song, true);
          successCount++;
        }
      } catch (err) {
        console.warn(`[Importer] Failed to find track: ${track}`, err);
      }
    }
    
    // Update final count
    set(s => ({
      playlists: s.playlists.map(p => 
        p.id === playlist.id ? { ...p, songCount: successCount } : p
      )
    }));

    await refreshPlaylistCover(playlist.id);
    if (onProgress) {
      onProgress(100, 'Import Complete');
    }

    return playlist.id;
  },

  addSongToPlaylist: async (playlistId, song) => {
    await addToPlaylist(playlistId, song);
    set(s => ({
      playlists: s.playlists.map(p => {
        if (p.id === playlistId) return { ...p, songCount: (p.songCount || 0) + 1 };
        // If song is new to master, bump its count too
        if (p.id === MASTER_PLAYLIST_ID && playlistId !== MASTER_PLAYLIST_ID) {
          const alreadyInMaster = s.playlists.find(x => x.id === MASTER_PLAYLIST_ID);
          // We'll re-sync count on next full load; just optimistically bump if song not already tracked
          return { ...p, songCount: (p.songCount || 0) + 1 };
        }
        return p;
      })
    }));
  },

  removeSongFromPlaylist: async (playlistId, songId) => {
    set(s => ({
      playlists: s.playlists.map(p => 
        p.id === playlistId ? { ...p, songCount: Math.max(0, (p.songCount || 0) - 1) } : p
      )
    }));
    await removeFromPlaylist(playlistId, songId);
    try {
      const refreshed = await getPlaylists();
      set({ playlists: sortPlaylistsWithMaster(refreshed) });
    } catch {}
  },

  followArtistAction: async (artist) => {
    await followArtist(artist);
    set(s => {
      const newList = [artist, ...s.followedArtists.filter(a => a.id !== artist.id)];
      return { followedArtists: newList, followedArtistIds: new Set(newList.map(a => a.id)) };
    });
  },

  unfollowArtistAction: async (id) => {
    set(s => {
      const newList = s.followedArtists.filter(a => a.id !== id);
      return { followedArtists: newList, followedArtistIds: new Set(newList.map(a => a.id)) };
    });
    await unfollowArtist(id);
  },

  saveAlbumAction: async (album) => {
    await saveAlbum(album);
    set(s => {
      const newList = [album, ...s.savedAlbums.filter(a => a.id !== album.id)];
      return { savedAlbums: newList, savedAlbumIds: new Set(newList.map(a => a.id)) };
    });
  },

  unsaveAlbumAction: async (id) => {
    set(s => {
      const newList = s.savedAlbums.filter(a => a.id !== id);
      return { savedAlbums: newList, savedAlbumIds: new Set(newList.map(a => a.id)) };
    });
    await unsaveAlbum(id);
  },

  isArtistFollowed: (id) => get().followedArtistIds.has(id),
  isAlbumSaved: (id) => get().savedAlbumIds.has(id),

  saveRemotePlaylistAction: async (playlist, songs) => {
    const p = await createPlaylist(playlist.title, playlist.subtitle, playlist.image_url);
    for (const song of songs) {
      await addToPlaylist(p.id, song);
    }
    const updatedPlaylists = await getPlaylists();
    set({ playlists: sortPlaylistsWithMaster(updatedPlaylists) });
  },
}));
