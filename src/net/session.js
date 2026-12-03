// Online games. One player hosts: their browser runs the real match (with the bots) and
// everyone else connects straight to them (PeerJS). Up to 12 people; bots fill the rest.
// People can join a game that's already going: they take over one of the bots.
//
//   HostSession   makes a room, runs the lobby, starts matches, sends snapshots
//   ClientSession joins a room, shows the lobby, sends its input, keeps a copy of the match
import * as THREE from 'three';
import * as C from '../config.js';
import { Match, NAMES } from '../sim.js';
import { getTransport, makeRoomCode, cleanRoomCode } from './transport.js';
import { SnapCache, encodeSnap, packEvents, unpackEvents, applySnap } from './sync.js';
import { NET_VERSION } from './online-config.js';
import { rooms } from './rooms.js';
import { SHOP, SLOTS, DEFAULTS } from '../account.js';
import { waveHeight } from '../waves.js';

const SEND_EVERY = 4;               // host ticks are 60 a second: a snapshot every 4 = 15 a second
const MAX_PLAYERS = 12;
const cleanName = s => String(s || '').replace(/[^A-Za-z0-9 _'-]/g, '').trim().slice(0, 16) || 'Pirate';
// cosmetics from other players: only things that are really in the shop get through
const VALID = {};
for (const tab of SHOP) for (const it of tab.items) (VALID[it.slot] ||= new Set()).add(it.id);
export function cleanCos(c) {
  const o = { ...DEFAULTS, hat: 'bandana' };
  if (!c || typeof c !== 'object') return o;
  for (const k of SLOTS) if (typeof c[k] === 'string' && VALID[k].has(c[k])) o[k] = c[k];
  return o;
}
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

// ====================================================================== host
export class HostSession {
  /** opts: { ships, difficulty, pub, name, cos }  hooks: { onLobby, onStart, onRoster, onPlayers } */
  constructor(opts, hooks) {
    this.role = 'host';
    this.opts = { ...opts };
    this.hooks = hooks;
    this.players = [{ id: 'host', name: cleanName(opts.name), cos: cleanCos(opts.cos), ship: 0, host: true }];
    this.match = null;
    this.tick = 0;
    this.events = [];
  }

  async open() {
    const T = getTransport();
    this.room = await T.host(makeRoomCode());
    this.code = this.room.code;
    this.room.onConnection = conn => this.connect(conn);
    this.list();
    return this.code;
  }

  list() {
    if (!this.opts.pub || !this.room) return;
    rooms.setRoom({ code: this.code, host: this.players[0].name, ships: this.opts.ships, n: this.players.length, max: MAX_PLAYERS, state: this.match ? 'playing' : 'lobby', mode: this.opts.mode || 'classic', teams: !!this.opts.teams });
  }

  connect(conn) {
    let pl = null;
    conn.onMessage = msg => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hello' && !pl) {
        if (msg.v !== NET_VERSION) { conn.send({ t: 'nope', why: 'That game is running a different version of Tidebreaker. Refresh the page and try again.' }); setTimeout(() => conn.close(), 300); return; }
        if (this.players.length >= MAX_PLAYERS) { conn.send({ t: 'nope', why: 'That game is full.' }); setTimeout(() => conn.close(), 300); return; }
        pl = { id: conn.id + ':' + Math.random().toString(36).slice(2, 6), name: cleanName(msg.name), cos: cleanCos(msg.cos), ship: this.quietestShip(), conn, pend: { u: 0, pl: 0 }, last: null };
        this.players.push(pl);
        if (this.match) this.dropIn(pl);
        else this.sendLobby();
        this.list();
        if (this.hooks.onPlayers) this.hooks.onPlayers(`${pl.name} joined`);
        return;
      }
      if (!pl) return;
      if (msg.t === 'pick' && !this.match) { this.pick(pl, msg.ship | 0); return; }
      if (msg.t === 'in' && this.match && pl.pirate) this.takeInput(pl, msg);
      if (msg.t === 'say' && this.match && pl.pirate) this.match.say(pl.pirate, msg.n | 0);
      if (msg.t === 'emote' && this.match && pl.pirate) this.match.emote(pl.pirate);
    };
    conn.onClose = () => {
      if (!pl) return;
      this.players = this.players.filter(x => x !== pl);
      if (pl.pirate) {
        // their pirate goes back to being a bot
        const p = pl.pirate;
        p.isBot = true; p.remote = null; p.netPos = null; p.brain = null;
        for (const k of ['fire', 'aim', 'alt', 'use', 'place', 'jump']) p.input[k] = false;
        p.input.mx = p.input.mz = 0;
        if (this.match && this.match.noBots) this.match.emptySeat(p);   // bots off: the seat just goes empty
        this.broadcast({ t: 'roster', id: p.id, name: p.name, cos: p.cosmetics, bot: true });
      }
      this.sendLobby();
      this.list();
      if (this.hooks.onPlayers) this.hooks.onPlayers(`${pl.name} left`);
    };
  }

  crewSize() { return C.layoutFor(this.opts.ships, this.opts.mode).crew; }
  humansOn(ship) { return this.players.filter(p => p.ship === ship).length; }
  quietestShip() {
    let best = 0;
    for (let s = 1; s < this.opts.ships; s++) if (this.humansOn(s) < this.humansOn(best)) best = s;
    return best;
  }
  pick(pl, ship) {
    if (ship < 0 || ship >= this.opts.ships || pl.ship === ship || this.humansOn(ship) >= this.crewSize()) return;
    pl.ship = ship; this.sendLobby();
  }
  setShips(n) {
    if (this.match || ![2, 4, 6].includes(n)) return;
    this.opts.ships = n;
    if (n === 6 && this.opts.mode === 'mega') this.opts.mode = 'classic';
    if (n === 2) this.opts.teams = false;
    // squeeze everyone onto ships that still exist and still have room
    for (const pl of this.players) pl.ship = -1;
    for (const pl of this.players) pl.ship = this.quietestShip();
    this.sendLobby(); this.list();
  }
  setPublic(pub) { this.opts.pub = pub; if (pub) this.list(); else rooms.setRoom(null); this.sendLobby(); }
  setBots(on) { if (this.match) return; this.opts.noBots = !on; this.sendLobby(); }
  setMode(mode) {
    if (this.match || !C.MODES.includes(mode)) return;
    this.opts.mode = mode;
    if (mode === 'mega' && this.opts.ships === 6) { this.setShips(4); return; }
    // mega ships carry more crew: re-seat so nobody is past the end of a crew
    for (const pl of this.players) pl.ship = -1;
    for (const pl of this.players) pl.ship = this.quietestShip();
    this.sendLobby(); this.list();
  }
  setTeams(on) { if (this.match) return; this.opts.teams = !!on && this.opts.ships >= 4; this.sendLobby(); this.list(); }

  lobbyState(forId) {
    return { t: 'lobby', code: this.code, ships: this.opts.ships, diff: this.opts.difficulty, pub: !!this.opts.pub, bots: !this.opts.noBots, mode: this.opts.mode || 'classic', teams: !!this.opts.teams, playing: !!this.match, players: this.players.map(p => ({ id: p.id, name: p.name, ship: p.ship, host: !!p.host, you: p.id === forId })) };
  }
  sendLobby() {
    for (const pl of this.players) if (pl.conn) pl.conn.send(this.lobbyState(pl.id));
    if (this.hooks.onLobby) this.hooks.onLobby(this.lobbyState('host'));
  }
  broadcast(msg) { for (const pl of this.players) if (pl.conn && pl.pirate !== undefined) pl.conn.send(msg); }

  // ---------- starting a match ----------
  start() {
    const n = this.opts.ships, crew = this.crewSize();
    const names = NAMES.filter(x => !this.players.some(p => p.name === x)).sort(() => Math.random() - 0.5);
    const roster = [], seat = new Map();
    for (let s = 0; s < n; s++) {
      const humans = this.players.filter(p => p.ship === s).slice(0, crew);
      for (let c = 0; c < crew; c++) {
        const id = s * crew + c, h = humans[c];
        if (h) { roster.push({ name: h.name, bot: false, primary: 'musket', cos: h.cos }); seat.set(h, id); }
        else roster.push({ name: names.pop() || 'Bilge', bot: true, primary: Math.random() < 0.5 ? 'musket' : 'blunderbuss' });
      }
    }
    // anyone who didn't fit (shouldn't happen) takes the first bot seat going
    for (const h of this.players) if (!seat.has(h)) { const id = roster.findIndex(r => r.bot); if (id >= 0) { roster[id] = { name: h.name, bot: false, primary: 'musket', cos: h.cos }; seat.set(h, id); } }
    this.roster = roster;
    const m = new Match({ ships: n, difficulty: this.opts.difficulty, warmup: C.WARMUP, noBots: !!this.opts.noBots, mode: this.opts.mode, teams: !!this.opts.teams, roster: roster.map((r, id) => ({ ...r, local: seat.get(this.players[0]) === id })) });
    for (const [pl, id] of seat) {
      pl.pirate = m.pirates[id];
      if (pl.conn) { pl.pirate.remote = pl.id; pl.pirate.isBot = false; pl.pend = { u: 0, pl: 0 }; pl.last = null; }
    }
    this.match = m; this.tick = 0; this.events = [];
    this.cache = new SnapCache(m);
    const snap = encodeSnap(m, this.cache, true);
    for (const pl of this.players) if (pl.conn) pl.conn.send({ t: 'start', ships: n, diff: this.opts.difficulty, mode: m.mode, teams: m.teams, code: this.code, roster, you: pl.pirate.id, snap });
    this.list();
    return m;
  }

  // someone joining a game that's already going takes over a bot
  dropIn(pl) {
    const m = this.match;
    const free = q => q.isBot && (!q.out || q.absent);
    const score = s => s.out ? -99 : m.pirates.filter(p => p.home === s && free(p)).length;
    const ships = m.ships.slice().sort((a, b) => score(b) - score(a));
    let p = null;
    for (const s of ships) { p = m.pirates.find(q => q.home === s && free(q)) || null; if (p) break; }
    if (!p) p = m.pirates.find(q => q.isBot) || null;
    if (!p) { pl.conn.send({ t: 'nope', why: 'That game is full.' }); return; }
    p.isBot = false; p.remote = pl.id; p.brain = null; p.name = pl.name; p.cosmetics = pl.cos;
    for (const k of ['fire', 'aim', 'alt', 'use', 'place', 'jump']) p.input[k] = false;
    p.input.mx = p.input.mz = 0;
    if (p.absent) m.fillSeat(p);
    pl.pirate = p; pl.ship = p.home.id; pl.pend = { u: 0, pl: 0 }; pl.last = null;
    this.roster[p.id] = { name: pl.name, bot: false, primary: p.primary, cos: pl.cos };
    pl.conn.send({ t: 'start', ships: this.opts.ships, diff: this.opts.difficulty, mode: m.mode, teams: m.teams, code: this.code, roster: this.roster, you: p.id, snap: encodeSnap(m, this.cache, true), late: true });
    this.broadcast({ t: 'roster', id: p.id, name: p.name, cos: p.cosmetics, bot: false });
    if (this.hooks.onRoster) this.hooks.onRoster(p.id);
  }

  takeInput(pl, i) {
    const p = pl.pirate, num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
    pl.last = i;
    if (num(i.u) !== pl.lastU) { if (pl.lastU !== undefined) pl.pend.u++; pl.lastU = num(i.u); }
    if (num(i.pl) !== pl.lastPl) { if (pl.lastPl !== undefined) pl.pend.pl++; pl.lastPl = num(i.pl); }
    if (num(i.bo) !== pl.lastBo) { if (pl.lastBo !== undefined) pl.pend.bo = (pl.pend.bo || 0) + 1; pl.lastBo = num(i.bo); }
    // where they've walked to (trusted: friends' games, no server to check it)
    if (!p.netPos) p.netPos = new THREE.Vector3();
    p.netPos.set(num(i.x, p.pos.x), num(i.yy, p.pos.y), num(i.z, p.pos.z));
    p.netVel.set(THREE.MathUtils.clamp(num(i.vx), -20, 20), THREE.MathUtils.clamp(num(i.vy), -30, 20), THREE.MathUtils.clamp(num(i.vz), -20, 20));
    p.netShip = num(i.s, -1); p.netTp = num(i.tp, -1); p.netGround = !!i.g;
  }

  // ---------- every game tick ----------
  beforeTick() {
    for (const pl of this.players) {
      const p = pl.pirate, i = pl.last;
      if (!pl.conn || !p || !p.remote) continue;
      if (!i) continue;
      const inp = p.input;
      inp.mx = Math.max(-1, Math.min(1, i.mx || 0)); inp.mz = Math.max(-1, Math.min(1, i.mz || 0));
      const f = i.f | 0;
      inp.fire = !!(f & 1); inp.jump = !!(f & 2); inp.aim = !!(f & 4); inp.alt = !!(f & 8); inp.sprint = !!(f & 16);
      p.crouch = !!(f & 32) && !p.manning && !p.inPC && !p.inNest;
      inp.use = pl.pend.u > 0; if (inp.use) pl.pend.u--;
      inp.place = pl.pend.pl > 0; if (inp.place) pl.pend.pl--;
      inp.bomb = (pl.pend.bo || 0) > 0; if (inp.bomb) pl.pend.bo--;
      if (p.manning) { if ((i.aq | 0) !== (pl.aq | 0) && i.am >= 1 && i.am <= C.AMMO.length) { pl.aq = i.aq | 0; inp.slot = i.am; } }
      else if (i.sl >= 1 && i.sl <= C.SLOTS.length && p.slot !== C.SLOTS[i.sl - 1]) inp.slot = i.sl;
      if (typeof i.y === 'number') inp.dyaw = wrapAngle(i.y - p.yaw);
      if (typeof i.pt === 'number') inp.dpitch = i.pt - p.pitch;
    }
  }

  afterTick() {
    const m = this.match;
    // little splashes from floating wreckage are made on each computer, so they don't need sending
    if (m.events.length) for (const e of packEvents(m.events.filter(e => !(e.type === 'splash' && !e.big)))) this.events.push(e);
    if (++this.tick % SEND_EVERY) return;
    const snap = encodeSnap(m, this.cache, false);
    const msg = { t: 's', snap, ev: this.events };
    this.events = [];
    for (const pl of this.players) if (pl.conn && pl.pirate) pl.conn.send(msg);
  }

  endMatch() { this.match = null; for (const pl of this.players) pl.pirate = null; this.list(); }

  close() {
    for (const pl of this.players) if (pl.conn) { pl.conn.send({ t: 'end', why: 'The host left the game.' }); }
    setTimeout(() => { try { this.room && this.room.close(); } catch (e) { /* gone */ } }, 200);
    rooms.setRoom(null);
  }
}

// ====================================================================== joining
export class ClientSession {
  /** hooks: { onLobby, onStart, onRoster, onEnd } */
  constructor(hooks) { this.role = 'client'; this.hooks = hooks; this.snaps = []; this.match = null; }

  async join(code, name, cos, onStage) {
    this.code = cleanRoomCode(code);
    const T = getTransport();
    this.conn = await T.join(this.code, onStage);
    this.conn.onMessage = msg => this.onMessage(msg);
    this.conn.onClose = () => { if (!this.closed && this.hooks.onEnd) this.hooks.onEnd(this.endWhy || 'Lost the connection to the host.'); this.closed = true; };
    this.conn.send({ t: 'hello', v: NET_VERSION, name, cos });
  }

  onMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'lobby') { this.lobby = msg; if (this.hooks.onLobby) this.hooks.onLobby(msg); }
    else if (msg.t === 'start') {
      this.snaps = [];
      const roster = (msg.roster || []).map((r, id) => ({ name: cleanName(r.name), bot: !!r.bot, primary: r.primary === 'blunderbuss' ? 'blunderbuss' : 'musket', cos: r.cos ? cleanCos(r.cos) : null, local: id === msg.you }));
      const m = new Match({ ships: [2, 4, 6].includes(msg.ships) ? msg.ships : 2, difficulty: msg.diff, mode: msg.mode, teams: !!msg.teams, roster });
      this.match = m; this.you = msg.you; this.sendT = 0; this.inSeq = { u: 0, pl: 0 }; this.wasUse = false; this.wasPlace = false;
      applySnap(m, msg.snap, msg.you);
      for (const s of m.ships) s.updateTransform(m.t);
      if (this.hooks.onStart) this.hooks.onStart(m, msg);
    }
    else if (msg.t === 's') { if (this.match) this.snaps.push(msg); }
    else if (msg.t === 'roster') {
      const p = this.match && this.match.pirates[msg.id];
      if (!p) return;
      p.name = cleanName(msg.name); p.cosmetics = cleanCos(msg.cos); p.isBot = !!msg.bot;
      if (this.hooks.onRoster) this.hooks.onRoster(p.id);
    }
    else if (msg.t === 'nope') { this.endWhy = msg.why; }
    else if (msg.t === 'end') { this.endWhy = msg.why; }
  }

  pick(ship) { this.conn.send({ t: 'pick', ship }); }

  // the client's version of a game tick: apply what the host sent, move ourselves, guess the rest
  step(dt) {
    const m = this.match, p = m.pirates[this.you];
    m.events.length = 0;
    // the host doesn't send reload times: start them from our own shots and count them down here,
    // so the gun boards fill up the way they do for the host
    if (p) for (const k in p.reload) if (p.reload[k] > 0) p.reload[k] = Math.max(0, p.reload[k] - dt);
    for (const s of this.snaps) {
      applySnap(m, s.snap, this.you);
      for (const e of unpackEvents(s.ev)) {
        if (p && e.id === this.you && m.state !== 'warmup') {
          const g = e.type === 'gunshot' ? e.gun : e.type === 'swing' ? 'cutlass' : e.type === 'hookShot' ? 'hook' : null;
          if (g && C.GUNS[g] && g in p.reload) p.reload[g] = C.GUNS[g].reload;
        }
        m.events.push(e);
        if (e.type === 'push' && e.id === this.you && e.v) { p.vel.add(e.v); p.onGround = false; }
        if ((e.type === 'impact' || e.type === 'kegBoom') && e.broken && e.broken.length && m.ships[e.ship]) m.spawnDebris(m.ships[e.ship], e.broken, e.pos, e.type === 'kegBoom' ? 1.6 : 1);
      }
    }
    this.snaps.length = 0;
    m.t += dt;
    if (m.state === 'play') m.time += dt;
    else if (m.state === 'countdown') m.countdown = Math.max(0, m.countdown - dt);
    else if (m.state === 'warmup') m.warmup = Math.max(0, m.warmup - dt);
    else m.overT += dt;
    for (const s of m.ships) {
      s.updateTransform(m.t);
      for (const c of s.cannons) { c.recoil = Math.max(0, c.recoil - dt * 3); c.reload = Math.max(0, c.reload - dt); }
      s.pcannon.cooldown = Math.max(0, s.pcannon.cooldown - dt);
      for (const g of s.masts) if (g.broken) g.fallT += dt;
      if (s.keg.state === 'lit') s.keg.fuse = Math.max(0, s.keg.fuse - dt);
      if (s.keg.state === 'carried' && s.keg.carrier) { const c = s.keg.carrier; s.keg.ship = c.ship; s.keg.pos.set(c.pos.x, c.pos.y + 0.9, c.pos.z); }
    }
    // ourselves: look and walk straight away, so it feels like playing offline
    const inp = p.input;
    if (p.alive) {
      if (p.manning) {
        const c = p.manning;
        c.yaw = THREE.MathUtils.clamp(c.yaw + inp.dyaw, -C.YAW_LIMIT, C.YAW_LIMIT);
        c.pitch = THREE.MathUtils.clamp(c.pitch + inp.dpitch, C.PITCH_MIN, C.PITCH_MAX);
        p.yaw = c.yaw; p.pitch = c.pitch;
      } else if (p.inPC) {
        const c = p.inPC;
        c.yaw = THREE.MathUtils.clamp(c.yaw + inp.dyaw, -C.PC_YAW_LIMIT, C.PC_YAW_LIMIT);
        c.pitch = THREE.MathUtils.clamp(c.pitch + inp.dpitch, C.PC_PITCH_MIN, C.PC_PITCH_MAX);
        p.yaw = c.yaw; p.pitch = c.pitch;
      } else {
        p.yaw += inp.dyaw;
        p.pitch = THREE.MathUtils.clamp(p.pitch + inp.dpitch, -1.45, 1.45);
      }
      // on a cannon the number keys pick its ammo instead of a weapon
      if (p.manning) { if (inp.slot >= 1 && inp.slot <= C.AMMO.length) { this.wantAmmo = inp.slot; this.ammoSeq = (this.ammoSeq || 0) + 1; p.manning.ammo = C.AMMO[inp.slot - 1]; } }
      else {
        if (inp.slot >= 1 && inp.slot <= C.SLOTS.length) p.slot = C.SLOTS[inp.slot - 1];
        if (inp.slot) this.wantSlot = inp.slot;
      }
      inp.slot = 0;
      if (!p.manning && !p.inPC && !p.flying && !p.inNest && !p.zipping) m.movePirate(p, dt, m.state === 'countdown' || m.state === 'over');
      if (p.flying) { p.flyVel.y -= C.GRAVITY_BALL * dt; p.flyPos.addScaledVector(p.flyVel, dt); }
    } else p.respawnT = Math.max(0, p.respawnT - dt);
    inp.dyaw = 0; inp.dpitch = 0;
    if (inp.use && !this.wasUse) this.inSeq.u++;
    if (inp.place && !this.wasPlace) this.inSeq.pl++;
    if (inp.bomb && !this.wasBomb) this.inSeq.bo = (this.inSeq.bo || 0) + 1;
    this.wasBomb = inp.bomb;
    this.wasUse = inp.use; this.wasPlace = inp.place;
    // everyone else: glide to where the host last saw them
    const k = 1 - Math.exp(-dt * 14);
    for (const q of m.pirates) {
      if (q === p || !q.alive) continue;
      if (q.flying) { q.flyVel.y -= C.GRAVITY_BALL * dt; q.flyPos.addScaledVector(q.flyVel, dt); continue; }
      if (q.netPos) { q.pos.lerp(q.netPos, k); q.yaw += wrapAngle(q.netYaw - q.yaw) * k; }
      if (q.onGround && Math.hypot(q.vel.x, q.vel.z) > 0.5) q.walkPhase += dt * 9;
    }
    for (const b of m.balls) {
      if (b.under >= 0) { b.vel.multiplyScalar(Math.pow(0.04, dt)); b.under += dt; }
      else { b.vel.y -= C.GRAVITY_BALL * dt; if (b.pos.y < waveHeight(b.pos.x, b.pos.z, m.t)) b.under = 0; }
      b.pos.addScaledVector(b.vel, dt);
    }
    m.updateDebris(dt);
    // send our input 30 times a second
    this.sendT += dt;
    if (this.sendT >= 1 / 30) {
      this.sendT = 0;
      const r = v => Math.round(v * 1000) / 1000;
      this.conn.send({ t: 'in', mx: inp.mx, mz: inp.mz, f: (inp.fire ? 1 : 0) | (inp.jump ? 2 : 0) | (inp.aim ? 4 : 0) | (inp.alt ? 8 : 0) | (inp.sprint ? 16 : 0) | (p.crouch ? 32 : 0),
        y: r(p.yaw), pt: r(p.pitch), x: r(p.pos.x), yy: r(p.pos.y), z: r(p.pos.z), vx: r(p.vel.x), vy: r(p.vel.y), vz: r(p.vel.z), g: p.onGround ? 1 : 0,
        s: p.ship.id, tp: p.tp, u: this.inSeq.u, pl: this.inSeq.pl, bo: this.inSeq.bo || 0, sl: this.wantSlot || 0, am: this.wantAmmo || 0, aq: this.ammoSeq || 0 });
    }
  }

  say(n) { try { this.conn.send({ t: 'say', n }); } catch (e) { /* gone */ } }
  emote() { try { this.conn.send({ t: 'emote' }); } catch (e) { /* gone */ } }
  close() { this.closed = true; try { this.conn && this.conn.close(); } catch (e) { /* gone */ } }
}
