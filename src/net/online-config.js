// Firebase web config: the same shared "foundry-arena" project as Foundry Arena,
// Skyhook and Redline. Tidebreaker only uses the tidebreaker/ path. These values
// aren't secret (every Firebase web app ships them to the browser); the database
// rules in firebase/database.rules.json control who can write what.
//
// Set this to null to switch the public game list off. Codes still work without it,
// because the games themselves run peer-to-peer (PeerJS), with no Firebase traffic.
export const ONLINE_CONFIG = {
  apiKey: 'AIzaSyAZbpZCxU6cykOywHHvSqpnRiAxfkaEuEU',
  authDomain: 'foundry-arena.firebaseapp.com',
  databaseURL: 'https://foundry-arena-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'foundry-arena',
  storageBucket: 'foundry-arena.firebasestorage.app',
  messagingSenderId: '690371517667',
  appId: '1:690371517667:web:bb6fcab88afa90b13c39d6',
};

// Bumped whenever the online messages change, so old and new versions never meet in a game.
export const NET_VERSION = 'tb2';   // bump when the messages change, so old and new copies of the game don't meet

// Relay (TURN) server for players whose networks won't let browsers talk directly:
// school and college wifi, some home routers and phone networks. PeerJS's own free relay
// has been shut down, so without this those players get stuck joining.
// Free account at https://www.metered.ca/stun-turn (20 GB a month). Paste the
// "credentials" address it gives you here, including ?apiKey=...  Leave it '' to go without.
export const TURN_URL = '';
