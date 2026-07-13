const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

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
  const res = await fetch(`${API_URL}/spotify/playlist?url=${encodeURIComponent(url)}`);
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to fetch Spotify playlist');
  }
  return res.json();
};
