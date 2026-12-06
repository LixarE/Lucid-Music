import axios from 'axios';
import { decodeHtml } from '@/utils/text';

const api = axios.create({ baseURL: 'http://localhost:3001/api' });

export interface HybridSearchResultItem {
  id: string;
  source: 'jiosaavn' | 'youtube' | 'ytmusic' | 'local';
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  duration: number;
  matchType?: 'exact' | 'fuzzy' | 'semantic' | 'hybrid';
  similarityScore?: number;
  lexicalScore?: number;
  finalScore?: number;
  engagementBoost?: number;
  mood?: string;
  genre?: string;
  matchedReason?: string;
}

export interface HybridSearchResponse {
  query: string;
  total: number;
  results: HybridSearchResultItem[];
  artists: any[];
  executionTimeMs?: number;
}

export const searchHybrid = async (q: string, signal?: AbortSignal): Promise<HybridSearchResponse> => {
  try {
    const { data } = await api.get('/search', { params: { q }, signal });
    return {
      query: data.query || q,
      total: data.total || (data.results?.length ?? 0),
      results: (data.results || []).map((s: any) => ({
        ...s,
        title: decodeHtml(s.title || ''),
        artist: decodeHtml(s.artist || ''),
        album: decodeHtml(s.album || ''),
      })),
      artists: data.artists || [],
      executionTimeMs: data.executionTimeMs,
    };
  } catch (err) {
    return { query: q, total: 0, results: [], artists: [] };
  }
};

export const triggerReindex = async (): Promise<{ success: boolean; indexedCount: number }> => {
  try {
    const { data } = await api.post('/search/reindex');
    return data;
  } catch (err: any) {
    return { success: false, indexedCount: 0 };
  }
};
