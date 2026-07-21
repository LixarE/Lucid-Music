const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  readDir: (path) => ipcRenderer.invoke('fs:readDir', path),
  readFile: (path) => ipcRenderer.invoke('fs:readFile', path),
  writeFile: (path, data, encoding) => ipcRenderer.invoke('fs:writeFile', path, data, encoding),
  deleteFile: (path) => ipcRenderer.invoke('fs:deleteFile', path),
  getHomeDir: () => ipcRenderer.invoke('fs:getHomeDir'),
  platform: process.platform
});
