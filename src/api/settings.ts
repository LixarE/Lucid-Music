import axios from 'axios';

const api = axios.create({ baseURL: 'http://localhost:3001/api' });

export async function getBackendSettings() {
  const { data } = await api.get('/settings');
  return data;
}

export async function updateBackendSettings(settings: any) {
  const { data } = await api.post('/settings', settings);
  return data;
}
