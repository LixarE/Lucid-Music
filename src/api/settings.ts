import { apiClient } from '@/lib/apiConfig';
import type { BackendSettings } from '@/types/media';

export type { BackendSettings };

export async function getBackendSettings(): Promise<BackendSettings> {
  const { data } = await apiClient.get<BackendSettings>('/settings');
  return data;
}

export async function updateBackendSettings(
  settings: BackendSettings
): Promise<{ success: boolean; settings: BackendSettings }> {
  const { data } = await apiClient.post<{ success: boolean; settings: BackendSettings }>('/settings', settings);
  return data;
}
