// Packing a match into snapshots (on the host) and unpacking them (on everyone else).
// The host runs the real match. 15 times a second it sends what changed: pirates, cannons,
// kegs, gear, cannonballs, and only the ship blocks whose health changed since last time.
// Players who join get one full snapshot first.
import * as THREE from 'three';
import * as C from '../config.js';

const KEG_STATES = ['stored', 'placed', 'carried', 'lit', 'gone'];
const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;

function toB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
function fromB64(str, into) { const s = atob(str); for (let i = 0; i < s.length && i < into.length; i++) into[i] = s.charCodeAt(i); }

// ------------------------------------------------------------------ host side

export class SnapCache {
  constructor(m) { this.ships = m.ships.map(s => ({ hp: s.grid.hp.slice(), pv: s.plankVersion })); }
}

export function encodeSnap(m, cache, full = false) {
  const out = { t: r2(m.t), tm: r2(m.time), st: m.state, cd: r2(m.countdown), wu: r2(m.warmup || 0), wx: [m.weather.kind, r2(m.weather.amount), r2(m.night)], ot: r2(m.overT), w: m.winner ? m.winner.id : -1, why: m.why || '', sh: [], pi: [], b: [], rp: [] };
  m.ships.forEach((s, i) => {
    const g = s.grid, c = cache.ships[i];
    const o = { h: r3(s.health), o: s.out ? 1 : 0, sk: r3(s.sink), l: r3(s.list) };
    if (s.out) o.why = s.why;
    if (full) o.hp = toB64(g.hp);
    else {
      const d = [];
      for (const n of g.cells) if (g.hp[n] !== c.hp[n]) { d.push(n, g.hp[n]); c.hp[n] = g.hp[n]; }
      if (d.length) o.hd = d;
    }
    if (full || s.plankVersion !== c.pv) {
      o.pk = []; o.pv = s.plankVersion;
      for (const pk of s.planks) o.pk.push(r3(pk.c.x), r3(pk.c.y), r3(pk.c.z), r3(pk.q.x), r3(pk.q.y), r3(pk.q.z), r3(pk.q.w));
      if (!full) c.pv = s.plankVersion;
    }
    o.g = s.gear.map(x => x.broken ? -1 : Math.max(0, Math.round(x.hp)));
    o.bs = s.barrels.map(b => b.stock);
    o.c = []; for (const cn of s.cannons) o.c.push(r3(cn.yaw), r3(cn.pitch), r2(cn.reload), cn.manner ? cn.manner.id : -1, C.AMMO.indexOf(cn.ammo || 'round'));
    const pc = s.pcannon;
    o.pc = [r3(pc.yaw), r3(pc.pitch), r2(pc.cooldown), pc.occupant ? pc.occupant.id : -1];
    const k = s.keg;
    o.k = [KEG_STATES.indexOf(k.state), k.ship.id, r3(k.pos.x), r3(k.pos.y), r3(k.pos.z), r2(k.fuse), k.carrier ? k.carrier.id : -1];
    out.sh.push(o);
  });
  for (const p of m.pirates) {
    const f = (p.alive ? 1 : 0) | (p.out ? 2 : 0) | (p.flying ? 4 : 0) | (p.onGround ? 8 : 0) | (p.isBot ? 16 : 0) | (p.slot === 'secondary' ? 32 : 0) | (p.primary === 'blunderbuss' ? 64 : 0) | (p.input.aim ? 128 : 0) | (p.crouch ? 256 : 0);
    const st = p.stats;
    out.pi.push([f, p.ship.id, r3(p.pos.x), r3(p.pos.y), r3(p.pos.z), r3(p.yaw), r3(p.pitch), Math.round(p.health), p.planks,
      p.manning ? p.manning.n : -1, p.inPC ? p.inPC.ship.id : -1, p.inNest ? 1 : 0, r2(p.respawnT), r2(p.defuseT), p.tp,
      r2(p.flyPos.x), r2(p.flyPos.y), r2(p.flyPos.z), r2(p.flyVel.x), r2(p.flyVel.y), r2(p.flyVel.z),
      p.keg ? p.keg.home.id : -1, r2(p.vel.x), r2(p.vel.z),
      st.knockouts, st.hits, st.planks, st.kegs, st.blocks, st.shots, st.downs, p.downBy ? p.downBy.id : -1,
      Math.max(0, C.SLOTS.indexOf(p.slot)), p.hooks, p.zip ? 1 : 0, st.nestKOs, st.slashKOs, st.zips, p.bombs]);
  }
  out.bm = []; for (const b of m.bombs) out.bm.push(b.id, r2(b.pos.x), r2(b.pos.y), r2(b.pos.z), r2(b.fuse), b.ship ? 1 : 0);
  for (const b of m.balls) out.b.push(r2(b.pos.x), r2(b.pos.y), r2(b.pos.z), r2(b.vel.x), r2(b.vel.y), r2(b.vel.z), b.under >= 0 ? r2(b.under) : -1, C.AMMO.indexOf(b.kind || 'round'));
  // ziplines: id, then each end as ship, local x/y/z, the spot you step off at
  for (const r of m.ropes || []) {
    const e = x => [x.ship.id, r3(x.local.x), r3(x.local.y), r3(x.local.z), r3(x.stand.x), r3(x.stand.y), r3(x.stand.z)];
    out.rp.push([r.id, ...e(r.a), ...e(r.b)]);
  }
  return out;
}

// events go over the wire as plain objects: vectors become {x,y,z}, pirates/ships are already ids
export function packEvents(list) {
  return list.map(e => {
    const o = {};
    for (const k in e) {
      const v = e[k];
      if (v && v.isVector3) o[k] = { x: r2(v.x), y: r2(v.y), z: r2(v.z) };
      else if (k === 'broken') o[k] = v.map(b => ({ type: b.type, pos: { x: r2(b.pos.x), y: r2(b.pos.y), z: r2(b.pos.z) } }));
      else o[k] = v;
    }
    return o;
  });
}

// ------------------------------------------------------------------ everyone else

const isVec = v => v && typeof v === 'object' && typeof v.x === 'number' && typeof v.y === 'number' && typeof v.z === 'number' && Object.keys(v).length === 3;
export function unpackEvents(list) {
  return (list || []).map(e => {
    const o = {};
    for (const k in e) {
      const v = e[k];
      if (isVec(v)) o[k] = new THREE.Vector3(v.x, v.y, v.z);
      else if (k === 'broken' && Array.isArray(v)) o[k] = v.map(b => ({ type: b.type, pos: new THREE.Vector3(b.pos.x, b.pos.y, b.pos.z) }));
      else o[k] = v;
    }
    return o;
  });
}

// apply a snapshot to the local copy of the match. localId's own position is left alone
// (that player moves themselves) unless the host moved them.
export function applySnap(m, snap, localId) {
  if (Math.abs(snap.t - m.t) > 0.25) m.t = snap.t;
  m.time = snap.tm; m.state = snap.st; m.countdown = snap.cd; m.warmup = snap.wu || 0;
  if (snap.wx) { m.weather.kind = snap.wx[0]; m.weather.amount = snap.wx[1]; m.night = snap.wx[2]; } m.overT = snap.ot;
  m.winner = snap.w >= 0 ? m.ships[snap.w] : null; m.why = snap.why;
  snap.sh.forEach((o, i) => {
    const s = m.ships[i], g = s.grid;
    s.health = o.h; s.out = !!o.o; s.sink = o.sk; s.list = o.l; if (o.why) s.why = o.why;
    if (o.hp) { fromB64(o.hp, g.hp); g.version++; }
    if (o.hd) { for (let n = 0; n < o.hd.length; n += 2) g.hp[o.hd[n]] = o.hd[n + 1]; g.version++; }
    if (o.pk) {
      s.planks = [];
      for (let n = 0; n < o.pk.length; n += 7) s.planks.push({ c: new THREE.Vector3(o.pk[n], o.pk[n + 1], o.pk[n + 2]), q: new THREE.Quaternion(o.pk[n + 3], o.pk[n + 4], o.pk[n + 5], o.pk[n + 6]) });
      s.plankVersion = o.pv;
    }
    o.g.forEach((hp, n) => { const x = s.gear[n]; if (!x) return; x.broken = hp < 0; x.hp = Math.max(0, hp); });
    if (o.bs) o.bs.forEach((v, n) => { if (s.barrels[n]) s.barrels[n].stock = v; });
    s.cannons.forEach((cn, n) => {
      const j = n * 5, manner = o.c[j + 3] >= 0 ? m.pirates[o.c[j + 3]] : null;
      if (o.c[j + 2] > cn.reload + 1) cn.recoil = 1;
      cn.reload = o.c[j + 2];
      if (cn.manner && cn.manner.manning === cn && cn.manner !== manner) cn.manner.manning = null;
      cn.manner = manner;
      if (!(manner && manner.id === localId)) { cn.yaw = o.c[j]; cn.pitch = o.c[j + 1]; }
      cn.ammo = C.AMMO[o.c[j + 4]] || 'round';
    });
    const pc = s.pcannon, occ = o.pc[3] >= 0 ? m.pirates[o.pc[3]] : null;
    if (!(occ && occ.id === localId)) { pc.yaw = o.pc[0]; pc.pitch = o.pc[1]; }
    pc.cooldown = o.pc[2]; pc.occupant = occ;
    const k = s.keg;
    k.state = KEG_STATES[o.k[0]]; k.ship = m.ships[o.k[1]]; k.pos.set(o.k[2], o.k[3], o.k[4]); k.fuse = o.k[5];
    k.carrier = o.k[6] >= 0 ? m.pirates[o.k[6]] : null;
  });
  snap.pi.forEach((a, id) => {
    const p = m.pirates[id];
    const f = a[0], ship = m.ships[a[1]];
    const wasAlive = p.alive, wasShip = p.ship, wasTp = p.tp, wasMan = p.manning, wasPC = p.inPC, wasNest = p.inNest, wasFly = p.flying;
    p.alive = !!(f & 1); p.out = !!(f & 2); p.flying = !!(f & 4); p.isBot = !!(f & 16);
    p.slot = a[32] != null ? C.SLOTS[a[32]] || 'primary' : (f & 32 ? 'secondary' : 'primary'); p.hooks = a[33] ?? p.hooks; p.zipping = !!a[34]; p.primary = f & 64 ? 'blunderbuss' : 'musket'; p.input.aim = id === localId ? p.input.aim : !!(f & 128);
    if (id !== localId) p.crouch = !!(f & 256);
    p.health = a[7]; p.planks = a[8];
    p.ship = ship;
    p.manning = a[9] >= 0 ? ship.cannons[a[9]] : null;
    p.inPC = a[10] >= 0 ? m.ships[a[10]].pcannon : null;
    p.inNest = a[11] ? ship.masts[0] : null;
    p.respawnT = a[12]; p.defuseT = a[13]; p.tp = a[14];
    p.flyPos.set(a[15], a[16], a[17]); p.flyVel.set(a[18], a[19], a[20]);
    p.keg = a[21] >= 0 ? m.ships[a[21]].keg : null;
    const st = p.stats; [st.knockouts, st.hits, st.planks, st.kegs, st.blocks, st.shots, st.downs] = a.slice(24, 31);
    if (a.length > 35) [st.nestKOs, st.slashKOs, st.zips] = a.slice(35, 38);
    if (a.length > 38) p.bombs = a[38];
    p.downBy = a[31] >= 0 ? m.pirates[a[31]] : null;
    const hostPos = new THREE.Vector3(a[2], a[3], a[4]);
    if (id === localId) {
      // we steer ourselves while walking about; the host decides everything else
      const free = p.alive && !p.manning && !p.inPC && !p.flying && !p.inNest && !p.zipping;
      const jumped = !wasAlive || wasShip !== ship || wasTp !== p.tp || wasFly;
      if (!free || jumped) p.pos.copy(hostPos);
      if (jumped || (p.manning && !wasMan) || (p.inPC && !wasPC) || (p.inNest && !wasNest)) { p.yaw = a[5]; p.pitch = a[6]; p.vel.set(0, 0, 0); }
      if (!p.alive) p.vel.set(0, 0, 0);
    } else {
      // everyone else glides towards where the host says they are
      p.netPos = hostPos; p.netYaw = a[5]; p.pitch = a[6];
      p.vel.set(a[22], 0, a[23]); p.onGround = !!(f & 8);
      if (!wasAlive || wasShip !== ship || wasTp !== p.tp || !p.alive) { p.pos.copy(hostPos); p.yaw = a[5]; }
    }
  });
  if (snap.rp) {
    const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    const old = new Map((m.ropes || []).map(r => [r.id, r]));
    m.ropes = snap.rp.map(a => old.get(a[0]) || {
      id: a[0],
      a: { ship: m.ships[a[1]], local: V3(a[2], a[3], a[4]), stand: V3(a[5], a[6], a[7]), n: -1 },
      b: { ship: m.ships[a[8]], local: V3(a[9], a[10], a[11]), stand: V3(a[12], a[13], a[14]), n: -1 },
    });
  }
  m.balls = [];
  m.bombs = [];
  if (snap.bm) for (let n = 0; n < snap.bm.length; n += 6) m.bombs.push({ id: snap.bm[n], pos: new THREE.Vector3(snap.bm[n + 1], snap.bm[n + 2], snap.bm[n + 3]), fuse: snap.bm[n + 4], landed: !!snap.bm[n + 5] });
  for (let n = 0; n < snap.b.length; n += 8) {
    const b = snap.b;
    m.balls.push({ pos: new THREE.Vector3(b[n], b[n + 1], b[n + 2]), vel: new THREE.Vector3(b[n + 3], b[n + 4], b[n + 5]), under: b[n + 6], kind: C.AMMO[b[n + 7]] || 'round' });
  }
}
