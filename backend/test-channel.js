const { exec } = require('child_process');
const ytDlpPath = 'yt-dlp';
const id = 'UCm8EZfto3AdXqklkb2k550w';
exec(`${ytDlpPath} https://youtube.com/channel/${id} --dump-json --flat-playlist --playlist-end 30 --no-warnings`, { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
  if (err) {
    console.error('ERROR:', err.message);
    return;
  }
  const str = stdout.trim();
  console.log('OUTPUT LENGTH:', str.length);
  try {
    const parsed = JSON.parse(str);
    console.log('SUCCESS! Entries:', parsed.entries?.length);
  } catch (e) {
    console.error('PARSE ERROR:', e.message);
    console.log('FIRST 100 CHARS:', str.substring(0, 100));
    console.log('LAST 100 CHARS:', str.substring(str.length - 100));
  }
});
