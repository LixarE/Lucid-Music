import { apiClient } from '@/lib/apiConfig';
import { generatePlaylistCover } from '@/lib/imageUtils';
import { queryClient } from '@/lib/queryClient';
import { decodeHtml } from '@/utils/text';
import * as localDb from '@/lib/libraryDB';
import { MASTER_PLAYLIST_ID } from '@/lib/libraryDB';
import * as sync from '@/lib/librarySync';
import { auth } from '@/lib/firebase';
import type {
  Song,
  LocalPlaylist,
  RawArtistInput,
  RawAlbumInput,
  RawImageValue,
  FollowedArtistRecord,
  SavedAlbumRecord,
} from '@/types/media';

export type { LocalPlaylist };

export interface RecentlyPlayedAlbum {
  id: string;
  name: string;
  artist: string;
  coverArt: string;
  playedAt: number;
}

function extractImageUrl(val?: RawImageValue): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    return val[val.length - 1]?.url || val[0]?.url || '';
  }
  return val.url || '';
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
  await addToMasterPlaylist(song);
};

export const unlikeSong = async (id: string) => {
  await localDb.removeLocalLikedSong(id);
  if (auth.currentUser) {
    await sync.removeItemFromFirebase('likedSongs', id);
  }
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

export const createPlaylist = async (
  name: string,
  description?: string,
  cover_url?: string
): Promise<LocalPlaylist> => {
  const playlist: LocalPlaylist = {
    id: crypto.randomUUID(),
    name,
    description: description || undefined,
    cover_url: cover_url || undefined,
    created_at: Date.now(),
    updated_at: Date.now(),
    songCount: 0,
  };

  // Remove keys with undefined so Firestore never receives unsupported undefined values
  const cleanPlaylist = Object.fromEntries(
    Object.entries(playlist).filter(([, v]) => v !== undefined && v !== null)
  ) as LocalPlaylist;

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
  if (id === MASTER_PLAYLIST_ID) return;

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

  let masterModified = false;
  for (const songId of songIds) {
    try {
      if (!(await isSongInOtherSources(songId, id))) {
        await localDb.removeSongFromLocalPlaylist(MASTER_PLAYLIST_ID, songId);
        masterModified = true;
      }
    } catch {
      // ignore individual cleanup failures
    }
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

const isSongInOtherSources = async (songId: string, excludePlaylistId: string): Promise<boolean> => {
  if (await localDb.isLocalLikedSong(songId)) return true;

  const allPlaylistIds = await localDb.getAllLocalPlaylistIds();
  for (const pid of allPlaylistIds) {
    if (pid === excludePlaylistId || pid === MASTER_PLAYLIST_ID) continue;
    if (await localDb.isSongInLocalPlaylist(pid, songId)) return true;
  }
  return false;
};

const addToMasterPlaylist = async (song: Song) => {
  await ensureMasterPlaylistExists();
  const exists = await localDb.isSongInLocalPlaylist(MASTER_PLAYLIST_ID, song.id);
  if (!exists) {
    await localDb.addSongToLocalPlaylist(MASTER_PLAYLIST_ID, song);
    await localDb.updateLocalPlaylist(MASTER_PLAYLIST_ID, { updated_at: Date.now() });
  }
};

export const rebuildMasterPlaylist = async (): Promise<boolean> => {
  await ensureMasterPlaylistExists();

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
        desiredSongs.push(song);
      }
    }
  }

  const hasChanges = await localDb.reconcileMasterPlaylistInDb(desiredSongs);
  if (hasChanges) {
    await localDb.updateLocalPlaylist(MASTER_PLAYLIST_ID, { updated_at: Date.now() });
  }
  return hasChanges;
};

export const addToPlaylist = async (playlistId: string, song: Song, skipCoverRegen = false) => {
  const newOrder = await localDb.addSongToLocalPlaylist(playlistId, song);
  if (auth.currentUser && playlistId !== MASTER_PLAYLIST_ID) {
    await sync.pushPlaylistSongToFirebase(playlistId, song.id, {
      id: song.id,
      song,
      addedAt: Date.now(),
      order: newOrder,
    });
  }
  if (playlistId !== MASTER_PLAYLIST_ID) {
    await addToMasterPlaylist(song);
  }

  if (skipCoverRegen) return;

  try {
    const songs = await localDb.getLocalPlaylistSongs(playlistId);
    const images = [...new Set(songs.map(s => s.albumArt || s.image_url))].filter(
      (img): img is string => Boolean(img)
    );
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
    const images = [...new Set(songs.map(s => s.albumArt || s.image_url))].filter(
      (img): img is string => Boolean(img)
    );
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
  if (playlistId !== MASTER_PLAYLIST_ID) {
    if (!(await isSongInOtherSources(songId, playlistId))) {
      await localDb.removeSongFromLocalPlaylist(MASTER_PLAYLIST_ID, songId);
    }
  }
};

// ─── Artists ───────────────────────────────────────────────────
export function cleanArtist(artist: RawArtistInput | FollowedArtistRecord): FollowedArtistRecord {
  const id = String(artist.id || '');
  const name = artist.name || ('title' in artist ? artist.title : '') || '';
  let rawImg =
    artist.image_url ||
    extractImageUrl(artist.image) ||
    ('thumbnail' in artist ? extractImageUrl(artist.thumbnail) : '') ||
    '';
  if (rawImg.startsWith('//')) rawImg = `https:${rawImg}`;
  const source =
    artist.source || (artist.type === 'channel' ? 'youtube' : id.startsWith('UC') ? 'ytmusic' : 'jiosaavn');
  const type = artist.type || (source === 'youtube' ? 'channel' : 'artist');
  return { id, name, image: rawImg, image_url: rawImg, source, type };
}

export function cleanAlbum(album: RawAlbumInput | SavedAlbumRecord): SavedAlbumRecord {
  const id = String(album.id || '');
  const name = album.name || album.title || '';
  const rawInput = album as RawAlbumInput;
  const artist =
    album.artist ||
    rawInput.subtitle ||
    rawInput.artists?.primary?.[0]?.name ||
    '';
  let rawImg =
    album.coverArt ||
    rawInput.cover_url ||
    (Array.isArray(rawInput.image)
      ? rawInput.image[2]?.url || rawInput.image[0]?.url || ''
      : extractImageUrl(rawInput.image)) ||
    extractImageUrl(rawInput.thumbnail) ||
    '';
  if (rawImg.startsWith('//')) rawImg = `https:${rawImg}`;
  const year = album.year ? String(album.year) : '';
  const songCount = album.songCount || rawInput.songs?.length || rawInput.tracks?.length || 0;
  const source = album.source || (id.startsWith('MPREb_') || id.startsWith('OLAK5uy_') ? 'ytmusic' : 'jiosaavn');
  return { id, name, title: name, artist, coverArt: rawImg, image: rawImg, year, songCount, source, type: 'album' };
}

export const getFollowedArtists = async (): Promise<FollowedArtistRecord[]> => {
  const local = await localDb.getLocalFollowedArtists();
  if (local && local.length > 0) return local;
  try {
    const { data } = await apiClient.get<RawArtistInput[]>('/library/artists');
    if (Array.isArray(data) && data.length > 0) {
      for (const a of data) {
        await localDb.addLocalFollowedArtist(cleanArtist(a));
      }
      return await localDb.getLocalFollowedArtists();
    }
  } catch {
    // fallback to local list when backend is unavailable
  }
  return local;
};

export const followArtist = async (rawArtist: RawArtistInput | FollowedArtistRecord) => {
  const artist = cleanArtist(rawArtist);
  await localDb.addLocalFollowedArtist(artist);
  apiClient.post('/library/artists', artist).catch(err => {
    console.warn('Failed to save followed artist to backend database:', err?.message);
  });
  if (auth.currentUser) {
    await sync.pushItemToFirebase('followedArtists', artist.id, { ...artist, addedAt: Date.now() });
  }
};

export const unfollowArtist = async (id: string) => {
  await localDb.removeLocalFollowedArtist(id);
  apiClient.delete(`/library/artists/${encodeURIComponent(id)}`).catch(err => {
    console.warn('Failed to delete followed artist from backend database:', err?.message);
  });
  if (auth.currentUser) {
    await sync.removeItemFromFirebase('followedArtists', id);
  }
};

// ─── Albums ────────────────────────────────────────────────────
export const getSavedAlbums = async (): Promise<SavedAlbumRecord[]> => {
  const local = await localDb.getLocalSavedAlbums();
  if (local && local.length > 0) return local;
  try {
    const { data } = await apiClient.get<RawAlbumInput[]>('/library/albums');
    if (Array.isArray(data) && data.length > 0) {
      for (const a of data) {
        await localDb.addLocalSavedAlbum(cleanAlbum(a));
      }
      return await localDb.getLocalSavedAlbums();
    }
  } catch {
    // fallback to local list when backend is unavailable
  }
  return local;
};

export const saveAlbum = async (rawAlbum: RawAlbumInput | SavedAlbumRecord) => {
  const album = cleanAlbum(rawAlbum);
  await localDb.addLocalSavedAlbum(album);
  apiClient.post('/library/albums', album).catch(err => {
    console.warn('Failed to save album to backend database:', err?.message);
  });
  if (auth.currentUser) {
    await sync.pushItemToFirebase('savedAlbums', album.id, { ...album, addedAt: Date.now() });
  }
};

export const unsaveAlbum = async (id: string) => {
  await localDb.removeLocalSavedAlbum(id);
  apiClient.delete(`/library/albums/${encodeURIComponent(id)}`).catch(err => {
    console.warn('Failed to delete album from backend database:', err?.message);
  });
  if (auth.currentUser) {
    await sync.removeItemFromFirebase('savedAlbums', id);
  }
};

// ─── Recently Played ───────────────────────────────────────────
export const getRecentlyPlayed = async (limit = 10): Promise<Song[]> => {
  return localDb.getLocalRecentlyPlayed(limit);
};

export const addToRecent = async (song: Song) => {
  const playedAt = Date.now();
  const recentEntry = { ...song, playedAt };

  await localDb.addLocalRecentlyPlayed(recentEntry);
  if (auth.currentUser) {
    await sync.pushItemToFirebase('recentlyPlayed', song.id, recentEntry);
    await sync.pruneRecentlyPlayedFirebase();
  }

  if (song.albumId && song.album) {
    await addAlbumToRecent({
      id: song.albumId,
      name: song.album,
      artist: song.artist,
      coverArt: song.albumArt,
    });
  }

  if (song.source === 'ytmusic') {
    const artistName = getPrimaryArtistName(song.artist);
    if (artistName && !isIgnoredCreatorName(artistName)) {
      await addArtistOrChannelToRecent({
        id: song.artistId || '',
        name: artistName,
        type: 'artist',
        source: 'ytmusic',
      });
    }
  } else if (song.source === 'youtube' || song.type === 'video' || (!song.source && song.id && song.id.length === 11)) {
    const channelName = decodeHtml(song.channelTitle || song.artist || '').trim();
    const channelId = song.channelId || channelName;
    const channelAvatar = song.channelAvatar || '';
    if (channelName && !isIgnoredCreatorName(channelName)) {
      await addArtistOrChannelToRecent({
        id: channelId,
        name: channelName,
        image: channelAvatar,
        type: 'channel',
        source: 'youtube',
      });
    }
  } else if (song.artist) {
    const artistName = getPrimaryArtistName(song.artist);
    if (artistName && !isIgnoredCreatorName(artistName)) {
      await addArtistOrChannelToRecent({
        id: song.artistId || '',
        name: artistName,
        type: 'artist',
        source: 'jiosaavn',
      });
    }
  }

  queryClient.invalidateQueries({ queryKey: ['recent'] });
};

export const getRecentlyPlayedAlbums = async (limit = 5): Promise<RecentlyPlayedAlbum[]> => {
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

// ─── Recently Played Channels & Artists ────────────────────────
export type RecentEntitySource = 'youtube' | 'ytmusic' | 'jiosaavn';

export interface RecentChannelOrArtist {
  id: string;
  name: string;
  image?: string;
  playedAt?: number;
  type: 'channel' | 'artist';
  source: RecentEntitySource;
}

export type RecentChannel = RecentChannelOrArtist;

const RECENT_CHANNELS_ARTISTS_KEY = 'lucid_recent_channels_and_artists';
const LEGACY_RECENT_YT_CHANNELS_KEY = 'lucid_recent_yt_channels';
const MAX_RECENT_ENTITIES = 30;

function getPrimaryArtistName(rawArtist?: string): string {
  const decoded = decodeHtml(rawArtist || '').trim();
  if (!decoded) return '';
  const first = decoded
    .split(/\s*(?:,|;|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b)\s*/i)
    .map(part => part.trim())
    .find(Boolean);
  return first || decoded;
}

function isIgnoredCreatorName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return !lower || lower === 'unknown' || lower === 'unknown artist' || lower === 'youtube' || lower === 'various artists';
}

function readStoredRecentEntities(key: string): RecentChannelOrArtist[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Partial<RecentChannelOrArtist> & { name: string } =>
        Boolean(item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string')
      )
      .map(item => {
        const source: RecentEntitySource =
          item.source === 'ytmusic' || item.source === 'jiosaavn' || item.source === 'youtube'
            ? item.source
            : item.type === 'artist'
            ? 'jiosaavn'
            : 'youtube';
        const type: 'channel' | 'artist' = source === 'youtube' ? 'channel' : 'artist';
        return {
          id: typeof item.id === 'string' ? item.id : '',
          name: decodeHtml(item.name).trim(),
          image: typeof item.image === 'string' ? item.image : '',
          playedAt: Number(item.playedAt) || 0,
          type,
          source,
        };
      })
      .filter(item => item.name && !isIgnoredCreatorName(item.name));
  } catch {
    return [];
  }
}

export const getRecentlyPlayedChannelsAndArtists = async (
  limit = 12
): Promise<RecentChannelOrArtist[]> => {
  const savedCurrent = readStoredRecentEntities(RECENT_CHANNELS_ARTISTS_KEY);
  const savedLegacy = readStoredRecentEntities(LEGACY_RECENT_YT_CHANNELS_KEY);
  const recentSongs = await getRecentlyPlayed(100);

  const ytMusicNames = new Set<string>();
  const realYtChannelNames = new Set<string>();
  for (const song of recentSongs) {
    if (song.source === 'ytmusic') {
      const name = getPrimaryArtistName(song.artist).toLowerCase();
      if (name) ytMusicNames.add(name);
    } else if (song.source === 'youtube' || song.type === 'video') {
      const name = decodeHtml(song.channelTitle || song.artist || '').trim().toLowerCase();
      if (name) realYtChannelNames.add(name);
    }
  }

  const map = new Map<string, RecentChannelOrArtist>();

  // Migrate legacy YouTube channel records, skipping YT Music artists previously misclassified as channels
  for (const ch of savedLegacy) {
    const nameKey = ch.name.toLowerCase();
    if (
      ch.source === 'youtube' &&
      (!ch.id || ch.id === ch.name) &&
      ytMusicNames.has(nameKey) &&
      !realYtChannelNames.has(nameKey)
    ) {
      continue;
    }
    const mapKey = `${ch.source}:${nameKey}`;
    map.set(mapKey, ch);
  }

  for (const entry of savedCurrent) {
    const mapKey = `${entry.source}:${entry.name.toLowerCase()}`;
    const prev = map.get(mapKey);
    if (!prev || (entry.playedAt || 0) >= (prev.playedAt || 0)) {
      map.set(mapKey, {
        ...prev,
        ...entry,
        id: entry.id || prev?.id || '',
        image: entry.image || prev?.image || '',
      });
    }
  }

  for (const song of recentSongs) {
    let source: RecentEntitySource;
    let type: 'channel' | 'artist';
    let name: string;
    let id = '';
    let image = '';

    if (song.source === 'ytmusic') {
      source = 'ytmusic';
      type = 'artist';
      name = getPrimaryArtistName(song.artist);
      id = song.artistId && song.artistId.startsWith('UC') ? song.artistId : '';
    } else if (song.source === 'youtube' || song.type === 'video' || (!song.source && song.id && song.id.length === 11)) {
      source = 'youtube';
      type = 'channel';
      name = decodeHtml(song.channelTitle || song.artist || '').trim();
      id = song.channelId || '';
      image = song.channelAvatar || '';
    } else {
      source = 'jiosaavn';
      type = 'artist';
      name = getPrimaryArtistName(song.artist);
      id = song.artistId && /^\d+$/.test(song.artistId) ? song.artistId : '';
    }

    if (!name || isIgnoredCreatorName(name)) continue;

    const mapKey = `${source}:${name.toLowerCase()}`;
    const existing = map.get(mapKey);
    const resolvedId = id || existing?.id || (source === 'youtube' ? name : '');
    const resolvedImage = image || existing?.image || '';
    const playedAt = Math.max(existing?.playedAt || 0, song.playedAt || 0);

    map.set(mapKey, {
      id: resolvedId,
      name,
      image: resolvedImage,
      playedAt,
      type,
      source,
    });
  }

  return Array.from(map.values())
    .sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
    .slice(0, limit);
};

export const getRecentlyPlayedChannels = getRecentlyPlayedChannelsAndArtists;

export const addArtistOrChannelToRecent = async (entry: {
  id?: string;
  name: string;
  image?: string;
  type: 'channel' | 'artist';
  source: RecentEntitySource;
}) => {
  const cleanName = decodeHtml(entry.name || '').trim();
  if (!cleanName || isIgnoredCreatorName(cleanName)) return;
  try {
    const list = readStoredRecentEntities(RECENT_CHANNELS_ARTISTS_KEY);
    const key = `${entry.source}:${cleanName.toLowerCase()}`;
    const existing = list.find(c => `${c.source}:${c.name.toLowerCase()}` === key);
    const filtered = list.filter(c => `${c.source}:${c.name.toLowerCase()}` !== key);
    filtered.unshift({
      id: entry.id || existing?.id || (entry.source === 'youtube' ? cleanName : ''),
      name: cleanName,
      image: entry.image || existing?.image || '',
      playedAt: Date.now(),
      type: entry.type,
      source: entry.source,
    });
    const trimmed = filtered.slice(0, MAX_RECENT_ENTITIES);
    localStorage.setItem(RECENT_CHANNELS_ARTISTS_KEY, JSON.stringify(trimmed));
    queryClient.invalidateQueries({ queryKey: ['recent-channels-artists'] });
  } catch {
    // ignore storage errors
  }
};

export const updateRecentEntityMeta = (entry: {
  source: RecentEntitySource;
  name: string;
  id?: string;
  image?: string;
}) => {
  const cleanName = decodeHtml(entry.name || '').trim();
  if (!cleanName || (!entry.id && !entry.image)) return;
  try {
    const list = readStoredRecentEntities(RECENT_CHANNELS_ARTISTS_KEY);
    const key = `${entry.source}:${cleanName.toLowerCase()}`;
    const idx = list.findIndex(c => `${c.source}:${c.name.toLowerCase()}` === key);
    if (idx >= 0) {
      const prev = list[idx];
      const nextId = entry.id || prev.id;
      const nextImage = entry.image || prev.image;
      if (nextId === prev.id && nextImage === prev.image) return;
      list[idx] = { ...prev, id: nextId, image: nextImage };
      localStorage.setItem(RECENT_CHANNELS_ARTISTS_KEY, JSON.stringify(list));
    }
  } catch {
    // ignore storage errors
  }
};

export const addChannelToRecent = async (channel: { id?: string; name: string; image?: string }) => {
  return addArtistOrChannelToRecent({
    ...channel,
    type: 'channel',
    source: 'youtube',
  });
};

// ─── Search History ────────────────────────────────────────────
export const getSearchHistory = async (): Promise<string[]> => {
  return localDb.getLocalSearchHistory();
};

export const addToHistory = async (query: string) => {
  await localDb.addLocalSearchHistory(query);
  if (auth.currentUser) {
    const encoded = encodeURIComponent(query).replace(/\./g, '%2E');
    await sync.pushItemToFirebase('searchHistory', encoded, { query, searchedAt: Date.now() });
  }
};

export const clearHistory = async () => {
  await localDb.clearLocalSearchHistory();
};
