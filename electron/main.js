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
      sandbox: true,
      preload: path.join(__dirname, 'preload.js')
    },
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../public/icon.png'),
    title: 'Lucid'
  });

  const indexFile = path.join(__dirname, '../dist/index.html');
  mainWindow.loadFile(indexFile);

  // Prevent navigation to external/untrusted URLs or popup windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    try {
      const target = new URL(navigationUrl);
      if (target.protocol !== 'file:') {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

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
      PORT: '3001',
      ELECTRON_RUN_AS_NODE: '1' 
    }
  });

  backendProcess.on('error', (err) => {
    console.error('Failed to start backend process.', err);
  });
}

const ALLOWED_MEDIA_EXTS = new Set(['.m4a', '.mp3', '.mp4', '.aac', '.webm', '.ogg', '.wav', '.json']);
const ALLOWED_ENCODINGS = new Set(['utf8', 'base64']);

function isUnderDir(targetResolved, parentDir) {
  if (!parentDir) return false;
  const resolvedParent = path.resolve(parentDir).toLowerCase();
  const targetLower = targetResolved.toLowerCase();
  return targetLower === resolvedParent || targetLower.startsWith(resolvedParent + path.sep);
}

function isSafeLocalPath(targetPath, { isFile = false } = {}) {
  if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0')) return null;
  if (targetPath.split(/[\\/]/).includes('..')) return null;
  if (!path.isAbsolute(targetPath)) return null;

  const resolved = path.resolve(targetPath);
  const home = os.homedir();
  if (resolved === path.parse(resolved).root) return null;
  if (resolved.toLowerCase() === path.resolve(home).toLowerCase()) return null;

  const restrictedDirs = [
    process.env.WINDIR,
    process.env.SystemRoot,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.ProgramData,
    path.join(home, 'AppData'),
    path.join(home, '.ssh'),
    path.join(home, '.gnupg'),
    path.join(home, '.aws'),
    path.join(home, '.gemini'),
    '/etc',
    '/usr',
    '/bin',
    '/sbin',
    '/System',
  ];
  if (restrictedDirs.some((dir) => isUnderDir(resolved, dir))) return null;

  // Protect application source / bundle directory
  const appRoot = path.resolve(__dirname, '..');
  if (isUnderDir(resolved, appRoot)) return null;

  if (isFile) {
    const ext = path.extname(resolved).toLowerCase();
    if (!ALLOWED_MEDIA_EXTS.has(ext)) return null;
  }

  return resolved;
}

app.whenReady().then(() => {
  // Restricted asynchronous IPC Handlers for offline media files only
  ipcMain.handle('fs:readDir', async (_, dirPath) => {
    try {
      const safeDir = isSafeLocalPath(dirPath, { isFile: false });
      if (!safeDir) return [];
      await fs.promises.mkdir(safeDir, { recursive: true });
      return await fs.promises.readdir(safeDir);
    } catch (e) {
      console.error('fs:readDir error', e);
      return [];
    }
  });

  ipcMain.handle('fs:readFile', async (_, filePath) => {
    try {
      const safeFile = isSafeLocalPath(filePath, { isFile: true });
      if (!safeFile) return null;
      const realParent = await fs.promises.realpath(path.dirname(safeFile));
      if (!isSafeLocalPath(realParent, { isFile: false })) return null;
      return await fs.promises.readFile(safeFile, 'utf8');
    } catch (e) {
      return null;
    }
  });

  ipcMain.handle('fs:writeFile', async (_, filePath, data, encoding = 'utf8') => {
    try {
      if (!ALLOWED_ENCODINGS.has(encoding) || typeof data !== 'string') return false;
      const safeFile = isSafeLocalPath(filePath, { isFile: true });
      if (!safeFile) return false;
      const dir = path.dirname(safeFile);
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(safeFile, data, encoding);
      return true;
    } catch (e) {
      console.error('fs:writeFile error', e);
      return false;
    }
  });

  ipcMain.handle('fs:deleteFile', async (_, filePath) => {
    try {
      const safeFile = isSafeLocalPath(filePath, { isFile: true });
      if (!safeFile) return false;
      await fs.promises.unlink(safeFile);
      return true;
    } catch (e) {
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
