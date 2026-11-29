// Computer pirates. They fill every crew spot that isn't a real player.
// Each bot gets a job from its team (man a cannon or patch the hull),
// walks there across whatever deck is left, and does it.
import * as THREE from 'three';
import * as C from './config.js';
import { idx, cellCenter, HULL, TRIM, DECK, RAIL } from './shipgrid.js';
import { CANNON_SPEED, GRAVITY_BALL } from './config.js';

const { CELL, NX, NZ, DECK_J } = C;
const colX = i => (i + 0.5) * CELL - NX * CELL / 2;
const colZ = k => (k + 0.5) * CELL - NZ * CELL / 2;
const colOf = v => [Math.floor(v.x / CELL + NX / 2), Math.floor(v.z / CELL + NZ / 2)];

// ---------- navigation over the deck ----------
const navCache = new WeakMap();
function nav(ship) {
  let c = navCache.get(ship);
  if (c && c.version === ship.grid.version && c.cannonKey === cannonKey(ship)) return c;
  const tops = new Float32Array(NX * NZ);
  for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
    let t = ship.grid.floorTop(i, k);
    // keep away from cannons and masts
    const x = colX(i), z = colZ(k);
    for (const cn of ship.cannons) if (!cn.broken && Math.abs(x - cn.pivot.x) < 0.7 && Math.abs(z - cn.pivot.z) < 0.8) t = -2;
    for (const m of ship.masts) if (!m.fallen && Math.hypot(x - m.x, z) < 0.6) t = -2;
    tops[i + k * NX] = t;
  }
  c = { version: ship.grid.version, cannonKey: cannonKey(ship), tops };
  navCache.set(ship, c);
  return c;
}
function cannonKey(ship) { return ship.cannons.map(c => c.broken ? 1 : 0).join('') + ship.masts.map(m => m.fallen ? 1 : 0).join(''); }

function walkable(tops, i, k) { return i >= 0 && i < NX && k >= 0 && k < NZ && tops[i + k * NX] > 0; }

// breadth-first search from (si,sk) to the first column where goal(i,k) is true
function findPath(ship, si, sk, goal, maxLen = 2000) {
  const { tops } = nav(ship);
  if (!walkable(tops, si, sk)) {
    // standing somewhere odd (on a rail, mid-jump): start from the nearest walkable column
    let best = null, bd = 99;
    for (let di = -2; di <= 2; di++) for (let dk = -2; dk <= 2; dk++) {
      if (walkable(tops, si + di, sk + dk) && Math.hypot(di, dk) < bd) { bd = Math.hypot(di, dk); best = [si + di, sk + dk]; }
    }
    if (!best) return null;
    [si, sk] = best;
  }
  const prev = new Int32Array(NX * NZ).fill(-1);
  const start = si + sk * NX;
  prev[start] = start;
  const q = [start];
  let head = 0, found = -1;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (head < q.length && head < maxLen) {
    const cur = q[head++];
    const i = cur % NX, k = (cur / NX) | 0;
    if (goal(i, k)) { found = cur; break; }
    const t0 = tops[cur];
    for (const [di, dk] of dirs) {
      const ni = i + di, nk = k + dk;
      if (!walkable(tops, ni, nk)) continue;
      if (di && dk && (!walkable(tops, i + di, k) || !walkable(tops, i, k + dk))) continue;
      const n = ni + nk * NX;
      if (prev[n] !== -1) continue;
      if (Math.abs(tops[n] - t0) > CELL + 0.01) continue;
      prev[n] = cur;
      q.push(n);
    }
  }
  if (found < 0) return null;
  const path = [];
  for (let n = found; n !== start; n = prev[n]) path.push([n % NX, (n / NX) | 0]);
  path.reverse();
  return path;
}

// ---------- team jobs ----------
function teamJobs(match, team) {
  const ship = match.ships[team];
  const g = ship.grid;
  let leaks = ship.leaks, holes = 0;
  for (const n of g.cells) if (g.hp[n] === 0 && g.type[n] === DECK && g.repairable(n)) holes++;
  const broken = ship.cannons.filter(c => c.broken).length;
  const bots = match.pirates.filter(p => p.team === team && p.isBot && p.alive);
  let repairers = 0;
  if (leaks > 0) repairers = Math.min(2, 1 + Math.floor(leaks / 8));
  else if (holes > 3 || broken > 0) repairers = 1;
  if (ship.water > 0.6 && leaks > 0) repairers++;
  repairers = Math.min(repairers, Math.max(0, bots.length - 1));
  // keep bots on the jobs they already have where possible
  const freeCannons = ship.cannons.filter(c => !c.broken && !(c.manner && !c.manner.isBot));
  bots.sort((a, b) => (a.brain?.role === 'repair' ? -1 : 0) - (b.brain?.role === 'repair' ? -1 : 0));
  let r = 0;
  const taken = new Set();
  for (const p of bots) {
    const br = p.brain || (p.brain = new Brain());
    if (r < repairers) { br.setRole('repair', null); r++; continue; }
    // stay on my cannon if it's still fine
    let c = br.cannon && freeCannons.includes(br.cannon) && !taken.has(br.cannon) ? br.cannon : null;
    if (!c) {
      let bd = Infinity;
      for (const fc of freeCannons) {
        if (taken.has(fc)) continue;
        const d = Math.hypot(fc.pivot.x - p.pos.x, fc.pivot.z - p.pos.z);
        if (d < bd) { bd = d; c = fc; }
      }
    }
    if (c) { taken.add(c); br.setRole('gun', c); }
    else br.setRole('repair', null);
  }
}

class Brain {
  constructor() {
    this.role = null; this.cannon = null; this.path = null; this.pathT = 0;
    this.aim = null; this.aimHold = 0; this.stuckT = 0; this.lastPos = new THREE.Vector3();
    this.useCool = 0; this.idleT = 0;
  }
  setRole(role, cannon) {
    if (role !== this.role || cannon !== this.cannon) { this.path = null; this.aim = null; }
    this.role = role; this.cannon = cannon;
  }
}

export class BotDirector {
  constructor(match) { this.match = match; this.jobT = 0; }

  update(dt) {
    const m = this.match;
    this.jobT -= dt;
    if (this.jobT <= 0) { this.jobT = 1; for (const t of C.TEAMS) teamJobs(m, t); }
    for (const p of m.pirates) {
      if (!p.isBot) continue;
      const inp = p.input;
      inp.mx = inp.mz = 0; inp.jump = inp.fire = inp.repair = false; inp.use = false;
      if (!p.alive || m.state === 'over') { if (p.brain) p.brain.path = null; continue; }
      const br = p.brain || (p.brain = new Brain());
      if (!br.role) teamJobs(m, p.team);
      br.useCool -= dt;
      if (br.role === 'gun' && br.cannon) this.gunner(p, br, dt);
      else this.repairer(p, br, dt);
    }
  }

  // walk along a path; returns true once at the end
  walk(p, br, dt) {
    if (!br.path) return false;
    if (!br.path.length) return true;
    const [i, k] = br.path[0];
    const tx = colX(i), tz = colZ(k);
    const dx = tx - p.pos.x, dz = tz - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.22) { br.path.shift(); return !br.path.length; }
    const want = Math.atan2(dx, dz);
    let diff = want - p.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    p.input.dyaw = THREE.MathUtils.clamp(diff, -dt * 9, dt * 9);
    p.input.mz = Math.abs(diff) < 1.2 ? Math.min(1, d * 2 + 0.3) : 0.2;
    // stuck?
    br.stuckT += dt;
    if (br.stuckT > 0.6) {
      if (p.pos.distanceTo(br.lastPos) < 0.15) { p.input.jump = true; br.path = null; }
      br.lastPos.copy(p.pos); br.stuckT = 0;
    }
    return false;
  }

  gunner(p, br, dt) {
    const m = this.match;
    const c = br.cannon;
    if (p.manning && p.manning !== c) { if (br.useCool <= 0) { p.input.use = true; br.useCool = 0.3; } return; }
    if (p.manning === c) { this.aimAndFire(p, br, c, dt); return; }
    if (c.manner && c.manner !== p) { br.path = null; return; }
    // go and stand behind the cannon
    const sx = c.pivot.x, sz = c.pivot.z - 1.05;
    if (Math.hypot(p.pos.x - c.pivot.x, p.pos.z - c.pivot.z) < 1.7) {
      if (br.useCool <= 0) { p.input.use = true; br.useCool = 0.4; }
      return;
    }
    br.pathT -= dt;
    if (!br.path || br.pathT <= 0) {
      const [si, sk] = colOf(p.pos);
      const [gi, gk] = colOf({ x: sx, z: sz });
      br.path = findPath(p.ship, si, sk, (i, k) => Math.abs(i - gi) <= 1 && Math.abs(k - gk) <= 1) || [];
      br.pathT = 2;
    }
    this.walk(p, br, dt);
  }

  aimAndFire(p, br, c, dt) {
    const m = this.match;
    const diff = C.DIFFICULTY[m.difficulty] || C.DIFFICULTY.normal;
    if (!br.aim) {
      br.aim = this.pickAim(p, c, diff);
      br.aimHold = diff.think * (0.6 + Math.random() * 0.8);
      if (!br.aim) { br.aimHold = 1; return; }
    }
    const a = br.aim;
    const dy = a.yaw - c.yaw, dp = a.pitch - c.pitch;
    const step = diff.aimSpeed * dt;
    p.input.dyaw = THREE.MathUtils.clamp(dy, -step, step);
    p.input.dpitch = THREE.MathUtils.clamp(dp, -step, step);
    br.aimHold -= dt;
    if (Math.abs(dy) < 0.01 && Math.abs(dp) < 0.01 && c.reload <= 0 && br.aimHold <= 0 && m.state === 'play') {
      p.input.fire = true;
      br.aim = null;
    }
    if (c.reload > 0 && br.aim === null) br.aim = null;
  }

  pickAim(p, c, diff) {
    const m = this.match;
    const ship = c.ship;
    const enemy = m.enemyOf(p.team);
    const pivotW = ship.toWorld(c.pivot);
    let target = null;
    if (Math.random() < diff.targetCrew) {
      const crew = m.pirates.filter(q => q.alive && q.team !== p.team && q.pos.y > (DECK_J) * CELL);
      if (crew.length) {
        const q = crew[(Math.random() * crew.length) | 0];
        target = enemy.toWorld(new THREE.Vector3(q.pos.x, q.pos.y + 0.6, q.pos.z));
      }
    }
    if (!target) {
      const g = enemy.grid;
      const cands = [];
      const wl = enemy.waterlineLocal();
      const want = Math.random();
      for (const n of g.cells) {
        if (!g.hp[n]) continue;
        const k = Math.floor(n / NX) % NZ;
        if (k < NZ / 2) continue;
        const j = Math.floor(n / (NX * NZ));
        const t = g.type[n];
        const y = (j + 0.5) * CELL;
        // mostly aim just above the waterline (that's what sinks a ship), sometimes at the deck
        if (want < 0.7) { if ((t === HULL || t === TRIM) && y > wl - 0.1 && y < wl + 1.1) cands.push(n); }
        else if (t === DECK || t === RAIL) cands.push(n);
      }
      if (!cands.length) return null;
      // prefer targets in front of this cannon
      const n = cands[(Math.random() * cands.length) | 0];
      const i = n % NX, k = Math.floor(n / NX) % NZ, j = Math.floor(n / (NX * NZ));
      target = enemy.toWorld(cellCenter(i, j, k, new THREE.Vector3()));
    }
    // ballistics: low arc from the pivot to the target
    const d = target.clone().sub(pivotW);
    const x = Math.hypot(d.x, d.z), y = d.y;
    const v = CANNON_SPEED, g = GRAVITY_BALL;
    const disc = v ** 4 - g * (g * x * x + 2 * y * v * v);
    if (disc < 0) return null;
    const pitchW = Math.atan((v * v - Math.sqrt(disc)) / (g * x));
    const dirW = new THREE.Vector3(d.x / x * Math.cos(pitchW), Math.sin(pitchW), d.z / x * Math.cos(pitchW));
    const dl = ship.dirToLocal(dirW);
    let yaw = Math.atan2(dl.x, dl.z), pitch = Math.asin(THREE.MathUtils.clamp(dl.y, -1, 1));
    const err = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.4;
    yaw += err() * diff.aimErr; pitch += err() * diff.aimErr * 0.8;
    if (Math.abs(yaw) > C.YAW_LIMIT) return null;
    pitch = THREE.MathUtils.clamp(pitch, C.PITCH_MIN, C.PITCH_MAX);
    return { yaw, pitch };
  }

  repairer(p, br, dt) {
    const m = this.match;
    if (p.manning) { if (br.useCool <= 0) { p.input.use = true; br.useCool = 0.3; } return; }
    // anything to fix right where I'm standing?
    const job = m.findRepair(p);
    if (job) {
      p.input.repair = true;
      // look at it, for the animation
      br.path = null;
      return;
    }
    br.pathT -= dt;
    if (!br.path || br.pathT <= 0 || !br.path.length) {
      br.pathT = 1.5;
      const ship = p.ship, g = ship.grid;
      // targets: broken blocks (leaks first), then broken cannons
      const targets = [];
      for (const n of ship.leakCells) targets.push(n);
      if (!targets.length) for (const n of g.cells) if (g.hp[n] < g.maxHp(n) && g.repairable(n)) targets.push(n);
      const pts = targets.slice(0, 60).map(n => cellCenter(n % NX, Math.floor(n / (NX * NZ)), Math.floor(n / NX) % NZ, new THREE.Vector3()));
      for (const c of ship.cannons) if (c.broken) pts.push(c.pivot.clone());
      if (!pts.length) {
        // nothing to fix: wander to the middle of the deck and keep watch
        br.idleT -= dt;
        const [si, sk] = colOf(p.pos);
        const gi = 20 + ((p.id * 7) % 6), gk = 4 + (p.id % 3);
        br.path = findPath(p.ship, si, sk, (i, k) => Math.abs(i - gi) <= 1 && Math.abs(k - gk) <= 1) || [];
        return;
      }
      const { tops } = nav(ship);
      const [si, sk] = colOf(p.pos);
      const reach = C.REPAIR_REACH - 0.4;
      br.path = findPath(ship, si, sk, (i, k) => {
        const ex = colX(i), ez = colZ(k), ey = tops[i + k * NX] + C.EYE;
        for (const q of pts) if ((q.x - ex) ** 2 + (q.y - ey) ** 2 + (q.z - ez) ** 2 < reach * reach) return true;
        return false;
      }) || [];
    }
    this.walk(p, br, dt);
  }
}
