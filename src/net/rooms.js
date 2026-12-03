// The public game list on Firebase (Realtime Database + anonymous sign-in).
// A host of a public game writes tidebreaker/rooms/<code>; it's removed the moment
// their tab closes (onDisconnect) and re-stamped every 20 seconds, so anything older
// than a minute is ignored as stale. Private games (friends with the code) are never
// listed anywhere: joining them only needs the code.
import { ONLINE_CONFIG, NET_VERSION } from './online-config.js';

const BEAT_MS = 20000, STALE_MS = 60000;
const clean = (s, n = 16) => String(s || '').replace(/[^A-Za-z0-9 _'.-]/g, '').trim().slice(0, n);

export class Rooms {
  constructor() {
    this.ready = null;       // promise, once connect() has been called
    this.list = [];
    this.offset = 0;
    this.mine = null;
    this.failed = !ONLINE_CONFIG;
  }

  connect() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      if (!ONLINE_CONFIG) throw new Error('Online list is switched off');
      const [appMod, Au, D] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/database')]);
      this.D = D;
      const app = appMod.getApps().find(a => a.name === 'tidebreaker') || appMod.initializeApp(ONLINE_CONFIG, 'tidebreaker');
      const auth = Au.getAuth(app);
      this.db = D.getDatabase(app);
      const cred = await Promise.race([
        Au.signInAnonymously(auth),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Timed out signing in')), 9000)),
      ]);
      this.uid = cred.user.uid;
      D.onValue(D.ref(this.db, '.info/serverTimeOffset'), s => { this.offset = s.val() || 0; });
      await new Promise((resolve) => {
        let first = true;
        D.onValue(D.ref(this.db, 'tidebreaker/rooms'), s => {
          const out = [];
          s.forEach(c => { const r = this.read(c.key, c.val()); if (r) out.push(r); });
          this.list = out;
          if (first) { first = false; resolve(); }
        }, () => { this.list = []; if (first) { first = false; resolve(); } });
        setTimeout(() => { if (first) { first = false; resolve(); } }, 6000);
      });
      return true;
    })().catch(e => { this.failed = true; console.warn('Public game list unavailable:', e && e.message); return false; });
    return this.ready;
  }

  now() { return Date.now() + this.offset; }

  read(code, v) {
    if (!v || typeof v !== 'object' || !/^[A-Z0-9]{4,8}$/.test(code)) return null;
    if (typeof v.at !== 'number' || this.now() - v.at > STALE_MS) return null;
    return { code, host: clean(v.host) || 'Pirate', ships: [2, 4, 6].includes(v.ships) ? v.ships : 2, n: Math.max(0, v.n | 0), max: Math.max(1, v.max | 0), state: v.state === 'playing' ? 'playing' : 'lobby', v: String(v.v || ''), mine: !!this.mine && this.mine.code === code };
  }

  // public games with room for one more, newest first
  // the mode rides in the version tag ('tb2', 'tb2:deathmatch', 'tb2:mega:t' for teams), since the room
  // rules only allow a fixed set of fields. Plain every-ship-for-itself games come first, then fullest
  joinable() {
    return this.list.filter(r => typeof r.v === 'string' && r.v.split(':')[0] === NET_VERSION && !r.mine && r.n < r.max)
      .map(r => { const [, mode = 'classic', t] = r.v.split(':'); return { ...r, mode, teams: t === 't' }; })
      .sort((a, b) => ((a.mode !== 'classic' || a.teams) - (b.mode !== 'classic' || b.teams)) || b.n - a.n);
  }

  // list (or update) our own public game; null takes it down
  async setRoom(info) {
    if (!(await this.connect())) return;
    const D = this.D;
    if (!info) {
      clearInterval(this.beat); this.beat = null;
      if (this.mine) { const ref = D.ref(this.db, `tidebreaker/rooms/${this.mine.code}`); try { await D.onDisconnect(ref).cancel(); await D.remove(ref); } catch (e) { /* gone already */ } }
      this.mine = null;
      return;
    }
    const tag = [NET_VERSION, info.mode && info.mode !== 'classic' ? info.mode : (info.teams ? 'classic' : ''), info.teams ? 't' : ''].filter(Boolean).join(':');
    this.mine = { code: info.code, host: clean(info.host) || 'Pirate', ships: info.ships, n: info.n | 0, max: info.max | 0, state: info.state, tag };
    if (!this.beat) this.beat = setInterval(() => this.put(), BEAT_MS);
    await this.put();
  }

  async put() {
    if (!this.mine || !this.D) return;
    const D = this.D, ref = D.ref(this.db, `tidebreaker/rooms/${this.mine.code}`);
    // the rules allow one write every 2 seconds; quick changes in a row just wait for the next beat
    if (Date.now() - (this.lastPut || 0) < 2100) { clearTimeout(this.again); this.again = setTimeout(() => this.put(), 2200); return; }
    this.lastPut = Date.now();
    try {
      await D.onDisconnect(ref).remove();
      const { tag, ...room } = this.mine;
      await D.set(ref, { uid: this.uid, ...room, v: tag, at: D.serverTimestamp() });
    } catch (e) { console.warn('Could not list the game:', e && e.message); }
  }
}

export const rooms = new Rooms();
