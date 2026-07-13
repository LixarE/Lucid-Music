const yts = require('yt-search');
async function test() {
  const r = await yts({ channelId: 'UCSJ4gkVC6NrvII8umztf0Ow' });
  console.log(r);
}
test().catch(console.error);
