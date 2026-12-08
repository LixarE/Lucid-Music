import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { useSettingsStore } from '@/store/settingsStore';

declare global {
  interface Window {
    electronAPI?: {
      readDir: (path: string) => Promise<string[]>;
      readFile: (path: string) => Promise<string | null>;
      writeFile: (path: string, data: string, encoding?: string) => Promise<boolean>;
      deleteFile: (path: string) => Promise<boolean>;
      getHomeDir: () => Promise<string>;
      platform: string;
    };
  }
}

export const isElectron = () => !!window.electronAPI;
export const isAndroid = () => Capacitor.isNativePlatform();

export const getDownloadDir = async (customPath?: string): Promise<string> => {
  const storePath = useSettingsStore.getState().downloadLocation;
  const path = customPath || storePath;

  if (isElectron()) {
    if (path) return path;
    const home = await window.electronAPI!.getHomeDir();
    return `${home}/Luids/offline`;
  } else {
    return 'Luids/offline';
  }
};

function assertSafeSingleFileName(fileName: string): string {
  if (
    !fileName ||
    typeof fileName !== 'string' ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('..') ||
    fileName.includes('\0')
  ) {
    throw new Error('Invalid filename');
  }
  return fileName;
}

export const saveFile = async (fileName: string, data: string, dirPath: string, isBase64 = false) => {
  const safeName = assertSafeSingleFileName(fileName);
  if (isElectron()) {
    const fullPath = `${dirPath}/${safeName}`;
    const encoding = isBase64 ? 'base64' : 'utf8';
    return await window.electronAPI!.writeFile(fullPath, data, encoding);
  } else {
    await Filesystem.writeFile({
      path: `${dirPath}/${safeName}`,
      data,
      directory: Directory.Documents,
      encoding: isBase64 ? undefined : Encoding.UTF8,
      recursive: true,
    });
    return true;
  }
};

export const readFile = async (fileName: string, dirPath: string, isBase64 = false) => {
  const safeName = assertSafeSingleFileName(fileName);
  if (isElectron()) {
    const fullPath = `${dirPath}/${safeName}`;
    return await window.electronAPI!.readFile(fullPath);
  } else {
    const res = await Filesystem.readFile({
      path: `${dirPath}/${safeName}`,
      directory: Directory.Documents,
      encoding: isBase64 ? undefined : Encoding.UTF8,
    });
    return res.data;
  }
};

export const deleteFile = async (fileName: string, dirPath: string) => {
  const safeName = assertSafeSingleFileName(fileName);
  if (isElectron()) {
    const fullPath = `${dirPath}/${safeName}`;
    return await window.electronAPI!.deleteFile(fullPath);
  } else {
    await Filesystem.deleteFile({
      path: `${dirPath}/${safeName}`,
      directory: Directory.Documents,
    });
    return true;
  }
};

export const readDir = async (dirPath: string): Promise<string[]> => {
  if (isElectron()) {
    return await window.electronAPI!.readDir(dirPath);
  } else {
    try {
      const res = await Filesystem.readdir({
        path: dirPath,
        directory: Directory.Documents,
      });
      return res.files.map(f => (typeof f === 'string' ? f : f.name));
    } catch {
      return [];
    }
  }
};

export const getAudioBlobUrl = async (fileName: string, dirPath: string): Promise<string | null> => {
  try {
    if (isElectron()) {
      return `file:///${dirPath}/${fileName}`.replace(/\\/g, '/');
    }

    if (isAndroid()) {
      const res = await Filesystem.getUri({
        path: `${dirPath}/${fileName}`,
        directory: Directory.Documents,
      });
      return Capacitor.convertFileSrc(res.uri);
    }

    const rawData = await readFile(fileName, dirPath, true);
    if (!rawData) return null;

    if (rawData instanceof Blob) {
      return URL.createObjectURL(rawData);
    }

    if (typeof rawData === 'string') {
      const cleanBase64 = rawData.includes(',') ? rawData.split(',')[1] : rawData;
      const binaryString = atob(cleanBase64);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      const mime = fileName.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'audio/mp4';
      const blob = new Blob([bytes], { type: mime });
      return URL.createObjectURL(blob);
    }

    return null;
  } catch (err) {
    console.error('Failed to get audio blob URL:', fileName, err);
    return null;
  }
};

export const getLocalSongAudioUrl = async (songId: string): Promise<string | null> => {
  try {
    const dirPath = await getDownloadDir();
    const files = await readDir(dirPath);
    const audioFileName = files.find(f => {
      const lower = f.toLowerCase();
      if (!lower.endsWith('.m4a') && !lower.endsWith('.mp3') && !lower.endsWith('.mp4')) return false;
      return (
        f.endsWith(`_${songId}.m4a`) ||
        f.endsWith(`_${songId}.mp3`) ||
        f.endsWith(`_${songId}.mp4`) ||
        f === `${songId}.m4a` ||
        f === `${songId}.mp3` ||
        f === `${songId}.mp4` ||
        f.includes(`_${songId}.`) ||
        f.includes(songId)
      );
    });
    if (!audioFileName) return null;
    return await getAudioBlobUrl(audioFileName, dirPath);
  } catch (err) {
    console.error('Failed to get local song audio URL for:', songId, err);
    return null;
  }
};

export const getFileUrl = async (fileName: string, dirPath: string): Promise<string> => {
  if (isElectron()) {
    return `file:///${dirPath}/${fileName}`.replace(/\\/g, '/');
  } else {
    try {
      const blobUrl = await getAudioBlobUrl(fileName, dirPath);
      if (blobUrl) return blobUrl;
    } catch {
      // fall through to Capacitor file URI
    }

    const res = await Filesystem.getUri({
      path: `${dirPath}/${fileName}`,
      directory: Directory.Documents,
    });
    return Capacitor.convertFileSrc(res.uri);
  }
};
