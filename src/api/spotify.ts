import { API_BASE_URL } from '@/lib/apiConfig';

export interface SpotifyTrack {
  title: string;
  artist: string;
  duration: number;
}

export interface SpotifyPlaylistMetadata {
  title: string;
  cover: string;
  tracks: SpotifyTrack[];
}

export const fetchSpotifyPlaylist = async (url: string): Promise<SpotifyPlaylistMetadata> => {
  const res = await fetch(`${API_BASE_URL}/spotify/playlist?url=${encodeURIComponent(url)}`);
  if (!res.ok) {
    const errorData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errorData.error || 'Failed to fetch Spotify playlist');
  }
  return res.json() as Promise<SpotifyPlaylistMetadata>;
};
