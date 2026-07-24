import { app, BrowserWindow, ipcMain } from 'electron';
import { fork } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow;
let backendProcess;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 400,
    minHeight: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../public/icon.png'),
    title: 'Lucid'
  });

  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));

  mainWindow.on('closed', function () {
    mainWindow = null;
  });
}

function startBackend() {
  // Use the bundled backend if available (since it has all dependencies packed), fallback to raw backend in dev
  let backendPath = path.join(__dirname, '../dist/nodejs/index.js');
  if (!fs.existsSync(backendPath)) {
    backendPath = path.join(__dirname, '../backend/index.js');
  }

  // If running inside packaged asar, point to the unpacked version
  if (backendPath.includes('app.asar')) {
    backendPath = backendPath.replace('app.asar', 'app.asar.unpacked');
  }

  console.log('Starting backend at:', backendPath);
  
  backendProcess = fork(backendPath, [], {
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: '3001' 
    }
  });

  backendProcess.on('error', (err) => {
    console.error('Failed to start backend process.', err);
  });
}

app.whenReady().then(() => {
  // IPC Handlers for local file system
  ipcMain.handle('fs:readDir', async (_, dirPath) => {
    try {
      if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
      return fs.readdirSync(dirPath);
    } catch (e) {
      console.error('fs:readDir error', e);
      return [];
    }
  });

  ipcMain.handle('fs:readFile', async (_, filePath) => {
    try {
      if (!fs.existsSync(filePath)) return null;
      return fs.readFileSync(filePath, 'utf8');
    } catch (e) {
      console.error('fs:readFile error', e);
      return null;
    }
  });

  ipcMain.handle('fs:writeFile', async (_, filePath, data, encoding = 'utf8') => {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(filePath, data, encoding);
      return true;
    } catch (e) {
      console.error('fs:writeFile error', e);
      return false;
    }
  });

  ipcMain.handle('fs:deleteFile', async (_, filePath) => {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      return true;
    } catch (e) {
      console.error('fs:deleteFile error', e);
      return false;
    }
  });

  ipcMain.handle('fs:getHomeDir', () => {
    return os.homedir();
  });

  startBackend();
  createWindow();

  app.on('activate', function () {
    if (mainWindow === null) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (backendProcess) backendProcess.kill();
});
