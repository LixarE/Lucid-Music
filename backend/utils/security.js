const net = require('net');
const path = require('path');
const os = require('os');

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9._:@-]{1,128}$/;

const YOUTUBE_MEDIA_DOMAINS = [
  'googlevideo.com',
  'youtube.com',
  'ytimg.com',
  'googleusercontent.com',
  'ggpht.com',
];

const JIOSAAVN_MEDIA_DOMAINS = [
  'saavncdn.com',
  'jiosaavn.com',
  'saavn.com',
];

const IMAGE_PROXY_DOMAINS = [
  'googleusercontent.com',
  'ggpht.com',
  'ytimg.com',
  'youtube.com',
  'saavncdn.com',
  'jiosaavn.com',
  'saavn.com',
];

const SPOTIFY_DOMAINS = [
  'open.spotify.com',
  'play.spotify.com',
];

function isPrivateOrLocalHost(hostname) {
  if (!hostname || typeof hostname !== 'string') return true;
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  if (ipVersion === 6) {
    if (host === '::' || host === '::1') return true;
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) return true;
    if (host.startsWith('::ffff:')) {
      return isPrivateOrLocalHost(host.slice(7));
    }
    return false;
  }

  return false;
}

function matchesAllowedDomain(hostname, allowedDomains) {
  const host = (hostname || '').toLowerCase();
  return allowedDomains.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
}

function validateUpstreamUrl(rawUrl, allowedDomains, options = {}) {
  const { requireHttps = true } = options;
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 2048) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.username || parsed.password) return null;

  if (requireHttps) {
    if (parsed.protocol !== 'https:') return null;
    if (parsed.port && parsed.port !== '443') return null;
  } else {
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.port && parsed.port !== '443' && parsed.port !== '80') return null;
  }

  if (isPrivateOrLocalHost(parsed.hostname)) return null;
  if (!matchesAllowedDomain(parsed.hostname, allowedDomains)) return null;

  return parsed;
}

function isValidYouTubeId(id) {
  return typeof id === 'string' && YOUTUBE_ID_RE.test(id);
}

function isValidId(id) {
  if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) return false;
  if (id.includes('..')) return false;
  return true;
}

function resolveSafePathInDir(baseDir, untrustedName) {
  if (!untrustedName || typeof untrustedName !== 'string' || untrustedName.includes('\0')) {
    return null;
  }
  const baseName = path.basename(untrustedName);
  if (!baseName || baseName === '.' || baseName === '..' || baseName !== untrustedName) {
    return null;
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, baseName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

function isUnderDir(targetResolved, parentDir) {
  if (!parentDir) return false;
  const resolvedParent = path.resolve(parentDir).toLowerCase();
  const targetLower = targetResolved.toLowerCase();
  return targetLower === resolvedParent || targetLower.startsWith(resolvedParent + path.sep);
}

function isSafeDownloadDir(dirPath) {
  if (!dirPath || typeof dirPath !== 'string' || dirPath.includes('\0')) return false;
  if (dirPath.split(/[\\/]/).includes('..')) return false;

  const resolved = path.resolve(dirPath);
  const home = os.homedir();

  // Reject filesystem roots or bare user home directory
  if (resolved === path.parse(resolved).root) return false;
  if (resolved.toLowerCase() === path.resolve(home).toLowerCase()) return false;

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
  if (restrictedDirs.some((dir) => isUnderDir(resolved, dir))) return false;

  // Reject app source / backend directory (except default downloads subdir)
  const appRoot = path.resolve(__dirname, '..');
  if (isUnderDir(resolved, appRoot)) {
    const allowedDefaultDownloads = path.resolve(appRoot, 'data', 'downloads');
    if (resolved.toLowerCase() !== allowedDefaultDownloads.toLowerCase()) return false;
  }

  return true;
}

function isAllowedOrigin(origin) {
  if (!origin) return true; // Non-browser / native / Electron loadFile without Origin
  if (origin === 'null' || origin.startsWith('file://')) return true;
  if (origin === 'capacitor://localhost' || origin === 'ionic://localhost') return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i.test(origin);
}

function stripProtoPollutionKeys(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = v;
  }
  return clean;
}

module.exports = {
  YOUTUBE_MEDIA_DOMAINS,
  JIOSAAVN_MEDIA_DOMAINS,
  IMAGE_PROXY_DOMAINS,
  SPOTIFY_DOMAINS,
  isPrivateOrLocalHost,
  validateUpstreamUrl,
  isValidYouTubeId,
  isValidId,
  resolveSafePathInDir,
  isSafeDownloadDir,
  isAllowedOrigin,
  stripProtoPollutionKeys,
};
