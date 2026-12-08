const fetch = require('node-fetch');
const CryptoJS = require('crypto-js');

function decryptUrl(url) {
  if (!url) return '';
  try {
    const key = CryptoJS.enc.Utf8.parse('38346591');
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(url) },
      key,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
    );
    return decrypted.toString(CryptoJS.enc.Utf8).replace(/_96\.mp4|_160\.mp4/g, '_320.mp4');
  } catch {
    return '';
  }
}

async function saavnApi(call, extraParams = '') {
  const url = `https://www.jiosaavn.com/api.php?__call=${call}&_format=json&_marker=0&api_version=4&ctx=web6dot0${extraParams}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'Accept': 'application/json, text/plain, */*',
      'X-Forwarded-For': '122.161.0.0', // Inject Indian IP to bypass geo-blocking on non-IN servers
    },
  });
  if (!res.ok) throw new Error(`JioSaavn API error: ${res.status}`);
  let text = await res.text();
  if (text.startsWith('<!--')) {
    const jsonStart = text.indexOf('{');
    if (jsonStart >= 0) text = text.substring(jsonStart);
  }
  return JSON.parse(text);
}

function parseImage(img) {
  if (!img) return '';
  return img.replace('150x150', '500x500');
}

module.exports = {
  decryptUrl,
  saavnApi,
  parseImage,
};
