import axios from 'axios';

export const API_ORIGIN = (
  import.meta.env.VITE_API_ORIGIN ||
  import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') ||
  'http://localhost:3001'
).replace(/\/+$/, '');

export const API_BASE_URL = `${API_ORIGIN}/api`;

export const apiClient = axios.create({ baseURL: API_BASE_URL });

export function getImageProxyUrl(url: string, id?: string): string {
  const params = new URLSearchParams({ url });
  if (id) {
    params.set('id', id);
  }
  return `${API_BASE_URL}/ytmusic/image-proxy?${params.toString()}`;
}

export function getFileServeUrl(filename: string): string {
  const cleanName = filename.replace(/^\/+/, '');
  return `${API_ORIGIN}/files/${encodeURIComponent(cleanName)}`;
}

export function getYouTubePipeUrl(videoId: string, title?: string, artist?: string): string {
  const params = new URLSearchParams({ videoId });
  if (title) {
    params.set('title', title);
  }
  if (artist) {
    params.set('artist', artist);
  }
  return `${API_BASE_URL}/youtube/pipe?${params.toString()}`;
}

export function isLocalBackendFileUrl(url: string): boolean {
  if (!url) return false;
  return (
    url.startsWith(`${API_ORIGIN}/files/`) ||
    url.startsWith('http://localhost:3001/files/') ||
    url.startsWith('http://127.0.0.1:3001/files/') ||
    url.startsWith('/files/')
  );
}

export function resolveBackendUrl(url: string): string {
  if (!url) return url;
  if (
    url === '/api' ||
    url.startsWith('/api/') ||
    url === '/files' ||
    url.startsWith('/files/')
  ) {
    return `${API_ORIGIN}${url}`;
  }
  return url;
}
