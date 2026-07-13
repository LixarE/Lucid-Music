const yts = require('yt-search');
async function test() {
  const r = await yts('PewDiePie');
  console.log('Channels:', r.channels?.length);
  console.log('Playlists:', r.playlists?.length);
  console.log('Videos:', r.videos?.length);
}
test();
