const Spotify = require('spotifydl-core').default;

async function test() {
  const spotify = new Spotify({
    clientId: 'acc6302297e040aeb6e4ac1fbdfd62c3', // Using a public dummy ID
    clientSecret: '0e8439a1280a43aba9a5bc0a16f3f009'
  });

  try {
    const playlist = await spotify.getPlaylist('https://open.spotify.com/playlist/37i9dQZF1DX5Ejj0EkURtP');
    console.log('Tracks fetched:', playlist.tracks.length);
  } catch(e) {
    console.error(e);
  }
}
test();
