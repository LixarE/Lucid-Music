import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { useSettingsStore } from '@/store/settingsStore';

declare global {
  interface Window {
    electronAPI?: {
      readDir: (path: string) => Promise<string[]>;
      readFile: (path: string) => Promise<string | null>;
      writeFile: (path: string, data: any, encoding?: string) => Promise<boolean>;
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

export const saveFile = async (fileName: string, data: string, dirPath: string, isBase64: boolean = false) => {
  if (isElectron()) {
    const fullPath = `${dirPath}/${fileName}`;
    const encoding = isBase64 ? 'base64' : 'utf8';
    return await window.electronAPI!.writeFile(fullPath, data, encoding);
  } else {
    await Filesystem.writeFile({
      path: `${dirPath}/${fileName}`,
      data: data,
      directory: Directory.Documents,
      encoding: isBase64 ? undefined : Encoding.UTF8,
      recursive: true
    });
    return true;
  }
};

export const readFile = async (fileName: string, dirPath: string, isBase64: boolean = false) => {
  if (isElectron()) {
    const fullPath = `${dirPath}/${fileName}`;
    return await window.electronAPI!.readFile(fullPath);
  } else {
    const res = await Filesystem.readFile({
      path: `${dirPath}/${fileName}`,
      directory: Directory.Documents,
      encoding: isBase64 ? undefined : Encoding.UTF8
    });
    return res.data;
  }
};

export const deleteFile = async (fileName: string, dirPath: string) => {
  if (isElectron()) {
    const fullPath = `${dirPath}/${fileName}`;
    return await window.electronAPI!.deleteFile(fullPath);
  } else {
    await Filesystem.deleteFile({
      path: `${dirPath}/${fileName}`,
      directory: Directory.Documents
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
        directory: Directory.Documents
      });
      return res.files.map((f: any) => f.name || f); 
    } catch(e) {
      return [];
    }
  }
};

export const getFileUrl = async (fileName: string, dirPath: string): Promise<string> => {
  if (isElectron()) {
    return `file:///${dirPath}/${fileName}`.replace(/\\/g, '/');
  } else {
    const res = await Filesystem.getUri({
      path: `${dirPath}/${fileName}`,
      directory: Directory.Documents
    });
    return Capacitor.convertFileSrc(res.uri);
  }
}
