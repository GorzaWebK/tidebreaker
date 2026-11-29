// The match itself: two ships, twelve pirates, cannons and cannonballs.
// This file has no drawing code, so the same rules can later run on an online host.
import * as THREE from 'three';
import * as C from './config.js';
import { ShipGrid, idx, cellCenter, toCell, floorLayer, HULL, TRIM, DECK } from './shipgrid.js';
import { waveHeight } from './waves.js';

const { CELL, NX, NY, NZ, DECK_J } = C;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();

const PIRATE_NAMES = {
  blue: ['Captain Kai', 'Salty Sam', 'Barnacle Bea', 'Gully', 'Old Pip', 'Mags', 'Finn', 'Doubloon Dot'],
  red: ['Captain Rook', 'Scurvy Sid', 'Red Rosa', 'Bilge', 'Hook-Eye Hal', 'Pegs', 'Nell', 'Cutlass Cass'],
};

export class Ship {
  constructor(team, zc, yaw) {
    this.team = team;
    this.grid = new ShipGrid();
    this.zc = zc;
    this.yaw = yaw;
    this.matrix = new THREE.Matrix4();
    this.inv = new THREE.Matrix4();
    this.quat = new THREE.Quaternion();
    this.pos = new THREE.Vector3();
    this.cannons = C.CANNON_I.map((ci, n) => new Cannon(this, n, ci));
    this.masts = [
      { i: 16, hp: 4, fallen: false, fallT: 0, x: 0 },
      { i: 29, hp: 4, fallen: false, fallT: 0, x: 0 },
    ];
    for (const m of this.masts) m.x = (m.i + 0.5) * CELL - NX * CELL / 2 + CELL / 2;
    this.reset();
  }
  reset() {
    this.grid.reset();
    this.water = 0;
    this.sink = 0;
    this.sinking = false;
    this.sinkT = 0;
    this.leaks = 0;
    this.leakCells = [];
    this.leakTimer = 0;
    this.list = 0;
    for (const c of this.cannons) c.reset();
    for (const m of this.masts) { m.hp = 4; m.fallen = false; m.fallT = 0; }
  }
  waterlineLocal() { return -C.SHIP_BASE_Y + this.sink; }

  updateTransform(t) {
    const L = NX * CELL * 0.4, W = NZ * CELL * 0.45;
    const cx = 0, cz = this.zc;
    const hc = waveHeight(cx, cz, t);
    const hb = waveHeight(cx + L, cz, t), hs = waveHeight(cx - L, cz, t);
    const hp = waveHeight(cx, cz + W, t), hq = waveHeight(cx, cz - W, t);
    const pitch = Math.atan2(hb - hs, 2 * L) * 0.6;
    let roll = Math.atan2(hp - hq, 2 * W) * 0.6;
    roll += this.list;
    this.pos.set(cx, C.SHIP_BASE_Y + hc * 0.7 - this.sink, cz);
    // ship yaw first, then the sea's pitch and roll in world space
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    const qSea = new THREE.Quaternion().setFromEuler(new THREE.Euler(-roll, 0, pitch, 'XYZ'));
    this.quat.copy(qSea).multiply(qYaw);
    this.matrix.compose(this.pos, this.quat, new THREE.Vector3(1, 1, 1));
    this.inv.copy(this.matrix).invert();
  }
  toWorld(v, out = new THREE.Vector3()) { return out.copy(v).applyMatrix4(this.matrix); }
  toLocal(v, out = new THREE.Vector3()) { return out.copy(v).applyMatrix4(this.inv); }
  dirToWorld(v, out = new THREE.Vector3()) { return out.copy(v).applyQuaternion(this.quat); }
  dirToLocal(v, out = new THREE.Vector3()) {
    return out.copy(v).applyQuaternion(tmpQ.copy(this.quat).invert());
  }
}
const tmpQ = new THREE.Quaternion();

export class Cannon {
  constructor(ship, n, i) {
    this.ship = ship;
    this.n = n;
    this.i = i;
    // pivot sits over the two deck blocks i and i+1, one block in from the rail
    this.pivot = new THREE.Vector3((i + 1) * CELL - NX * CELL / 2, (DECK_J + 1) * CELL + 0.55, (NZ / 2 - 1.6) * CELL);
    this.reset();
  }
  reset() {
    this.yaw = 0; this.pitch = 0.08;
    this.reload = 0;
    this.hp = C.CANNON_HP;
    this.broken = false;
    this.rebuild = 0;
    this.manner = null;
    this.recoil = 0;
  }
  dirLocal(out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }
  muzzleLocal(out = new THREE.Vector3()) {
    this.dirLocal(out);
    return out.multiplyScalar(1.35).add(this.pivot);
  }
  // deck blocks the cannon stands on
  baseCells() {
    const k = Math.floor(this.pivot.z / CELL + NZ / 2);
    return [idx(this.i, DECK_J, k), idx(this.i + 1, DECK_J, k)];
  }
}

export class Pirate {
  constructor(id, team, ship, name, isBot) {
    this.id = id; this.team = team; this.ship = ship; this.name = name; this.isBot = isBot;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.input = { mx: 0, mz: 0, jump: false, fire: false, use: false, repair: false, dyaw: 0, dpitch: 0 };
    this.stats = { shots: 0, hits: 0, knockouts: 0, repairs: 0, downs: 0 };
    this.alive = false; this.respawnT = 1;
    this.manning = null; this.repairT = 0; this.repairTarget = -1; this.repairKind = null;
    this.onGround = false; this.lastHitBy = null; this.lastHitT = -99; this.health = 100;
    this.walkPhase = 0; this.downCause = null;
    this.useLatch = false;
  }
}

export class Match {
  constructor(opts = {}) {
    this.difficulty = opts.difficulty || 'normal';
    this.mode = opts.mode || 'broadside';
    this.humanTeam = opts.humanTeam || 'blue';
    this.ships = {
      blue: new Ship('blue', -C.SHIP_GAP / 2, 0),
      red: new Ship('red', C.SHIP_GAP / 2, Math.PI),
    };
    this.pirates = [];
    this.balls = [];
    this.events = [];
    this.debris = [];
    this.t = 0;
    this.time = 0;
    this.state = 'countdown';
    this.countdown = 3.5;
    this.winner = null;
    this.overT = 0;
    let id = 0;
    for (const team of C.TEAMS) {
      const names = PIRATE_NAMES[team].slice();
      for (let n = 0; n < C.CREW; n++) {
        const human = opts.spectate ? false : (team === this.humanTeam && n === 0);
        const name = human ? (opts.playerName || 'You') : names[n + 1] || `Deckhand ${n}`;
        const p = new Pirate(id++, team, this.ships[team], name, !human);
        p.isLocal = human;
        p.respawnT = 0.1 + n * 0.05;
        this.pirates.push(p);
      }
    }
    for (const s of Object.values(this.ships)) s.updateTransform(0);
  }

  enemyOf(team) { return team === 'blue' ? this.ships.red : this.ships.blue; }
  emit(e) { this.events.push(e); }

  // ---------- spawning ----------
  spawnPoint(ship, pirate) {
    const g = ship.grid;
    const cands = [];
    for (let i = 3; i < NX - 3; i++) for (let k = 2; k < NZ - 2; k++) {
      const top = g.floorTop(i, k);
      if (top > 0) cands.push([i, k, top]);
    }
    if (!cands.length) return false;
    // prefer the quarterdeck and the middle of the ship, away from the enemy side
    cands.sort((a, b) => score(a) - score(b));
    function score([i, k]) { return Math.abs(k - NZ * 0.35) * 0.6 + Math.abs(i - 6) * 0.15 + Math.random() * 6; }
    const [i, k, top] = cands[0];
    pirate.pos.set((i + 0.5) * CELL - NX * CELL / 2, top + 0.01, (k + 0.5) * CELL - NZ * CELL / 2);
    pirate.vel.set(0, 0, 0);
    pirate.yaw = 0; pirate.pitch = 0;
    return true;
  }

  // ---------- main update ----------
  update(dt) {
    this.events.length = 0;
    this.t += dt;
    for (const s of Object.values(this.ships)) s.updateTransform(this.t);

    if (this.state === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) { this.state = 'play'; this.emit({ type: 'start' }); }
    } else if (this.state === 'play') {
      this.time += dt;
      if (this.time >= C.MATCH_TIME) this.finish(this.ships.blue.water < this.ships.red.water ? 'blue' : 'red', 'time');
    } else if (this.state === 'over') {
      this.overT += dt;
    }

    for (const p of this.pirates) this.updatePirate(p, dt);
    for (const s of Object.values(this.ships)) this.updateShip(s, dt);
    this.updateBalls(dt);
    this.updateDebris(dt);
  }

  finish(winner, why) {
    if (this.state === 'over') return;
    this.state = 'over';
    this.winner = winner;
    this.why = why;
    this.emit({ type: 'over', winner, why });
  }

  // ---------- ships: leaks, water, sinking ----------
  updateShip(s, dt) {
    s.leakTimer -= dt;
    if (s.leakTimer <= 0) {
      s.leakTimer = 0.25;
      const wl = s.waterlineLocal() + 0.45;
      const g = s.grid;
      s.leakCells.length = 0;
      for (const n of g.cells) {
        const t = g.type[n];
        if ((t === HULL || t === TRIM) && g.hp[n] === 0) {
          const j = Math.floor(n / (NX * NZ));
          if (j < DECK_J && (j + 0.5) * CELL < wl) s.leakCells.push(n);
        }
      }
      s.leaks = s.leakCells.length;
    }
    if (!s.sinking) {
      if (s.leaks > 0) s.water += s.leaks * C.LEAK_RATE * dt;
      else s.water = Math.max(0, s.water - C.PUMP_RATE * dt);
      if (s.water >= C.SINK_AT && this.state !== 'countdown') {
        s.sinking = true;
        s.water = 1;
        this.emit({ type: 'sinking', team: s.team });
        if (this.state === 'play') this.finish(s.team === 'blue' ? 'red' : 'blue', 'sunk');
      }
      const target = Math.min(1, s.water) * C.SINK_LOWER;
      s.sink += (target - s.sink) * Math.min(1, dt * 0.8);
      s.list += ((s.water * 0.06) - s.list) * Math.min(1, dt * 0.5);
    } else {
      s.sinkT += dt;
      s.sink += dt * (0.35 + s.sinkT * 0.35);
      s.list += dt * 0.05;
    }
    for (const m of s.masts) if (m.fallen) m.fallT += dt;
    for (const c of s.cannons) {
      if (c.reload > 0) c.reload = Math.max(0, c.reload - dt);
      c.recoil = Math.max(0, c.recoil - dt * 3);
      if (!c.broken) {
        const [a, b] = c.baseCells();
        if (s.grid.hp[a] === 0 && s.grid.hp[b] === 0) this.breakCannon(c);
      }
    }
  }

  breakCannon(c) {
    if (c.broken) return;
    c.broken = true; c.hp = 0; c.rebuild = 0;
    if (c.manner) { c.manner.manning = null; c.manner = null; }
    this.emit({ type: 'cannonBroken', ship: c.ship.team, n: c.n, pos: c.ship.toWorld(c.pivot) });
  }

  // ---------- pirates ----------
  updatePirate(p, dt) {
    const ship = p.ship;
    if (!p.alive) {
      if (ship.sinking || this.state === 'over') return;
      p.respawnT -= dt;
      if (p.respawnT <= 0 && this.spawnPoint(ship, p)) {
        p.alive = true; p.health = 100; p.manning = null; p.lastHitBy = null;
        this.emit({ type: 'spawn', id: p.id });
      }
      return;
    }
    const inp = p.input;
    const frozen = this.state === 'countdown';

    // looking / aiming
    if (p.manning) {
      const c = p.manning;
      c.yaw = THREE.MathUtils.clamp(c.yaw + inp.dyaw, -C.YAW_LIMIT, C.YAW_LIMIT);
      c.pitch = THREE.MathUtils.clamp(c.pitch + inp.dpitch, C.PITCH_MIN, C.PITCH_MAX);
      p.yaw = c.yaw; p.pitch = c.pitch;
    } else {
      p.yaw += inp.dyaw;
      p.pitch = THREE.MathUtils.clamp(p.pitch + inp.dpitch, -1.45, 1.45);
    }
    inp.dyaw = 0; inp.dpitch = 0;

    // use: get on / off a cannon
    if (inp.use && !p.useLatch) {
      p.useLatch = true;
      if (p.manning) this.leaveCannon(p);
      else {
        const c = this.nearestCannon(p, 2.0);
        if (c && !c.broken && !c.manner) this.manCannon(p, c);
      }
    }
    if (!inp.use) p.useLatch = false;

    if (p.manning) {
      const c = p.manning;
      if (c.broken) { this.leaveCannon(p); }
      else {
        // stand behind the cannon
        const back = tmpV.set(-Math.sin(c.yaw) * 1.05, 0, -Math.cos(c.yaw) * 1.05);
        const want = tmpV2.set(c.pivot.x + back.x, (DECK_J + 1) * CELL, c.pivot.z + back.z);
        p.pos.lerp(want, Math.min(1, dt * 10));
        p.vel.set(0, 0, 0);
        p.onGround = true;
        if (inp.fire && !frozen && this.state !== 'over') this.fire(p, c);
      }
    }

    // repairing (hold)
    if (inp.repair && !p.manning && !frozen) this.doRepair(p, dt);
    else { p.repairT = 0; p.repairTarget = -1; }

    if (!p.manning) this.movePirate(p, dt, frozen);

    // into the sea?
    const wp = ship.toWorld(p.pos, tmpV3);
    const sea = waveHeight(wp.x, wp.z, this.t);
    if (wp.y < sea - 0.25) this.downPirate(p, 'sea');
    else if (p.health <= 0) this.downPirate(p, 'blast');
  }

  movePirate(p, dt, frozen) {
    const inp = p.input;
    const g = p.ship.grid;
    // input is relative to where the pirate looks
    let mx = frozen ? 0 : inp.mx, mz = frozen ? 0 : inp.mz;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    // forward is +z at yaw 0 (towards the enemy), right is -x
    const wx = sy * mz - cy * mx;
    const wz = cy * mz + sy * mx;
    const accel = p.onGround ? 14 : 3;
    const tx = wx * C.WALK, tz = wz * C.WALK;
    p.vel.x += (tx - p.vel.x) * Math.min(1, accel * dt);
    p.vel.z += (tz - p.vel.z) * Math.min(1, accel * dt);
    if (inp.jump && p.onGround && !frozen) { p.vel.y = C.JUMP; p.onGround = false; }
    p.vel.y -= C.GRAVITY * dt;
    if (p.vel.y < -30) p.vel.y = -30;
    if (p.onGround && Math.hypot(p.vel.x, p.vel.z) > 0.5) p.walkPhase += dt * 9;

    const steps = Math.ceil(Math.max(Math.abs(p.vel.x), Math.abs(p.vel.y), Math.abs(p.vel.z)) * dt / 0.2) || 1;
    const sdt = dt / steps;
    for (let s = 0; s < steps; s++) {
      this.moveAxis(p, g, 'x', p.vel.x * sdt);
      this.moveAxis(p, g, 'z', p.vel.z * sdt);
      p.onGround = false;
      this.moveAxis(p, g, 'y', p.vel.y * sdt);
    }
  }

  collides(g, ship, x, y, z) {
    const r = C.PIRATE_R;
    const [i0, j0, k0] = toCell(x - r, y + 0.02, z - r);
    const [i1, j1, k1] = toCell(x + r, y + C.PIRATE_H, z + r);
    for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      if (g.solid(i, j, k)) return true;
    }
    // masts
    for (const m of ship.masts) {
      if (m.fallen) continue;
      if (y > 12) continue;
      if (Math.hypot(x - m.x, z) < 0.32 + r) return true;
    }
    // cannons
    for (const c of ship.cannons) {
      if (c.broken) continue;
      if (Math.abs(x - c.pivot.x) < 0.45 + r && Math.abs(z - c.pivot.z) < 0.55 + r && y < c.pivot.y + 0.3) return true;
    }
    return false;
  }

  moveAxis(p, g, axis, d) {
    if (d === 0) return;
    const pos = p.pos;
    const old = pos[axis];
    pos[axis] += d;
    if (!this.collides(g, p.ship, pos.x, pos.y, pos.z)) return;
    if (axis !== 'y') {
      // try stepping up one block
      const oy = pos.y;
      if (p.onGround || p.vel.y <= 0.5) {
        pos.y = (Math.floor(oy / CELL + 0.001) + 1) * CELL + 0.001;
        if (pos.y - oy <= CELL + 0.01 && !this.collides(g, p.ship, pos.x, pos.y, pos.z)) { p.onGround = true; return; }
        pos.y = oy;
      }
      pos[axis] = old;
      p.vel[axis] = 0;
    } else {
      pos.y = old;
      if (d < 0) {
        // land exactly on the block top
        const top = Math.floor((old + d) / CELL + 1) * CELL;
        if (top <= old + 0.001 && !this.collides(g, p.ship, pos.x, top + 0.001, pos.z)) pos.y = top + 0.001;
        p.onGround = true;
      }
      p.vel.y = 0;
    }
  }

  nearestCannon(p, range) {
    let best = null, bd = range;
    for (const c of p.ship.cannons) {
      const d = Math.hypot(c.pivot.x - p.pos.x, c.pivot.z - p.pos.z);
      if (d < bd && Math.abs(c.pivot.y - (p.pos.y + 0.8)) < 1.6) { bd = d; best = c; }
    }
    return best;
  }
  manCannon(p, c) {
    c.manner = p; p.manning = c;
    p.repairT = 0;
    this.emit({ type: 'man', id: p.id });
  }
  leaveCannon(p) {
    const c = p.manning;
    if (c) {
      c.manner = null;
      // step back from the cannon
      p.pos.set(c.pivot.x - Math.sin(c.yaw) * 1.25, (DECK_J + 1) * CELL + 0.01, c.pivot.z - Math.cos(c.yaw) * 1.25);
      if (this.collides(p.ship.grid, p.ship, p.pos.x, p.pos.y, p.pos.z)) p.pos.y += CELL;
    }
    p.manning = null;
  }

  fire(p, c) {
    if (c.reload > 0 || c.broken) return;
    c.reload = C.RELOAD;
    c.recoil = 1;
    const ship = c.ship;
    const m = ship.toWorld(c.muzzleLocal(tmpV), new THREE.Vector3());
    const d = ship.dirToWorld(c.dirLocal(tmpV2), new THREE.Vector3());
    this.balls.push({ pos: m.clone(), vel: d.clone().multiplyScalar(C.CANNON_SPEED), team: p.team, owner: p, life: 4, under: -1 });
    p.stats.shots++;
    this.emit({ type: 'fire', pos: m, dir: d, team: p.team, id: p.id });
  }

  // ---------- repairs ----------
  findRepair(p) {
    // broken cannon first if close
    const ship = p.ship, g = ship.grid;
    for (const c of ship.cannons) {
      if (!c.broken) continue;
      const [a, b] = c.baseCells();
      if (g.hp[a] === 0 && g.hp[b] === 0) continue;  // needs its floor back first
      if (Math.hypot(c.pivot.x - p.pos.x, c.pivot.z - p.pos.z) < 2.2) return { kind: 'cannon', c };
    }
    const eye = tmpV.set(p.pos.x, p.pos.y + C.EYE, p.pos.z);
    const look = tmpV2.set(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
    let best = -1, bs = Infinity;
    const [ci, cj, ck] = toCell(eye.x, eye.y, eye.z);
    const R = Math.ceil(C.REPAIR_REACH / CELL);
    const c3 = new THREE.Vector3();
    for (let j = Math.max(0, cj - R); j <= Math.min(NY - 1, cj + R); j++)
      for (let k = Math.max(0, ck - R); k <= Math.min(NZ - 1, ck + R); k++)
        for (let i = Math.max(0, ci - R); i <= Math.min(NX - 1, ci + R); i++) {
          const n = idx(i, j, k);
          if (!g.type[n] || !g.repairable(n)) continue;
          cellCenter(i, j, k, c3);
          // don't rebuild a block inside a pirate
          let blocked = false;
          for (const q of this.pirates) {
            if (q.alive && q.ship === ship && Math.abs(c3.x - q.pos.x) < 0.55 && Math.abs(c3.z - q.pos.z) < 0.55 && c3.y > q.pos.y - 0.2 && c3.y < q.pos.y + C.PIRATE_H) blocked = true;
          }
          if (blocked) continue;
          const d = c3.distanceTo(eye);
          if (d > C.REPAIR_REACH) continue;
          const dir = c3.clone().sub(eye).normalize();
          const facing = p.isBot ? 0 : (1 - dir.dot(look)) * 3;
          const leak = (g.type[n] === HULL || g.type[n] === TRIM) && j < DECK_J ? -1.5 : 0;
          const s = d + facing + leak;
          if (s < bs) { bs = s; best = n; }
        }
    if (best >= 0) return { kind: 'block', n: best };
    return null;
  }

  doRepair(p, dt) {
    const job = this.findRepair(p);
    if (!job) { p.repairT = 0; p.repairTarget = -1; p.repairKind = null; return; }
    const key = job.kind === 'cannon' ? 1000000 + job.c.n : job.n;
    if (key !== p.repairTarget) { p.repairTarget = key; p.repairT = 0; }
    p.repairKind = job;
    p.repairT += dt;
    const need = job.kind === 'cannon' ? C.CANNON_REBUILD : C.REPAIR_TIME;
    if (Math.floor((p.repairT) / 0.3) !== Math.floor((p.repairT - dt) / 0.3)) {
      const at = job.kind === 'cannon' ? job.c.pivot : cellCenter(job.n % NX, Math.floor(job.n / (NX * NZ)), Math.floor(job.n / NX) % NZ, new THREE.Vector3());
      this.emit({ type: 'hammer', pos: p.ship.toWorld(at), id: p.id });
    }
    if (p.repairT >= need) {
      p.repairT = 0; p.repairTarget = -1;
      if (job.kind === 'cannon') {
        job.c.broken = false; job.c.hp = C.CANNON_HP; job.c.reload = 1;
        this.emit({ type: 'cannonFixed', ship: p.team, n: job.c.n });
      } else {
        p.ship.grid.restore(job.n);
        const at = cellCenter(job.n % NX, Math.floor(job.n / (NX * NZ)), Math.floor(job.n / NX) % NZ, new THREE.Vector3());
        this.emit({ type: 'repaired', pos: p.ship.toWorld(at), id: p.id });
      }
      p.stats.repairs++;
    }
  }

  // ---------- going down ----------
  downPirate(p, cause) {
    if (!p.alive) return;
    p.alive = false;
    if (p.manning) { p.manning.manner = null; p.manning = null; }
    p.respawnT = C.RESPAWN;
    p.stats.downs++;
    p.downCause = cause;
    let by = null;
    if (p.lastHitBy && this.t - p.lastHitT < 7 && p.lastHitBy.team !== p.team) {
      by = p.lastHitBy; by.stats.knockouts++;
    }
    const wp = p.ship.toWorld(tmpV.copy(p.pos).add(tmpV2.set(0, 0.9, 0)), new THREE.Vector3());
    this.emit({ type: 'down', id: p.id, team: p.team, cause, by: by ? by.id : null, pos: wp });
  }

  // ---------- cannonballs ----------
  updateBalls(dt) {
    const steps = 4;
    const sdt = dt / steps;
    for (let b = this.balls.length - 1; b >= 0; b--) {
      const ball = this.balls[b];
      let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        const from = ball.pos.clone();
        if (ball.under >= 0) {
          ball.vel.multiplyScalar(Math.pow(0.04, sdt));
          ball.vel.y -= 2 * sdt;
          ball.under += sdt;
          if (ball.under > 0.35) { dead = true; break; }
        } else {
          ball.vel.y -= C.GRAVITY_BALL * sdt;
        }
        ball.pos.addScaledVector(ball.vel, sdt);
        ball.life -= sdt;
        // hit a ship?
        for (const ship of Object.values(this.ships)) {
          const hit = this.traceShip(ship, from, ball.pos, ball);
          if (hit) { this.impact(ship, hit, ball); dead = true; break; }
        }
        if (dead) break;
        // hit the sea
        const sea = waveHeight(ball.pos.x, ball.pos.z, this.t);
        if (ball.under < 0 && ball.pos.y < sea) {
          ball.under = 0;
          this.emit({ type: 'splash', pos: ball.pos.clone().setY(sea), big: true });
        }
        if (ball.life <= 0 || ball.pos.y < -10) dead = true;
      }
      if (dead) this.balls.splice(b, 1);
    }
  }

  traceShip(ship, from, to, ball) {
    const a = ship.toLocal(from, new THREE.Vector3());
    const b = ship.toLocal(to, new THREE.Vector3());
    // quick reject: outside the ship's box
    const hx = NX * CELL / 2 + 1, hz = NZ * CELL / 2 + 1;
    if ((a.x < -hx && b.x < -hx) || (a.x > hx && b.x > hx) || (a.z < -hz && b.z < -hz) || (a.z > hz && b.z > hz)) return null;
    if (a.y > NY * CELL + 14 && b.y > NY * CELL + 14) return null;
    const len = a.distanceTo(b);
    const n = Math.max(1, Math.ceil(len / 0.15));
    const pt = new THREE.Vector3();
    for (let s = 1; s <= n; s++) {
      pt.lerpVectors(a, b, s / n);
      // pirates
      for (const p of this.pirates) {
        if (!p.alive || p.ship !== ship) continue;
        const dx = pt.x - p.pos.x, dz = pt.z - p.pos.z, dy = pt.y - (p.pos.y + 0.9);
        if (dx * dx + dz * dz < 0.5 * 0.5 && Math.abs(dy) < 1.0) return { local: pt.clone(), pirate: p };
      }
      // masts
      for (const m of ship.masts) {
        if (m.fallen) continue;
        if (Math.hypot(pt.x - m.x, pt.z) < 0.4 && pt.y > (DECK_J + 1) * CELL && pt.y < 14) return { local: pt.clone(), mast: m };
      }
      // cannons
      for (const c of ship.cannons) {
        if (c.broken) continue;
        if (pt.distanceTo(c.pivot) < 0.55) return { local: pt.clone(), cannon: c };
      }
      if (ship.grid.solidAt(pt.x, pt.y, pt.z)) return { local: pt.clone() };
    }
    return null;
  }

  impact(ship, hit, ball) {
    const g = ship.grid;
    const lp = hit.local;
    const broken = [];
    const shooter = ball.owner;
    const enemyHit = ship.team !== ball.team;
    if (enemyHit && shooter) shooter.stats.hits++;
    // blocks
    const R = C.BLAST_SOFT;
    const [i0, j0, k0] = toCell(lp.x - R, lp.y - R, lp.z - R);
    const [i1, j1, k1] = toCell(lp.x + R, lp.y + R, lp.z + R);
    const c3 = new THREE.Vector3();
    for (let j = Math.max(0, j0); j <= Math.min(NY - 1, j1); j++)
      for (let k = Math.max(0, k0); k <= Math.min(NZ - 1, k1); k++)
        for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) {
          const n = idx(i, j, k);
          if (!g.hp[n]) continue;
          const d = cellCenter(i, j, k, c3).distanceTo(lp);
          let dmg = 0;
          if (d < C.BLAST_HARD) dmg = 2; else if (d < R) dmg = Math.random() < 0.7 ? 1 : 0;
          if (dmg && g.damage(n, dmg)) broken.push({ n, type: g.type[n], pos: ship.toWorld(c3) });
        }
    for (const n of g.looseBlocks()) {
      const i = n % NX, k = Math.floor(n / NX) % NZ, j = Math.floor(n / (NX * NZ));
      broken.push({ n, type: g.type[n], pos: ship.toWorld(cellCenter(i, j, k, c3)), loose: true });
    }
    // cannons
    for (const c of ship.cannons) {
      if (c.broken) continue;
      const d = c.pivot.distanceTo(lp);
      if (hit.cannon === c) c.hp -= 3;
      else if (d < 1.1) c.hp -= 1;
      if (c.hp <= 0) this.breakCannon(c);
    }
    // masts
    if (hit.mast) {
      hit.mast.hp--;
      if (hit.mast.hp <= 0 && !hit.mast.fallen) {
        hit.mast.fallen = true;
        this.emit({ type: 'mastFall', ship: ship.team, mast: ship.masts.indexOf(hit.mast) });
      }
    }
    // pirates: direct hit or blast push
    for (const p of this.pirates) {
      if (!p.alive || p.ship !== ship) continue;
      const centre = tmpV.set(p.pos.x, p.pos.y + 0.9, p.pos.z);
      const d = centre.distanceTo(lp);
      if (hit.pirate === p) {
        p.health = 0;
        if (shooter && shooter.team !== p.team) { p.lastHitBy = shooter; p.lastHitT = this.t; }
        p.vel.set(0, 0, 0);
        continue;
      }
      if (d < C.BLAST_PUSH) {
        const f = 1 - d / C.BLAST_PUSH;
        const dir = tmpV2.copy(centre).sub(lp); dir.y = Math.max(dir.y, 0.2);
        dir.normalize();
        if (p.manning) this.leaveCannon(p);
        p.vel.addScaledVector(dir, C.BLAST_PUSH_SPEED * f);
        p.vel.y += 3.5 * f;
        p.onGround = false;
        p.health -= 55 * f;
        if (shooter && shooter.team !== p.team) { p.lastHitBy = shooter; p.lastHitT = this.t; }
      }
    }
    const wpos = ship.toWorld(lp);
    this.emit({ type: 'impact', pos: wpos, ship: ship.team, broken, team: ball.team, pirate: !!hit.pirate, by: shooter ? shooter.id : null });
    for (const b of broken) this.debris.push({ pos: b.pos.clone(), vel: new THREE.Vector3((Math.random() - 0.5) * 6, 3 + Math.random() * 5, (Math.random() - 0.5) * 6).add(wpos.clone().sub(b.pos).multiplyScalar(-2)), type: b.type, team: ship.team, life: 4, rot: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), spin: new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10), floating: false });
  }

  updateDebris(dt) {
    for (let n = this.debris.length - 1; n >= 0; n--) {
      const d = this.debris[n];
      d.life -= dt;
      if (d.life <= 0) { this.debris.splice(n, 1); continue; }
      const sea = waveHeight(d.pos.x, d.pos.z, this.t);
      if (d.pos.y < sea) {
        if (!d.floating) { d.floating = true; this.emit({ type: 'splash', pos: d.pos.clone().setY(sea), big: false }); }
        d.vel.multiplyScalar(Math.pow(0.1, dt));
        d.vel.y += (sea - d.pos.y) * 8 * dt;
        d.spin.multiplyScalar(Math.pow(0.2, dt));
      } else d.vel.y -= 12 * dt;
      d.pos.addScaledVector(d.vel, dt);
      d.rot.addScaledVector(d.spin, dt);
    }
    if (this.debris.length > 400) this.debris.splice(0, this.debris.length - 400);
  }

  // scoreboard numbers
  teamStats(team) {
    const ps = this.pirates.filter(p => p.team === team);
    return {
      knockouts: ps.reduce((a, p) => a + p.stats.knockouts, 0),
      hits: ps.reduce((a, p) => a + p.stats.hits, 0),
      shots: ps.reduce((a, p) => a + p.stats.shots, 0),
      repairs: ps.reduce((a, p) => a + p.stats.repairs, 0),
    };
  }
}
