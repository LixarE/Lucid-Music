import { apiClient, resolveBackendUrl } from '@/lib/apiConfig';
import { decodeHtml } from '@/utils/text';
import type {
  Song,
  Artist,
  Playlist,
  RawSongInput,
  RawArtistInput,
  RawPlaylistInput,
  RawImageValue,
} from '@/types/media';

export interface YouTubeChannelSummary extends Artist {
  thumbnail?: string;
  avatar?: string;
}

export interface YouTubePlaylistSummary extends Playlist {
  image: string;
  thumbnail?: string;
}

export interface YouTubeChannelDetails {
  id: string;
  name: string;
  image: string;
  thumbnail: string;
  avatar: string;
  videos: Song[];
}

export interface YouTubePlaylistDetails {
  id: string;
  title: string;
  name: string;
  image?: string;
  coverArt?: string;
  songs: Song[];
}

export interface YouTubeStreamResponse {
  streamUrl: string;
  title: string;
  artist: string;
  duration: number;
  thumbnail: string;
  method?: string;
}

function normalizeUrl(url?: RawImageValue | null): string {
  if (!url) return '';
  let resolved = '';
  if (typeof url === 'string') {
    resolved = url;
  } else if (Array.isArray(url)) {
    resolved = url[url.length - 1]?.url || url[0]?.url || '';
  } else {
    resolved = url.url || url.link || '';
  }
  resolved = resolved.trim();
  if (resolved.startsWith('//')) return `https:${resolved}`;
  return resolved;
}

function normalizeYouTubeVideo(v: RawSongInput, fallbackArtist = ''): Song {
  return {
    ...(v as Partial<Song>),
    id: String(v.id ?? ''),
    source: v.source === 'ytmusic' ? 'ytmusic' : 'youtube',
    albumArt: normalizeUrl(v.albumArt || v.thumbnail || v.image),
    title: decodeHtml(v.title || v.name || ''),
    artist: decodeHtml(v.artist || v.channelTitle || v.author || fallbackArtist),
    album: decodeHtml(v.album || ''),
    duration: Number(v.duration) || 0,
  };
}

export const searchYouTube = async (
  q: string,
  signal?: AbortSignal
): Promise<{
  videos: Song[];
  channels: YouTubeChannelSummary[];
  playlists: YouTubePlaylistSummary[];
}> => {
  const { data } = await apiClient.get<{
    results?: { videos?: RawSongInput[]; channels?: RawArtistInput[]; playlists?: RawPlaylistInput[] };
    videos?: RawSongInput[];
    channels?: RawArtistInput[];
    playlists?: RawPlaylistInput[];
  }>('/youtube/search', { params: { q }, signal });

  const res = data.results || (data.videos ? data : { videos: [], channels: [], playlists: [] });
  return {
    videos: (res.videos || []).map(v => normalizeYouTubeVideo(v)),
    channels: (res.channels || []).map(c => {
      const img = normalizeUrl(
        c.image || c.thumbnail || c.avatar || (Array.isArray(c.thumbnails) ? c.thumbnails[0]?.url : '')
      );
      const name = decodeHtml(c.name || c.title || '');
      return {
        ...(c as Partial<YouTubeChannelSummary>),
        id: String(c.id ?? ''),
        image: img,
        thumbnail: img,
        avatar: img,
        name,
        title: decodeHtml(c.title || c.name || ''),
      };
    }),
    playlists: (res.playlists || []).map(p => {
      const img = normalizeUrl(p.image || p.thumbnail);
      return {
        ...(p as Partial<YouTubePlaylistSummary>),
        id: String(p.id ?? ''),
        image: img,
        title: decodeHtml(p.title || p.name || ''),
        name: decodeHtml(p.name || p.title || ''),
      };
    }),
  };
};

export const searchYouTubeMusic = async (
  q: string,
  signal?: AbortSignal
): Promise<{ songs: Song[] }> => {
  try {
    const { data } = await apiClient.get<{ songs?: RawSongInput[] }>('/youtube/music/search', {
      params: { q, limit: 20 },
      signal,
    });
    return {
      songs: (data.songs || []).map(s => normalizeYouTubeVideo(s)),
    };
  } catch {
    return { songs: [] };
  }
};

export const getYouTubeTrending = async (): Promise<{ videos: Song[] }> => {
  try {
    const { data } = await apiClient.get<{ videos?: RawSongInput[] }>('/youtube/trending');
    return {
      videos: (data.videos || []).map(v => normalizeYouTubeVideo(v)),
    };
  } catch {
    return { videos: [] };
  }
};

export const getYouTubeChannel = async (channelId: string): Promise<YouTubeChannelDetails> => {
  const { data } = await apiClient.get<{
    id?: string;
    name?: string;
    image?: RawImageValue;
    thumbnail?: RawImageValue;
    avatar?: RawImageValue;
    videos?: RawSongInput[];
  }>(`/youtube/channel/${channelId}`);
  const image = normalizeUrl(data.image || data.thumbnail || data.avatar);
  const name = decodeHtml(data.name || '');
  return {
    id: String(data.id || channelId),
    name,
    image,
    thumbnail: image,
    avatar: image,
    videos: (data.videos || []).map(v => normalizeYouTubeVideo(v, name)),
  };
};

export const getYouTubePlaylist = async (playlistId: string): Promise<YouTubePlaylistDetails> => {
  const { data } = await apiClient.get<{
    id?: string;
    title?: string;
    name?: string;
    image?: RawImageValue;
    coverArt?: string;
    songs?: RawSongInput[];
  }>(`/youtube/playlist/${playlistId}`);
  const title = decodeHtml(data.title || data.name || '');
  const image = normalizeUrl(data.image || data.coverArt);
  return {
    id: String(data.id || playlistId),
    title,
    name: decodeHtml(data.name || data.title || ''),
    image,
    coverArt: data.coverArt || image,
    songs: (data.songs || []).map(v => normalizeYouTubeVideo(v)),
  };
};

export const getYouTubeStream = async (
  videoId: string,
  forceRefresh = false,
  title?: string,
  artist?: string
): Promise<YouTubeStreamResponse> => {
  const params: Record<string, string> = { videoId };
  if (forceRefresh) params._bust = String(Date.now());
  if (title) params.title = title;
  if (artist) params.artist = artist;

  const { data } = await apiClient.get<YouTubeStreamResponse>('/youtube/stream', { params });
  const streamUrl = resolveBackendUrl(data.streamUrl || '');

  return {
    ...data,
    streamUrl,
    title: decodeHtml(data.title),
    artist: decodeHtml(data.artist),
  };
};

export const getYouTubeInfo = async (videoId: string): Promise<RawSongInput> => {
  const { data } = await apiClient.get<RawSongInput>('/youtube/info', { params: { videoId } });
  return data;
};

export const clearYouTubeCache = async (videoId?: string): Promise<void> => {
  await apiClient.delete('/youtube/cache', { params: videoId ? { videoId } : undefined });
};

export interface YouTubeRecommendationsRequest {
  likedChannels: Array<{ id: string; name: string }>;
  watchedVideoIds: string[];
  watchedVideoKeys: string[];
  seedVideos: Array<{ id: string; title: string; artist: string; channelId?: string }>;
  searchTopics: string[];
  preferredLanguages: string[];
  refreshNonce?: string;
  lastRecommendedIds?: string[];
}

export interface YouTubeRecommendationsResponse {
  videos: Song[];
  detectedLanguages: string[];
  topicsUsed: string[];
  generatedAt: string;
}

export const fetchYouTubeRecommendations = async (
  payload: YouTubeRecommendationsRequest
): Promise<YouTubeRecommendationsResponse> => {
  const { data } = await apiClient.post<{
    videos?: RawSongInput[];
    detectedLanguages?: string[];
    topicsUsed?: string[];
    generatedAt?: string;
  }>('/youtube/recommendations', payload);
  return {
    videos: (data.videos || []).map(v => normalizeYouTubeVideo(v)),
    detectedLanguages: Array.isArray(data.detectedLanguages) ? data.detectedLanguages : [],
    topicsUsed: Array.isArray(data.topicsUsed) ? data.topicsUsed : [],
    generatedAt: typeof data.generatedAt === 'string' ? data.generatedAt : new Date().toISOString(),
  };
};
