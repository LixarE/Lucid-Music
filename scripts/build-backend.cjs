const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

console.log('Building backend bundle...');
execSync('npx esbuild backend/index.js --bundle --platform=node --target=node18 --external:bridge --outfile=dist/nodejs/index.js', { stdio: 'inherit' });

console.log('Patching ICU Regex in bundle for Android compatibility...');
const bundlePath = path.join(__dirname, '../dist/nodejs/index.js');
let code = fs.readFileSync(bundlePath, 'utf8');

// Replace the ICU regex that crashes nodejs-mobile due to missing full ICU support on Android
code = code.replace(/\/\[\^\\p\{L\}\\p\{N\}\\p\{P\}\\p\{Z\}\]\/gu/g, '/[^\\s\\S]/g');

fs.writeFileSync(bundlePath, code);

console.log('Writing package.json...');
fs.writeFileSync(path.join(__dirname, '../dist/nodejs/package.json'), JSON.stringify({ main: 'index.js' }));

console.log('Backend build completed successfully!');
