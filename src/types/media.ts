export type MediaSource = 'jiosaavn' | 'youtube' | 'ytmusic';

export interface ImageCandidate {
  url?: string;
  link?: string;
  quality?: string;
}

export type RawImageValue = string | ImageCandidate | ImageCandidate[];

export interface Song {
  id: string;
  source: MediaSource;
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  duration: number;
  streamUrl?: string;
  streamLocalUrl?: string;
  language?: string;
  year?: string;
  type?: 'song' | 'video' | string;
  albumId?: string;
  artistId?: string;
  channelId?: string;
  channelTitle?: string;
  channelAvatar?: string;
  image_url?: string;
  thumbnail?: string;
  playedAt?: number;
  addedAt?: number;
  playCount?: number;
  playlistOrder?: number;
}

export interface Album {
  id: string;
  name: string;
  title?: string;
  artist: string;
  subtitle?: string;
  coverArt: string;
  image?: string;
  cover_url?: string;
  thumbnail?: string;
  year?: string;
  songCount?: number;
  songs?: Song[];
  source?: MediaSource | string;
  type?: string;
  chartType?: 'dynamic' | 'editorial';
  _route?: string;
}

export interface Artist {
  id: string;
  name: string;
  title?: string;
  image: string;
  image_url?: string;
  thumbnail?: string;
  avatar?: string;
  followerCount?: number;
  bio?: string;
  topSongs?: Song[];
  topAlbums?: Album[];
  albums?: Album[];
  source?: MediaSource | string;
  type?: string;
  _route?: string;
}

export interface Playlist {
  id: string;
  name: string;
  title?: string;
  subtitle?: string;
  description?: string;
  coverArt?: string;
  cover_url?: string;
  image?: string;
  images?: string[];
  thumbnail?: string;
  songCount?: number;
  songs?: Song[];
  source?: MediaSource | string;
  type?: string;
  chartType?: 'dynamic' | 'editorial';
  _route?: string;
}

export interface LocalPlaylist {
  id: string;
  name: string;
  title?: string;
  description?: string;
  cover_url?: string;
  coverArt?: string;
  image?: string | ImageCandidate[];
  images?: string[];
  created_at: number;
  updated_at: number;
  songCount?: number;
  pinned?: boolean;
}

export interface RawSongInput {
  id?: string | number;
  source?: MediaSource | string;
  title?: string;
  song?: string;
  name?: string;
  artist?: string;
  channelTitle?: string;
  author?: string;
  album?: string;
  albumArt?: string;
  thumbnail?: string;
  image?: string;
  image_url?: string;
  duration?: number | string;
  streamUrl?: string;
  streamLocalUrl?: string;
  language?: string;
  year?: string;
  type?: 'song' | 'video' | string;
  albumId?: string;
  artistId?: string;
  channelId?: string;
  channelAvatar?: string;
  playedAt?: number;
  addedAt?: number;
  playCount?: number;
  playlistOrder?: number;
}

export interface RawAlbumInput {
  id?: string | number;
  name?: string;
  title?: string;
  artist?: string;
  artistName?: string;
  subtitle?: string;
  artists?: {
    primary?: Array<{ name?: string }>;
  };
  coverArt?: string;
  cover_url?: string;
  image?: RawImageValue;
  thumbnail?: RawImageValue;
  albumArt?: string;
  year?: string | number;
  songCount?: number;
  songs?: RawSongInput[];
  tracks?: RawSongInput[];
  source?: MediaSource | string;
  type?: string;
  _route?: string;
}

export interface RawArtistInput {
  id?: string | number;
  name?: string;
  title?: string;
  image?: RawImageValue;
  image_url?: string;
  thumbnail?: RawImageValue;
  thumbnails?: ImageCandidate[];
  avatar?: RawImageValue;
  followerCount?: number;
  bio?: string;
  topSongs?: RawSongInput[];
  songs?: RawSongInput[];
  topAlbums?: RawAlbumInput[];
  albums?: RawAlbumInput[];
  source?: MediaSource | string;
  type?: string;
  _route?: string;
}

export interface RawPlaylistInput {
  id?: string | number;
  name?: string;
  title?: string;
  subtitle?: string;
  description?: string;
  coverArt?: string;
  cover_url?: string;
  image?: RawImageValue;
  images?: string[];
  thumbnail?: RawImageValue;
  songCount?: number;
  songs?: RawSongInput[];
  source?: MediaSource | string;
  type?: string;
  chartType?: 'dynamic' | 'editorial';
  _route?: string;
}

export interface FollowedArtistRecord {
  id: string;
  name: string;
  image: string;
  image_url: string;
  source: MediaSource | string;
  type: string;
  addedAt?: number;
}

export interface SavedAlbumRecord {
  id: string;
  name: string;
  title: string;
  artist: string;
  coverArt: string;
  image: string;
  year: string;
  songCount: number;
  source: MediaSource | string;
  type: string;
  addedAt?: number;
}

export interface LocalDownloadRecord extends Song {
  downloaded_at: number;
  streamLocalUrl: string;
  file_size?: number;
}

export interface BackendSettings {
  streamingQuality?: '320kbps' | '160kbps' | '96kbps';
  downloadQuality?: '320kbps' | '160kbps' | '96kbps';
  autoplay?: boolean;
  downloadLocation?: string;
}

export interface YTMusicSearchResult {
  songs: Song[];
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
}

export interface TasteArtistSeed {
  id: string;
  name: string;
  source: MediaSource | string;
  score?: number;
  image?: string;
  language?: string;
}

export interface TasteTrackSeed {
  id: string;
  title: string;
  artist: string;
  source: MediaSource | string;
  language?: string;
}

export type TimeOfDayBucket = 'morning' | 'afternoon' | 'evening' | 'night';

export interface TasteProfile {
  topArtists: Array<TasteArtistSeed & { score: number }>;
  midArtists?: TasteArtistSeed[];
  releaseArtists?: TasteArtistSeed[];
  topLanguages: string[];
  seedTracks: TasteTrackSeed[];
  starterArtists: TasteArtistSeed[];
  excludeIds: string[];
  heardIds?: string[];
  heardKeys?: string[];
  timeOfDay?: TimeOfDayBucket;
  timeOfDayPlays?: number;
  rotationSlot?: number;
  dailyDateKey?: string;
  totalPlays: number;
  profileHash: string;
}

export interface DiscoverHomeResponse {
  madeForYouCharts: Playlist[];
  trendingCharts: Playlist[];
  isColdStart: boolean;
  languages: string[];
  topGenres?: string[];
  selectedArtist?: string;
  selectedGenre?: string;
  recentArtists?: string[];
  recentGenres?: string[];
  timeOfDay?: TimeOfDayBucket;
  dailyDateKey?: string;
  nonDailyGeneratedAt?: number;
  generatedAt: string;
}
