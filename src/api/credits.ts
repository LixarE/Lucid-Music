import axios from 'axios';
import type { Song } from './jiosaavn';
import { decodeHtml } from '@/utils/text';

const api = axios.create({ baseURL: 'http://localhost:3001/api' });

export interface CreditArtist {
  id?: string;
  name: string;
  role: string;
  image?: string;
}

export interface SongCredits {
  title: string;
  album: string;
  albumId?: string;
  albumArt?: string;
  duration?: number;
  releaseDate?: string;
  year?: string;
  label?: string;
  copyright?: string;
  isYouTube?: boolean;
  isYTMusic?: boolean;
  channel?: {
    id?: string;
    name: string;
    image?: string;
  };
  performers: CreditArtist[];
  composers: CreditArtist[];
  lyricists: CreditArtist[];
  producers: CreditArtist[];
  starring: CreditArtist[];
  trivia?: string;
  source?: string;
}

export async function getSongCredits(song: Song): Promise<SongCredits> {
  const isYTMusic = song.source === 'ytmusic';
  const isYt = !isYTMusic && (song.source === 'youtube' || song.type === 'video' || Boolean((song as any).channelId) || Boolean((song as any).channelTitle));
  const channelId = (song as any).channelId || '';
  const channelAvatar = (song as any).channelAvatar || '';
  const artistId = (song as any).artistId || '';
  const albumId = (song as any).albumId || '';

  try {
    const params: Record<string, string | number> = {
      id: song.id,
      title: decodeHtml(song.title),
      artist: decodeHtml(song.artist),
      album: decodeHtml(song.album || ''),
      duration: song.duration || 0,
      source: isYTMusic ? 'ytmusic' : (isYt ? 'youtube' : (song.source || 'jiosaavn')),
      channelId,
      channelAvatar,
      artistId,
      albumId,
      albumArt: song.albumArt || '',
    };

    const { data } = await api.get('/credits', { params });
    return data;
  } catch (err) {
    console.warn('Failed to fetch song credits from API, generating fallback:', err);

    if (isYTMusic) {
      const performers: CreditArtist[] = (decodeHtml(song.artist) || 'Unknown Artist')
        .split(/\s*[,&]\s*/)
        .map((name, idx) => ({
          id: idx === 0 && artistId ? artistId : undefined,
          name: name.trim(),
          role: idx === 0 ? 'Primary Artist' : 'Featured Artist',
        }))
        .filter(a => Boolean(a.name));

      return {
        title: decodeHtml(song.title) || 'Unknown Title',
        album: decodeHtml(song.album || ''),
        albumId: albumId || undefined,
        albumArt: song.albumArt || '',
        duration: song.duration || 0,
        year: song.year || '',
        isYTMusic: true,
        isYouTube: false,
        performers,
        composers: [],
        lyricists: [],
        producers: [],
        starring: [],
        source: 'YouTube Music',
      };
    }
    
    if (isYt) {
      const channelName = decodeHtml(song.artist) || 'YouTube Channel';
      return {
        title: decodeHtml(song.title) || 'Unknown Title',
        album: '',
        albumArt: song.albumArt || '',
        duration: song.duration || 0,
        isYouTube: true,
        channel: {
          id: channelId,
          name: channelName,
          image: channelAvatar,
        },
        performers: [
          {
            id: channelId,
            name: channelName,
            role: 'Channel',
            image: channelAvatar,
          }
        ],
        composers: [],
        lyricists: [],
        producers: [],
        starring: [],
        source: 'YouTube',
      };
    }

    // Fallback if network or backend fails
    const performers: CreditArtist[] = (decodeHtml(song.artist) || 'Unknown Artist')
      .split(/[,&]/)
      .map(name => ({
        name: name.trim(),
        role: 'Artist',
      }))
      .filter(a => Boolean(a.name));

    return {
      title: decodeHtml(song.title) || 'Unknown Title',
      album: decodeHtml(song.album || ''),
      albumArt: song.albumArt || '',
      duration: song.duration || 0,
      year: song.year || '',
      performers,
      composers: [],
      lyricists: [],
      producers: [],
      starring: [],
      source: 'Lucid Player',
    };
  }
}
