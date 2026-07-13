const axios = require('axios');

async function test() {
  try {
    const res = await axios.get('http://127.0.0.1:3001/api/jiosaavn/search?q=Arijit&type=artists');
    const artistId = res.data.artists[0].id;
    console.log("Artist ID:", artistId);
    
    const artistRes = await axios.get(`http://127.0.0.1:3001/api/jiosaavn/artist/${artistId}`);
    console.log("Artist response:", artistRes.data);
  } catch (err) {
    console.error(err.response ? err.response.data : err.message);
  }
}
test();
