// Computer pirates. They fill every crew spot that isn't a real player.
// Each ship's bots share out jobs (cannons, planks, raids, defence) and walk
// there across whatever is left of the decks and the hold.
import * as THREE from 'three';
import * as C from './config.js';
import { HULL, DECK, RAIL, TRIM } from './shipgrid.js';
import { waveHeight } from './waves.js';

const { CELL, DECK_J } = C;
const V = () => new THREE.Vector3();

// ---------------- navigation (3D: decks, hold, stairs) ----------------
const navCache = new WeakMap();
function gearKey(ship) { return ship.gear.map(g => g.broken ? 1 : 0).join('') + ship.keg.state[0]; }

function nav(ship) {
  const key = ship.grid.version + ':' + gearKey(ship);
  let c = navCache.get(ship);
  if (c && c.key === key) return c;
  const g = ship.grid;
  const ok = new Uint8Array(g.nx * g.ny * g.nz);
  for (let j = 0; j < g.ny - 1; j++) for (let k = 0; k < g.nz; k++) for (let i = 0; i < g.nx; i++) {
    if (!g.standable(i, j, k)) continue;
    const x = g.colX(i), z = g.colZ(k), y = (j + 1) * CELL;
    let blocked = false;
    for (const o of ship.gear) {
      if (o.broken || o.r === 0) continue;
      if (o.kind !== 'mast' && Math.abs(o.pos.y - y) > 0.3) continue;
      if (Math.hypot(x - o.pos.x, z - o.pos.z) < o.r + 0.3) { blocked = true; break; }
    }
    if (!blocked) ok[g.idx(i, j, k)] = 1;
  }
  c = { key, ok };
  navCache.set(ship, c);
  return c;
}

function nodeAt(ship, pos) {
  const g = ship.grid, { ok } = nav(ship);
  const [i, j0, k] = g.toCell(pos.x, pos.y - 0.1, pos.z);
  let best = -1, bd = 99;
  for (let dj = -1; dj <= 1; dj++) for (let di = -2; di <= 2; di++) for (let dk = -2; dk <= 2; dk++) {
    const ii = i + di, jj = j0 + dj, kk = k + dk;
    if (!g.inGrid(ii, jj, kk) || !ok[g.idx(ii, jj, kk)]) continue;
    const d = Math.abs(di) + Math.abs(dk) + Math.abs(dj) * 2;
    if (d < bd) { bd = d; best = g.idx(ii, jj, kk); }
  }
  return best;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
// breadth-first search to the first node where goal(i,j,k) is true
function findPath(ship, from, goal, maxNodes = 6000) {
  const g = ship.grid, { ok } = nav(ship);
  const start = nodeAt(ship, from);
  if (start < 0) return null;
  const prev = new Map([[start, start]]);
  const q = [start];
  let head = 0, found = -1;
  while (head < q.length && head < maxNodes) {
    const cur = q[head++];
    const [i, j, k] = g.ijk(cur);
    if (goal(i, j, k)) { found = cur; break; }
    for (const [di, dk] of DIRS) {
      // walk level, step up one block, or drop down off a ledge (up to four blocks, e.g. off the quarterdeck)
      for (const dj of [0, 1, -1, -2, -3, -4]) {
        const ni = i + di, nj = j + dj, nk = k + dk;
        if (!g.inGrid(ni, nj, nk)) continue;
        const n = g.idx(ni, nj, nk);
        if (!ok[n] || prev.has(n)) continue;
        if (di && dk && (!ok[g.idx(i + di, j, k)] || !ok[g.idx(i, j, k + dk)])) continue;
        // climbing up a block needs headroom where we start
        if (dj === 1 && g.solid(i, j + 5, k)) continue;
        prev.set(n, cur); q.push(n);
        break;
      }
    }
  }
  if (found < 0) return null;
  const path = [];
  for (let n = found; n !== start; n = prev.get(n)) path.push(n);
  path.reverse();
  return path;
}

// ---------------- ballistics ----------------
function solveArc(from, to, v, g, high = false) {
  const d = V().subVectors(to, from);
  const x = Math.hypot(d.x, d.z), y = d.y;
  const disc = v ** 4 - g * (g * x * x + 2 * y * v * v);
  if (disc < 0) return null;
  const pitch = Math.atan((v * v + (high ? 1 : -1) * Math.sqrt(disc)) / (g * x));
  return V().set(d.x / x * Math.cos(pitch), Math.sin(pitch), d.z / x * Math.cos(pitch));
}

const pc0Ready = pc => !pc.broken && !pc.occupant && pc.cooldown <= 0;

// ---------------- brains ----------------
class Brain {
  constructor() { this.role = 'guard'; this.job = null; this.path = null; this.pathT = 0; this.stuckT = 0; this.last = V(); this.aim = null; this.hold = 0; this.useCool = 0; this.target = null; this.seeT = 0; this.raidShip = null; this.ban = {}; this.failT = 0; this.idleT = 0; }
  banned(role, t) { return (this.ban[role] || 0) > t; }
  set(role, job = null) {
    if (role !== this.role || job !== this.job) { this.path = null; this.aim = null; this.hold = 0; }
    this.role = role; this.job = job;
  }
}

export class BotDirector {
  constructor(match) { this.match = match; this.planT = 0; }

  update(dt) {
    const m = this.match;
    this.planT -= dt;
    if (this.planT <= 0) { this.planT = 0.8; for (const s of m.ships) if (!s.out) this.plan(s); }
    const diff = C.DIFFICULTY[m.difficulty] || C.DIFFICULTY.normal;
    for (const p of m.pirates) {
      if (!p.isBot || p.absent) continue;
      const inp = p.input;
      inp.mx = inp.mz = 0; inp.jump = inp.fire = inp.use = inp.alt = inp.place = inp.aim = inp.bomb = false;
      if (!p.alive || (m.state !== 'play' && m.state !== 'warmup') || p.flying) { if (p.brain) p.brain.path = null; continue; }
      const br = p.brain || (p.brain = new Brain());
      br.useCool -= dt;
      if (p.zip || p.zipping) continue;                 // riding a rope: nothing to do till the other end
      if (!p.manning && !p.inPC && !p.keg && this.cutRope(p, br, dt)) continue;
      // shoot back at anyone close who's an enemy, unless busy on a gun or carrying the keg
      // only snipers stay up the mast
      if (p.inNest && br.role !== 'snipe') { this.press(p, br); continue; }
      if (!p.manning && !p.inPC && !p.keg && br.role !== 'defuse') {
        const range = (p.inNest ? 95 : br.role === 'guard' || br.role === 'board' ? 60 : 14) * Math.max(0.3, m.visibility());
        if (this.shootIfSeen(p, br, dt, diff, range)) continue;
      }
      switch (br.role) {
        case 'gun': this.gunner(p, br, dt, diff); break;
        case 'repair': this.repairer(p, br, dt); break;
        case 'raid': this.raider(p, br, dt, diff); break;
        case 'defuse': this.defuser(p, br, dt); break;
        case 'board': this.boarder(p, br, dt, diff); break;
        case 'snipe': this.sniper(p, br, dt); break;
        case 'zip': this.zipper(p, br, dt); break;
        default: this.guard(p, br, dt, diff);
      }
      this.watchdog(p, br, dt);
    }
  }

  // a bot that can't get to its job (no way there, or stood still for a while without doing it)
  // gives that job up for a bit and the next plan hands it something else
  watchdog(p, br, dt) {
    const m = this.match;
    const moved = br.wd ? br.wd.distanceTo(p.pos) > 0.01 : true;
    (br.wd ||= V()).copy(p.pos);
    const busy = p.manning || p.inPC || p.inNest || p.flying || br.role === 'guard' || br.role === 'defuse' || br.target || m.time - (br.placingAt ?? -9) < 0.6;
    br.idleT = !moved && !busy ? br.idleT + dt : 0;
    if (br.noPath && br.role !== 'guard') br.failT += dt; else br.failT = 0;
    if ((br.idleT > 6 || br.failT > 4) && (br.role === 'gun' || br.role === 'repair' || br.role === 'snipe') && !p.keg) {
      br.ban[br.role] = m.time + 12;
      if (br.role === 'gun' && br.job) br.ban['gun' + br.job.n] = m.time + 25;
      br.idleT = br.failT = 0; br.noPath = false;
      br.set('guard');
    }
  }

  // share out jobs on one ship
  plan(s) {
    const m = this.match;
    const diff = C.DIFFICULTY[m.difficulty] || C.DIFFICULTY.normal;
    const crew = m.pirates.filter(p => p.home === s && p.alive);
    const bots = crew.filter(p => p.isBot && !p.flying);
    for (const p of bots) p.brain = p.brain || new Brain();
    // bots stranded on another ship board it
    const away = bots.filter(p => p.ship !== s);
    for (const p of away) if (!(p.keg && p.brain.role === 'raid')) p.brain.set('board');
    let home = bots.filter(p => p.ship === s);
    // a lit keg on our ship: nearest bot drops everything
    const lit = m.ships.map(x => x.keg).find(k => k.state === 'lit' && k.ship === s);
    if (lit) {
      home.sort((a, b) => a.pos.distanceTo(lit.pos) - b.pos.distanceTo(lit.pos));
      const d = home.shift();
      if (d) { if (d.manning || d.inPC) m.leave(d); d.brain.set('defuse', lit); }
    }
    // raiders keep going once they've started
    const raiders = home.filter(p => p.brain.role === 'raid' && (p.keg || p.inPC));
    home = home.filter(p => !raiders.includes(p));
    const guns = s.cannons.filter(c => !c.broken && !(c.manner && !c.manner.isBot));
    let nGun = home.length >= 3 ? Math.min(guns.length, home.length - 1) : Math.min(guns.length, 1);
    if (home.length <= 1 && guns.length) nGun = 1;
    const taken = new Set();
    home.sort((a, b) => (b.manning ? 1 : 0) - (a.manning ? 1 : 0));
    const rest = [];
    const now = m.time;
    for (const p of home) {
      if (taken.size < nGun && !p.brain.banned('gun', now)) {
        let c = p.brain.role === 'gun' && guns.includes(p.brain.job) && !taken.has(p.brain.job) ? p.brain.job : null;
        if (!c) c = guns.filter(x => !taken.has(x) && !p.brain.banned('gun' + x.n, now)).sort((a, b) => a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos))[0];
        if (c) { taken.add(c); p.brain.set('gun', c); continue; }
      }
      rest.push(p);
    }
    const holes = s.health < 0.97 && s.barrels.some(b => !b.broken && b.stock > 0);
    const kegReady = s.keg.state === 'stored' || (s.keg.state === 'placed' && s.keg.ship === s);
    const pcReady = !s.pcannon.broken && s.pcannon.cooldown < 3;
    let raidSent = raiders.length > 0;
    let assaultSent = home.some(p => p.brain.role === 'raid' && p.brain.assault && p.ship === s);
    // one musket bot climbs the crow's nest to snipe, if there are hands to spare
    const nest = s.masts.find(mm => mm.nestY && !mm.broken);
    let sniper = rest.find(p => p.brain.role === 'snipe' && !p.brain.banned('snipe', now));
    if (!nest) sniper = null;
    else if (!sniper && rest.length >= 2) sniper = rest.find(p => p.primary === 'musket' && p.brain.role !== 'raid' && !p.brain.banned('snipe', now));
    if (sniper) { sniper.brain.set('snipe', nest); rest.splice(rest.indexOf(sniper), 1); }
    for (const p of rest) {
      if (!raidSent && kegReady && pcReady && m.time > 25 && Math.random() < diff.raid * 0.5) {
        raidSent = true;
        const targets = m.ships.filter(x => !m.friends(x, s) && !x.out);
        p.brain.raidShip = targets.sort((a, b) => b.health - a.health)[0] || null;
        if (p.brain.raidShip) { p.brain.assault = false; p.brain.set('raid'); continue; }
      }
      if (holes && p.brain.role !== 'raid' && !p.brain.banned('repair', now)) { p.brain.set('repair'); continue; }
      if (p.brain.role === 'raid' && (kegReady || p.brain.assault)) continue;
      if (p.brain.role === 'zip') continue;
      // now and then a spare hand shoots a grappling hook across and zips over to fight on their deck
      if (p.hooks > 0 && m.state === 'play' && !m.endless && m.time > 40 && now > (s.botZipAt ?? 0) && !p.brain.banned('zip', now) && Math.random() < 0.25) {
        s.botZipAt = now + 50 + Math.random() * 50;
        const targets = m.ships.filter(x => !m.friends(x, s) && !x.out);
        p.brain.zipShip = targets.sort((a, b) => a.pos.distanceTo(s.pos) - b.pos.distanceTo(s.pos))[0] || null;
        if (p.brain.zipShip) { p.brain.zipTries = 0; p.brain.zipT = 0; p.brain.set('zip'); continue; }
      }
      // no cannons left to man and nothing to patch: fly across and fight on their deck instead of standing about
      if (!guns.length && pcReady && !assaultSent && m.time > 15) {
        const targets = m.ships.filter(x => !m.friends(x, s) && !x.out);
        p.brain.raidShip = targets.sort((a, b) => a.health - b.health)[0] || null;
        if (p.brain.raidShip) { assaultSent = true; p.brain.assault = true; p.brain.set('raid'); continue; }
      }
      p.brain.assault = false; p.brain.set('guard');
    }
  }

  // ---------- grappling hook ----------
  // shoot a hook at the nearest enemy ship from the open deck, then ride the rope across
  zipper(p, br, dt) {
    const m = this.match, s = p.ship, ens = br.zipShip;
    br.zipT += dt;
    const giveUp = () => { br.ban.zip = m.time + 60; br.set('guard'); };
    if (!ens || ens.out || p.ship !== p.home || br.zipT > 25) return giveUp();
    // our rope already up? walk onto its end here and press E
    const rope = m.ropes.find(r => r.owner === p.id && r.b.ship === s);
    if (rope) {
      const d = Math.hypot(rope.b.stand.x - p.pos.x, rope.b.stand.z - p.pos.z);
      if (d > 1.2) { const g = s.grid; this.goTo(p, br, dt, (i, j, k) => Math.hypot(g.colX(i) - rope.b.stand.x, g.colZ(k) - rope.b.stand.z) < 1, 'ropeEnd' + rope.id); }
      else this.press(p, br);
      return;
    }
    if (p.hooks <= 0 || br.zipTries >= 2) return giveUp();
    // get up onto the top deck on the side facing them
    const g = s.grid, side = s.toLocal(ens.pos, V()).z > 0 ? 1 : -1;
    const onTop = p.pos.y >= (C.DECK_J + 1) * C.CELL - 0.1 && p.pos.z * side > 0.5;
    if (!onTop) { this.goTo(p, br, dt, (i, j, k) => j === C.DECK_J && (g.colZ(k)) * side > 1 && Math.abs(g.colX(i)) < g.nx * C.CELL * 0.3, 'zipSpot' + side); return; }
    // aim at the middle of their deck, on the near side
    const nearSide = ens.toLocal(s.pos, V()).z > 0 ? 1 : -1;
    const tgt = ens.toWorld(V().set(0, (C.DECK_J + 1) * C.CELL + 0.3, nearSide * ens.grid.nz * C.CELL * 0.2));
    const eye = m.eyeWorld(p), dl = s.dirToLocal(V().subVectors(tgt, eye).normalize());
    const yaw = Math.atan2(dl.x, dl.z), pitch = Math.asin(THREE.MathUtils.clamp(dl.y, -1, 1));
    this.face(p, yaw, dt, 6);
    p.pitch += THREE.MathUtils.clamp(pitch - p.pitch, -dt * 3, dt * 3);
    if (p.slot !== 'hook') { p.input.slot = 4; return; }
    let dy = yaw - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    if (Math.abs(dy) < 0.04 && Math.abs(pitch - p.pitch) < 0.04 && p.reload.hook <= 0) { p.input.fire = true; br.zipTries++; }
  }

  // an enemy rope ends near us: draw the cutlass and cut it
  cutRope(p, br, dt) {
    const m = this.match;
    for (const r of m.ropes) {
      const owner = m.pirates[r.owner];
      if (owner && m.friends(owner, p)) continue;
      for (const e of [r.a, r.b]) {
        if (e.ship !== p.ship) continue;
        const d = Math.hypot(e.stand.x - p.pos.x, e.stand.z - p.pos.z);
        if (d > 7 || Math.abs(e.stand.y - p.pos.y) > 1.6) continue;
        if (d > C.ROPE_CUT_RANGE - 0.6) {
          const g = p.ship.grid;
          this.goTo(p, br, dt, (i, j, k) => Math.hypot(g.colX(i) - e.stand.x, g.colZ(k) - e.stand.z) < 1.2, 'cut' + r.id);
          return true;
        }
        if (p.slot !== 'cutlass') { p.input.slot = 3; return true; }
        this.face(p, Math.atan2(e.stand.x - p.pos.x, e.stand.z - p.pos.z), dt, 9);
        p.input.fire = true;
        return true;
      }
    }
    return false;
  }

  // ---------- moving ----------
  goTo(p, br, dt, goal, key) {
    br.pathT -= dt;
    if (!br.path || br.pathT <= 0 || br.pathKey !== key) {
      const found = findPath(p.ship, p.pos, goal);
      br.noPath = !found; br.path = found || [];
      br.pathT = 1.6; br.pathKey = key;
    }
    return this.walk(p, br, dt);
  }

  walk(p, br, dt) {
    if (!br.path) return false;
    if (!br.path.length) return true;
    const g = p.ship.grid;
    const [i, j, k] = g.ijk(br.path[0]);
    const tx = g.colX(i), tz = g.colZ(k);
    const dx = tx - p.pos.x, dz = tz - p.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.25 && Math.abs((j + 1) * CELL - p.pos.y) < 0.7) { br.path.shift(); return !br.path.length; }
    this.face(p, Math.atan2(dx, dz), dt, 9);
    let diffA = Math.atan2(dx, dz) - p.yaw; diffA = Math.atan2(Math.sin(diffA), Math.cos(diffA));
    p.input.mz = Math.abs(diffA) < 1.1 ? Math.min(1, d * 2 + 0.35) : 0.15;
    br.stuckT += dt;
    if (br.side > 0) { br.side -= dt; p.input.mx = br.sideDir; p.input.mz = 0.4; }
    if (br.stuckT > 0.7) {
      if (p.pos.distanceTo(br.last) < 0.15) {
        br.stuckN = (br.stuckN || 0) + 1;
        if (br.stuckN % 3 === 0) { br.side = 0.6; br.sideDir = Math.random() < 0.5 ? -1 : 1; if (br.path && br.path.length > 1) br.path.shift(); }
        else { p.input.jump = true; br.path = null; }
      } else br.stuckN = 0;
      br.last.copy(p.pos); br.stuckT = 0;
    }
    return false;
  }

  face(p, yaw, dt, rate) {
    let d = yaw - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    p.input.dyaw = THREE.MathUtils.clamp(d, -dt * rate, dt * rate);
  }
  press(p, br, want = null) { if (br.useCool <= 0) { p.input.use = true; p.useWant = want; br.useCool = 0.4; } }

  // ---------- jobs ----------
  gunner(p, br, dt, diff) {
    const m = this.match, c = br.job;
    if (!c || c.broken) { br.set('guard'); return; }
    if ((p.manning && p.manning !== c) || p.inPC || p.inNest) { this.press(p, br); return; }
    if (p.manning === c) { this.aimCannon(p, br, c, dt, diff); return; }
    if (c.manner && c.manner !== p) { br.set('guard'); return; }
    if (Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z) < 1.85 && Math.abs(p.pos.y - c.pos.y) < 0.6) { this.press(p, br, c); return; }
    const g = p.ship.grid;
    // any bit of deck close enough to grab the cannon (the spot right behind it can be the stair opening)
    const there = this.goTo(p, br, dt, (i, j, k) => j === DECK_J && Math.hypot(g.colX(i) - c.pos.x, g.colZ(k) - c.pos.z) < 1.7, 'gun' + c.n);
    if (there && !br.noPath) this.stepToward(p, c.pos, dt);
  }

  stepToward(p, at, dt) {
    const dx = at.x - p.pos.x, dz = at.z - p.pos.z;
    this.face(p, Math.atan2(dx, dz), dt, 9);
    p.input.mz = 0.5;
  }

  aimCannon(p, br, c, dt, diff) {
    const m = this.match;
    if (!br.aim) {
      br.aim = this.pickCannonAim(p, c, diff);
      br.hold = diff.think * (0.6 + Math.random() * 0.8);
      if (!br.aim) { br.hold = 1; return; }
    }
    if (br.aim.ammo && c.ammo !== br.aim.ammo) p.input.slot = C.AMMO.indexOf(br.aim.ammo) + 1;
    const step = diff.aimSpeed * dt;
    const dy = br.aim.yaw - c.yaw, dp = br.aim.pitch - c.pitch;
    p.input.dyaw = THREE.MathUtils.clamp(dy, -step, step);
    p.input.dpitch = THREE.MathUtils.clamp(dp, -step, step);
    br.hold -= dt;
    if (Math.abs(dy) < 0.012 && Math.abs(dp) < 0.012 && c.reload <= 0 && br.hold <= 0) { p.input.fire = true; br.aim = null; }
  }

  pickCannonAim(p, c, diff) {
    const m = this.match, s = c.ship;
    const pivotW = s.toWorld(c.pivot);
    const fw = s.dirToWorld(V().set(0, 0, 1));
    // pick a ship we can actually swing round to: prefer the weakest one in front of us
    const options = m.ships.filter(x => !m.friends(x, s) && !x.out).map(x => {
      const to = V().set(x.cx - pivotW.x, 0, x.cz - pivotW.z);
      const ang = Math.acos(THREE.MathUtils.clamp(to.clone().normalize().dot(V().set(fw.x, 0, fw.z).normalize()), -1, 1));
      return { x, ang, d: to.length() };
    }).filter(o => o.ang < C.YAW_LIMIT + 0.2).sort((a, b) => (a.ang + a.x.health) - (b.ang + b.x.health));
    if (!options.length) return null;
    const enemy = options[Math.random() < 0.75 ? 0 : (Math.random() * options.length) | 0].x;
    let target = null, ammo = 'round';
    const r = Math.random();
    const crewOnDeck = m.pirates.filter(q => q.alive && q.ship === enemy && !m.friends(q, p) && q.pos.y > DECK_J * CELL);
    const gearUp = enemy.gear.filter(gg => !gg.broken && gg.kind !== 'mast' && gg.pos.y > DECK_J * CELL);
    if (r < 0.2 && crewOnDeck.length) {
      const q = crewOnDeck[(Math.random() * crewOnDeck.length) | 0];
      target = enemy.toWorld(V().set(q.pos.x, q.pos.y + 0.6, q.pos.z));
      if (Math.random() < 0.6) ammo = 'shock';
    } else if (r < 0.32 && gearUp.length) {
      const gg = gearUp[(Math.random() * gearUp.length) | 0];
      target = enemy.toWorld(V().copy(gg.pos).add(V().set(0, 0.4, 0)));
      if (Math.random() < 0.6) ammo = 'chain';
    } else {
      const g = enemy.grid;
      const cands = [];
      for (const n of g.cells) {
        if (!g.hp[n] || !g.counts(n)) continue;
        const [, j, k] = g.ijk(n);
        if (j < 1) continue;
        cands.push(n);
      }
      if (!cands.length) return null;
      const n = cands[(Math.random() * cands.length) | 0];
      const [i, j, k] = g.ijk(n);
      target = enemy.toWorld(g.center(i, j, k, V()));
    }
    const dirW = solveArc(pivotW, target, C.CANNON_SPEED, C.GRAVITY_BALL);
    if (!dirW) return null;
    const dl = s.dirToLocal(dirW);
    const err = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.4;
    const yaw = Math.atan2(dl.x, dl.z) + err() * diff.aimErr;
    const pitch = Math.asin(THREE.MathUtils.clamp(dl.y, -1, 1)) + err() * diff.aimErr * 0.8;
    if (Math.abs(yaw) > C.YAW_LIMIT) return null;
    return { yaw, pitch: THREE.MathUtils.clamp(pitch, C.PITCH_MIN, C.PITCH_MAX), ammo };
  }

  repairer(p, br, dt) {
    const m = this.match, s = p.home;
    if (p.ship !== s) { br.set('board'); return; }
    if (p.manning || p.inPC) { this.press(p, br); return; }
    if (p.planks === 0) {
      const barrels = s.barrels.filter(b => !b.broken && b.stock > 0);
      if (!barrels.length) { br.ban.repair = m.time + 10; br.set('guard'); return; }
      barrels.sort((a, c) => a.pos.distanceTo(p.pos) - c.pos.distanceTo(p.pos));
      if (br.noPath && br.pathKey && br.pathKey.startsWith('barrel') && barrels.length > 1 && m.time - (br.flipAt || 0) > 2) { br.barrelFlip = !br.barrelFlip; br.flipAt = m.time; br.path = null; }
      const b = barrels[br.barrelFlip && barrels.length > 1 ? 1 : 0];
      if (Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) < 1.8 && Math.abs(p.pos.y - b.pos.y) < 0.8) { this.press(p, br, b); return; }
      const g = s.grid, bi = Math.floor((b.pos.x + g.nx * CELL / 2) / CELL), bk = Math.floor((b.pos.z + g.nz * CELL / 2) / CELL);
      this.goTo(p, br, dt, (i, j, k) => j === 0 && Math.abs(i - bi) <= 2 && Math.abs(k - bk) <= 2 && !(i === bi && k === bk), 'barrel' + bi);
      return;
    }
    // find a hole to cover
    if (!br.skip) br.skip = new Map();
    for (const [n, t] of br.skip) if (m.time > t) br.skip.delete(n);
    if (br.hole && br.pathKey === 'hole' + br.hole.n && br.noPath) { br.skip.set(br.hole.n, m.time + 20); br.hole = null; }
    if (!br.hole || this.covered(s, br.hole)) br.hole = this.pickHole(p, s, br.skip);
    if (!br.hole) { br.ban.repair = m.time + 6; br.set('guard'); return; }
    const h = br.hole;
    const eye = V().set(p.pos.x, p.pos.y + p.eyeH, p.pos.z);
    if (eye.distanceTo(h.c) < 2.9) {
      br.placingAt = m.time;
      this.face(p, Math.atan2(h.c.x - p.pos.x, h.c.z - p.pos.z), dt, 8);
      br.hold += dt;
      if (br.hold > 0.35) {
        br.hold = 0;
        const gh = h.repair ? { ship: s, repair: h.n, c: h.c.clone(), q: h.q.clone(), blocked: false } : { ship: s, c: h.c.clone(), q: h.q.clone(), blocked: s.planks.length >= C.MAX_PLANKS };
        if (m.placePlank(p, gh)) br.hole = null;
        else br.hole = null;
      }
      return;
    }
    const g = s.grid;
    this.goTo(p, br, dt, (i, j, k) => {
      const x = g.colX(i), z = g.colZ(k), y = (j + 1) * CELL + C.EYE;
      return (h.c.x - x) ** 2 + (h.c.y - y) ** 2 + (h.c.z - z) ** 2 < 2.6 * 2.6;
    }, 'hole' + h.n);
  }

  covered(s, h) {
    const g = s.grid;
    if (h.repair) return g.hp[h.n] === 0 || g.hp[h.n] > g.maxHp(h.n) * C.REPAIR_AT;
    return !!this.match.plankAt(s, h.c, 0.1) || g.hp[h.n] > 0;
  }

  pickHole(p, s, skip = null) {
    const g = s.grid, m = this.match;
    let best = null, bs = Infinity;
    const c3 = V();
    for (const n of g.cells) {
      if (!g.counts(n) || (skip && skip.has(n))) continue;
      if (g.hp[n]) {
        // badly cracked: one plank makes it good as new
        if (g.hp[n] > g.maxHp(n) * C.REPAIR_AT * 0.75) continue;
        const [i, j, k] = g.ijk(n);
        const c = g.center(i, j, k, V());
        const score = c.distanceTo(p.pos) + 2.5 + Math.random() * 2;
        if (score < bs) { bs = score; best = { n, c, q: new THREE.Quaternion(), repair: true }; }
        continue;
      }
      const [i, j, k] = g.ijk(n);
      const t = g.type[n];
      if (t === RAIL) continue;
      // must be next to something still there
      if (!(g.solid(i + 1, j, k) || g.solid(i - 1, j, k) || g.solid(i, j, k + 1) || g.solid(i, j, k - 1) || g.solid(i, j - 1, k))) continue;
      g.center(i, j, k, c3);
      let c, q;
      if (t === DECK) {
        c = c3.clone(); c.y = (j + 1) * CELL - C.PLANK.thick / 2;
        q = new THREE.Quaternion().setFromAxisAngle(V().set(0, 1, 0), (i + k) % 2 ? 0 : Math.PI / 2);
      } else {
        // a hole in the side: plank flat against the hull
        const out = k < g.nz / 2 ? V().set(0, 0, -1) : V().set(0, 0, 1);
        if (i < 2) out.set(-1, 0, 0); else if (i > g.nx - 3) out.set(1, 0, 0);
        c = c3.clone();
        const X = V().crossVectors(V().set(0, 1, 0), out).normalize(), Z = V().crossVectors(X, out);
        q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, out, Z));
      }
      if (m.plankAt(s, c, 0.1)) continue;
      const score = c.distanceTo(p.pos) + (t === DECK ? 0 : 1.5) + Math.random() * 2;
      if (score < bs) { bs = score; best = { n, c, q }; }
    }
    return best;
  }

  defuser(p, br, dt) {
    const k = br.job, m = this.match;
    if (!k || k.state !== 'lit') { br.set('guard'); return; }
    if (p.manning || p.inPC) { this.press(p, br); return; }
    if (Math.hypot(k.pos.x - p.pos.x, k.pos.z - p.pos.z) < 1.3 && Math.abs(k.pos.y - p.pos.y) < 1.0) {
      p.input.alt = true; br.path = null;     // stand still and hold
      return;
    }
    const g = p.ship.grid, ki = Math.floor((k.pos.x + g.nx * CELL / 2) / CELL), kk = Math.floor((k.pos.z + g.nz * CELL / 2) / CELL), kj = Math.round(k.pos.y / CELL) - 1;
    this.goTo(p, br, dt, (i, j, kz) => Math.abs(i - ki) <= 1 && Math.abs(kz - kk) <= 1 && Math.abs(j - kj) <= 1 && !(i === ki && kz === kk), 'defuse');
  }

  raider(p, br, dt, diff) {
    const m = this.match, s = p.home, target = br.raidShip;
    if (!target || target.out) { br.set('guard'); return; }
    if (p.ship !== s) {
      // landed on the enemy: walk a little way in, light it, then fight
      if (p.keg) {
        br.hold += dt;
        const centre = V().set(0, p.pos.y, 0);
        if (p.pos.distanceTo(centre) > 3 && br.hold < 3) {
          const g = p.ship.grid;
          this.goTo(p, br, dt, (i, j, k) => Math.abs(g.colX(i)) < 3 && Math.abs(g.colZ(k)) < 2, 'mid');
        } else { p.input.alt = true; br.hold = 0; }
        return;
      }
      br.assault = false; br.set('board'); return;
    }
    if (p.manning || p.inNest) { this.press(p, br); return; }
    if (p.inPC) {
      // aim at the middle of the enemy deck and go
      const pc = p.inPC;
      const mouth = m.pcMuzzle(pc).pos;
      const aimAt = target.toWorld(V().set(0, (DECK_J + 1) * CELL + 0.5, 0));
      const dirW = solveArc(mouth, aimAt, C.LAUNCH_SPEED, C.GRAVITY_BALL) || solveArc(mouth, aimAt, C.LAUNCH_SPEED, C.GRAVITY_BALL, true);
      if (!dirW) { this.press(p, br); br.set('guard'); return; }
      const dl = s.dirToLocal(dirW);
      let yaw = Math.atan2(dl.x, dl.z), pitch = Math.asin(dl.y);
      if (pitch < C.PC_PITCH_MIN) {
        const hi = solveArc(mouth, aimAt, C.LAUNCH_SPEED, C.GRAVITY_BALL, true);
        if (hi) { const d2 = s.dirToLocal(hi); yaw = Math.atan2(d2.x, d2.z); pitch = Math.asin(d2.y); }
      }
      // out of reach of this cannon's swing: get out and leave the keg for later
      if (Math.abs(yaw) > C.PC_YAW_LIMIT + 0.05) { this.press(p, br); br.set('guard'); return; }
      yaw = THREE.MathUtils.clamp(yaw, -C.PC_YAW_LIMIT, C.PC_YAW_LIMIT);
      pitch = THREE.MathUtils.clamp(pitch, C.PC_PITCH_MIN, C.PC_PITCH_MAX);
      const step = diff.aimSpeed * dt;
      p.input.dyaw = THREE.MathUtils.clamp(yaw - pc.yaw, -step, step);
      p.input.dpitch = THREE.MathUtils.clamp(pitch - pc.pitch, -step, step);
      br.pcT = (br.pcT || 0) + dt;
      const lined = Math.abs(yaw - pc.yaw) < 0.02 && Math.abs(pitch - pc.pitch) < 0.02;
      if ((lined || br.pcT > 6) && pc.cooldown <= 0) { p.input.fire = true; br.pcT = 0; }
      return;
    }
    if (!p.keg && br.assault) {
      // no keg needed: just get in the player cannon and go fight on their deck
      if (pc0Ready(s.pcannon)) {
        const pc = s.pcannon;
        if (Math.hypot(pc.pos.x - p.pos.x, pc.pos.z - p.pos.z) < 1.7 && Math.abs(pc.pos.y - p.pos.y) < 0.8) { this.press(p, br, pc); return; }
        const g = s.grid, ci = Math.floor((pc.pos.x + g.nx * CELL / 2) / CELL), ck = Math.floor((pc.pos.z + g.nz * CELL / 2) / CELL);
        this.goTo(p, br, dt, (i, j, k) => Math.hypot(i - ci, k - ck) < 3.2 && Math.hypot(i - ci, k - ck) > 1.8 && j >= DECK_J, 'pc');
        return;
      }
      br.assault = false; br.set('guard'); return;
    }
    if (!p.keg) {
      const k = s.keg;
      if (!(k.state === 'stored' || k.state === 'placed') || k.ship !== s) { br.set('guard'); return; }
      if (Math.hypot(k.pos.x - p.pos.x, k.pos.z - p.pos.z) < 1.4 && Math.abs(k.pos.y - p.pos.y) < 0.8) { this.press(p, br); return; }
      const g = s.grid, ki = Math.floor((k.pos.x + g.nx * CELL / 2) / CELL), kk = Math.floor((k.pos.z + g.nz * CELL / 2) / CELL), kj = Math.round(k.pos.y / CELL) - 1;
      this.goTo(p, br, dt, (i, j, kz) => Math.abs(i - ki) <= 1 && Math.abs(kz - kk) <= 1 && j === kj && !(i === ki && kz === kk), 'keg');
      return;
    }
    // carry the keg to the player cannon
    const pc = s.pcannon;
    br.kegT = (br.kegT || 0) + dt;
    if (pc.broken || br.kegT > 30) { m.dropKeg(p); br.kegT = 0; br.set('guard'); return; }
    if (Math.hypot(pc.pos.x - p.pos.x, pc.pos.z - p.pos.z) < 1.7 && Math.abs(pc.pos.y - p.pos.y) < 0.8) {
      if (pc.cooldown <= 0 && !pc.occupant) {
        // getting in with the keg: E would drop it, so the bot climbs in directly
        pc.occupant = p; p.inPC = pc; pc.yaw = 0; pc.pitch = 0.6; br.kegT = 0; br.pcT = 0;
        m.emit({ type: 'enterPC', id: p.id });
      }
      return;
    }
    const g = s.grid, ci = Math.floor((pc.pos.x + g.nx * CELL / 2) / CELL), ck = Math.floor((pc.pos.z + g.nz * CELL / 2) / CELL);
    this.goTo(p, br, dt, (i, j, k) => Math.hypot(i - ci, k - ck) < 3.2 && Math.hypot(i - ci, k - ck) > 1.8 && j >= DECK_J, 'pc');
  }

  boarder(p, br, dt, diff) {
    const m = this.match;
    if (p.ship === p.home) { br.set('guard'); return; }
    if (p.manning) { this.press(p, br); return; }
    // try to get home through their player cannon
    const pc = p.ship.pcannon;
    if (p.inPC) {
      const mouth = m.pcMuzzle(pc).pos;
      const aimAt = p.home.toWorld(V().set(0, (DECK_J + 1) * CELL + 0.5, 0));
      let dirW = solveArc(mouth, aimAt, C.LAUNCH_SPEED, C.GRAVITY_BALL);
      if (dirW && Math.asin(p.ship.dirToLocal(dirW).y) < C.PC_PITCH_MIN) dirW = solveArc(mouth, aimAt, C.LAUNCH_SPEED, C.GRAVITY_BALL, true);
      if (!dirW) { this.press(p, br); return; }
      const dl = p.ship.dirToLocal(dirW);
      const yaw = Math.atan2(dl.x, dl.z), pitch = Math.asin(dl.y);
      const step = diff.aimSpeed * dt;
      p.input.dyaw = THREE.MathUtils.clamp(yaw - pc.yaw, -step, step);
      p.input.dpitch = THREE.MathUtils.clamp(pitch - pc.pitch, -step, step);
      if (Math.abs(yaw - pc.yaw) < 0.03 && Math.abs(pitch - pc.pitch) < 0.03) p.input.fire = true;
      if (Math.abs(yaw) > C.PC_YAW_LIMIT) this.press(p, br);
      return;
    }
    if (!pc.broken && pc.cooldown <= 0 && !pc.occupant) {
      if (Math.hypot(pc.pos.x - p.pos.x, pc.pos.z - p.pos.z) < 1.7 && Math.abs(pc.pos.y - p.pos.y) < 0.8) { this.press(p, br); return; }
      const g = p.ship.grid, ci = Math.floor((pc.pos.x + g.nx * CELL / 2) / CELL), ck = Math.floor((pc.pos.z + g.nz * CELL / 2) / CELL);
      this.goTo(p, br, dt, (i, j, k) => Math.hypot(i - ci, k - ck) < 3.2 && Math.hypot(i - ci, k - ck) > 1.8 && j >= DECK_J, 'epc');
      return;
    }
    this.guard(p, br, dt, diff);
  }

  sniper(p, br, dt) {
    const mast = br.job;
    if (!mast || mast.broken || p.ship !== p.home) { br.set('guard'); return; }
    if (p.manning || p.inPC) { this.press(p, br); return; }
    if (p.inNest) {
      // look slowly round the horizon for someone to pick off
      p.input.dyaw = dt * 0.4;
      p.input.dpitch = THREE.MathUtils.clamp(-0.12 - p.pitch, -dt, dt);
      return;
    }
    const deckY = (DECK_J + 1) * CELL;
    if (Math.hypot(p.pos.x - mast.pos.x, p.pos.z - mast.pos.z) < 1.5 && Math.abs(p.pos.y - deckY) < 0.5) { this.press(p, br); return; }
    const g = p.ship.grid;
    this.goTo(p, br, dt, (i, j, k) => j === DECK_J && Math.hypot(g.colX(i) - mast.pos.x, g.colZ(k) - mast.pos.z) < 1.3, 'nest');
  }

  guard(p, br, dt, diff) {
    if (p.manning || p.inPC) { this.press(p, br); return; }
    // walk to a lookout spot on deck and keep an eye out. If it can't be reached (stairs or deck smashed),
    // any bit of deck will do; if there's none of that either, patrol back and forth over whatever part
    // of the ship can still be reached, so raiders down there still get met
    const g = p.ship.grid, m = this.match;
    const spot = (p.id * 7) % Math.max(1, g.nx - 12) + 6;
    if (!br.gmode || m.time > (br.gRetry || 0)) { br.gmode = 'spot'; br.gRetry = m.time + 15; }
    if (br.gmode === 'spot') {
      this.goTo(p, br, dt, (i, j, k) => j >= DECK_J && Math.abs(i - spot) <= 2 && k > g.nz / 2 - 2 && k < g.nz - 2, 'guard' + spot);
      if (br.noPath) { br.gmode = 'any'; br.path = null; }
      return;
    }
    if (br.gmode === 'any') {
      this.goTo(p, br, dt, (i, j, k) => j >= DECK_J, 'guardAny');
      if (br.noPath) { br.gmode = 'patrol'; br.path = null; br.wander = (br.wander || 0) + 1; }
      return;
    }
    const side = br.wander % 2 ? 1 : -1, from = br.patrolFrom ??= p.pos.x;
    const done = this.goTo(p, br, dt, (i, j, k) => (g.colX(i) - from) * side > 2.5, 'patrol' + br.wander);
    if (done || br.noPath) { br.wander++; br.patrolFrom = null; br.path = null; br.noPath = false; }
  }

  // ---------- guns ----------
  shootIfSeen(p, br, dt, diff, range) {
    const m = this.match;
    br.seeT -= dt;
    if (br.seeT <= 0) {
      br.seeT = diff.react * (0.5 + Math.random());
      br.target = null;
      const eye = m.eyeWorld(p);
      let best = null, bd = range;
      for (const q of m.pirates) {
        if (!q.alive || m.friends(q, p) || q.flying) continue;
        const qw = q.ship.toWorld(V().set(q.pos.x, q.pos.y + 1.2, q.pos.z));
        const d = qw.distanceTo(eye);
        if (d > bd) continue;
        const dir = V().subVectors(qw, eye).normalize();
        const hit = m.raycast(eye, dir, d + 0.5, p);
        if (hit.pirate === q) { bd = d; best = q; }
      }
      if (best !== br.lastTarget) { br.holdT = diff.settle * (0.7 + Math.random() * 0.6); br.aimPt = null; }
      br.lastTarget = best;
      br.target = best;
      // now and then lob the bomb at someone a little way off, if they're on a ship (not mid-air)
      br.lob = !!best && p.bombs > 0 && !p.keg && Math.random() < 0.35;
    }
    const q = br.target;
    if (!q || !q.alive) return false;
    const eye = m.eyeWorld(p);
    const qw = q.ship.toWorld(V().set(q.pos.x, q.pos.y + 1.1, q.pos.z));
    const dist = qw.distanceTo(eye);
    // pick the right gun for the range
    // right up close the cutlass is quickest
    const want = dist < 2.1 ? 3 : dist < 12 && p.primary === 'blunderbuss' ? 1 : dist > 16 && p.primary === 'musket' ? 1 : p.primary === 'blunderbuss' && dist >= 12 ? 2 : 1;
    if (C.SLOTS.indexOf(p.slot) + 1 !== want) p.input.slot = want;
    p.input.aim = dist > 10;
    const lob = br.lob && dist > 4 && dist < 14 && p.bombs > 0;
    // no aimbot: the bot's aim trails a moving target, and each shot carries its own miss that grows with range
    if (!br.aimPt) br.aimPt = qw.clone(); else br.aimPt.lerp(qw, Math.min(1, dt / diff.lag));
    if (!br.miss) this.rollMiss(br, diff);
    const aimAt = br.aimPt.clone().addScaledVector(br.miss, dist);
    let dirW = V().subVectors(lob ? qw : aimAt, eye).normalize();
    if (lob) { const arc = solveArc(eye, qw.clone().setY(qw.y - 1), C.BOMB.speed + 1, C.GRAVITY); if (arc) dirW = arc; }
    const dl = p.ship.dirToLocal(dirW);
    const yaw = Math.atan2(dl.x, dl.z), pitch = Math.asin(THREE.MathUtils.clamp(dl.y, -1, 1)) - (lob ? 0.12 : 0);
    this.face(p, yaw, dt, 7);
    p.input.dpitch = THREE.MathUtils.clamp(pitch - p.pitch, -dt * 5, dt * 5);
    let dy = yaw - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    br.holdT = (br.holdT || 0) - dt;
    // far-off shots are hopeful: a bot only takes them now and then
    if (dist > 30) { br.longT = (br.longT || 0) - dt; if (br.longT <= 0) { br.longOk = Math.random() < 0.35; br.longT = 2; } }
    const longShot = dist > 30 && !br.longOk;
    if (Math.abs(dy) < 0.05 && Math.abs(pitch - p.pitch) < 0.05 && br.holdT <= 0 && !longShot) {
      if (lob) { p.input.bomb = true; br.lob = false; } else p.input.fire = true;
      br.holdT = diff.pause * (0.5 + Math.random());
      this.rollMiss(br, diff);
    }
    return true;
  }

  // where the next shot strays to, as a direction offset (multiplied by range)
  rollMiss(br, diff) {
    const r = diff.gunErr * Math.sqrt(-2 * Math.log(1 - Math.random() * 0.999)) * 0.7, a = Math.random() * Math.PI * 2;
    (br.miss ||= V()).set(Math.cos(a) * r, Math.sin(a) * r * 0.8, Math.sin(a + 1.3) * r);
  }
}
