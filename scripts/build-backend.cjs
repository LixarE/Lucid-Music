const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

console.log('Building backend bundle...');

// Locate local or cached esbuild binary
let esbuildBin = 'esbuild';
const possiblePaths = [
  path.join(__dirname, '../node_modules/.bin/esbuild.cmd'),
  path.join(__dirname, '../node_modules/.bin/esbuild'),
  path.join(os.homedir(), 'AppData/Local/npm-cache/_npx/beb367dfa21eb3f5/node_modules/@esbuild/win32-x64/esbuild.exe'),
  path.join(os.homedir(), 'AppData/Local/npm-cache/_npx/364ed142633431f1/node_modules/@esbuild/win32-x64/esbuild.exe'),
];
for (const p of possiblePaths) {
  if (fs.existsSync(p)) {
    esbuildBin = `"${p}"`;
    break;
  }
}
if (esbuildBin === 'esbuild') {
  esbuildBin = 'npx -y esbuild';
}

const outDir = path.join(__dirname, '../dist/nodejs');
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

execSync(`${esbuildBin} backend/index.js --bundle --platform=node --target=node18 --external:bridge --external:sharp --external:onnxruntime-node --external:@xenova/transformers --loader:.node=file --outfile=dist/nodejs/index.js`, { stdio: 'inherit' });

console.log('Patching ICU Regexes in bundle for Android compatibility...');
const bundlePath = path.join(outDir, 'index.js');
let code = fs.readFileSync(bundlePath, 'utf8');

// Use replacer functions (() => '...') to avoid special '$' substitution semantics in String.prototype.replace
// 1. Replace the ICU regex that crashes nodejs-mobile due to missing full ICU support on Android
code = code.replace(/\/\[\^\\p\{L\}\\p\{N\}\\p\{P\}\\p\{Z\}\]\/gu/g, () => '/[^\\s\\S]/g');

// 2. Fuse.js DEFAULT_TOKEN ICU regex
code = code.replace(/\/\[\\p\{L\}\\p\{M\}\\p\{N\}_\]\+\/gu/g, () => '/[a-zA-Z0-9_\\u00C0-\\u024F\\u0600-\\u06FF\\u0900-\\u097F]+/gu');

// 3. Innertube Emoji regex
code = code.replace(/new RegExp\("\^\(\?:\\\\p\{Emoji\}\|\\\\u200d\)\+\$", "u"\)/g, () => 'new RegExp("^([\\\\u{1F300}-\\\\u{1F9FF}\\\\u{2600}-\\\\u{26FF}]|\\\\u200d)+$", "u")');

// 4. Zod _emojiRegex string
code = code.replace(/_emojiRegex = `\^\(\\\\p\{Extended_Pictographic\}\|\\\\p\{Emoji_Component\}\)\+\$`/g, () => '_emojiRegex = `^([\\\\u{1F300}-\\\\u{1F9FF}\\\\u{2600}-\\\\u{26FF}]+)$`');

// 5. Zod emoji RegExp constructor
code = code.replace(/emoji: RegExp\("\^\(\\\\p\{Extended_Pictographic\}\|\\\\p\{Emoji_Component\}\)\+\$", "u"\)/g, () => 'emoji: RegExp("^([\\\\u{1F300}-\\\\u{1F9FF}\\\\u{2600}-\\\\u{26FF}]+)$", "u")');

// 6. Generic safeguard for any remaining \p{...} or \P{...}
// Strip surrounding class nesting safely if matched inside `[...]` so we never emit `[[a-zA-Z0-9_]]`
const remainingICU = [...code.matchAll(/(\\[pP]\{[^}]+\})/g)];
if (remainingICU.length > 0) {
  console.warn(`Found ${remainingICU.length} additional ICU regex occurrences, neutralizing for Android:`, remainingICU.map(m => m[0]));
  code = code.replace(/\[([^\]]*)\\[pP]\{[^}]+\}([^\]]*)\]/g, (_, before, after) => `[${before}a-zA-Z0-9_${after}]`);
  code = code.replace(/\\p\{[^}]+\}/g, () => '[a-zA-Z0-9_]');
  code = code.replace(/\\P\{[^}]+\}/g, () => '[^a-zA-Z0-9_]');
}

const finalCheck = [...code.matchAll(/\\[pP]\{[^}]+\}/g)];
if (finalCheck.length === 0) {
  console.log('✓ Verified: 0 ICU Unicode Property Escapes in backend bundle.');
} else {
  console.error(`WARNING: Still found ${finalCheck.length} ICU escapes!`);
}

fs.writeFileSync(bundlePath, code);
execSync(`node -c "${bundlePath}"`, { stdio: 'inherit' });

console.log('Writing package.json in dist/nodejs...');
fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify({ main: 'index.js' }));

// Also sync directly to Android assets if present
const androidNodejsDir = path.join(__dirname, '../android/app/src/main/assets/public/nodejs');
if (fs.existsSync(androidNodejsDir)) {
  console.log('Syncing bundle to Android assets...');
  fs.writeFileSync(path.join(androidNodejsDir, 'index.js'), code);
  fs.writeFileSync(path.join(androidNodejsDir, 'package.json'), JSON.stringify({ main: 'index.js' }));
}

console.log('Backend build completed successfully!');
