import axios from 'axios';
import { decodeHtml } from '@/utils/text';

const api = axios.create({ baseURL: 'http://localhost:3001/api' });

export interface LyricLine {
  time: number; // seconds
  text: string;
}

export interface Lyrics {
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  plainLyrics: string | null;
  syncedLyrics: string | null; // LRC format
  lines: LyricLine[]; // parsed synced lines
  instrumental: boolean;
}

// Parse LRC format into timed lines
export function parseLRC(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const lineRegex = /\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)/;

  for (const raw of lrc.split('\n')) {
    const match = raw.match(lineRegex);
    if (match) {
      const minutes = parseInt(match[1]);
      const seconds = parseInt(match[2]);
      const ms = parseInt(match[3].padEnd(3, '0'));
      const time = minutes * 60 + seconds + ms / 1000;
      const text = match[4].trim();
      if (text) lines.push({ time, text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export const getLyrics = async (track: string, artist: string, album?: string, duration?: number): Promise<Lyrics | null> => {
  try {
    const cleanTrack = decodeHtml(track);
    const cleanArtist = decodeHtml(artist);
    const params: Record<string, string | number> = { track: cleanTrack, artist: cleanArtist };
    if (album) params.album = decodeHtml(album);
    if (duration) params.duration = duration;

    const { data } = await api.get('/lyrics', { params });

    return {
      trackName: data.trackName,
      artistName: data.artistName,
      albumName: data.albumName,
      duration: data.duration,
      plainLyrics: data.plainLyrics,
      syncedLyrics: data.syncedLyrics,
      lines: data.syncedLyrics ? parseLRC(data.syncedLyrics) : [],
      instrumental: data.instrumental || false,
    };
  } catch {
    return null;
  }
};
