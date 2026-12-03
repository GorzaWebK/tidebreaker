// The match: a ring of ships, their crews, cannons, guns, planks, kegs and the player cannon.
// No drawing code in here, so the same rules can later run on an online host.
import * as THREE from 'three';
import * as C from './config.js';
import { ShipGrid, shipSpec, HULL, DECK, RAIL, TRIM, STAIR, FLOOR } from './shipgrid.js';
import { waveHeight } from './waves.js';

const { CELL, NY, DECK_J } = C;
const V = () => new THREE.Vector3();
const tA = V(), tB = V(), tC = V(), tD = V();
const tQ = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export const NAMES = [
  'Salty Sam', 'Barnacle Bea', 'Gully', 'Old Pip', 'Mags', 'Finn', 'Doubloon Dot', 'Scurvy Sid', 'Red Rosa', 'Bilge',
  'Hook-Eye Hal', 'Pegs', 'Nell', 'Cutlass Cass', 'Captain Rook', 'Squid', 'Mad Meg', 'Tiny Tom', 'Bosun Bo', 'Lucky Lou',
  'Patch', 'Wobbly Will', 'Crab', 'Ruby', 'Jonah', 'Marlin', 'Skipper', 'Gale', 'Pickles', 'Inky', 'Shanty', 'Kipper',
];

// ---------------- ships ----------------
export class Ship {
  constructor(match, id, n, layout) {
    this.match = match;
    this.id = id;
    this.name = C.SHIP_NAMES[id];
    this.spec = shipSpec(layout.nx, layout.nz, layout.cannons);
    this.grid = new ShipGrid(this.spec);
    const th = -Math.PI / 2 + id * Math.PI * 2 / n;
    this.cx = Math.cos(th) * layout.radius;
    this.cz = Math.sin(th) * layout.radius;
    this.yaw = Math.atan2(-Math.cos(th), -Math.sin(th));
    this.pos = V(); this.quat = new THREE.Quaternion();
    this.matrix = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.invQuat = new THREE.Quaternion();
    this.len = this.grid.nx * CELL; this.wid = this.grid.nz * CELL;
    this.planks = [];
    this.plankVersion = 0;
    this.health = 1; this.healthT = 0;
    this.out = false; this.outT = 0; this.sink = 0; this.list = 0;
    this.buildGear();
    this.updateTransform(0);
  }

  floorTop(i) { return (this.grid.floorLayer(i) + 1) * CELL; }
  at(i, k, y) { return V().set(this.grid.colX(i), y, this.grid.colZ(k)); }

  buildGear() {
    const g = this.grid, s = this.spec;
    this.gear = [];
    const add = o => { o.ship = this; o.broken = false; o.maxHp = o.hp; this.gear.push(o); return o; };
    const floorCells = (i0, i1, k0, k1, j) => {
      const out = [];
      for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) if (g.type[g.idx(i, j, k)]) out.push(g.idx(i, j, k));
      return out;
    };
    // cannons
    this.cannons = s.cannonI.map((i, n) => add({
      kind: 'cannon', n, i, hp: C.GEAR_HP.cannon, r: 0.6, h: 0.9,
      pos: V().set((i + 1) * CELL - g.nx * CELL / 2, (DECK_J + 1) * CELL, g.colZ(g.nz - 3) + CELL * 0.4),
      pivot: V().set((i + 1) * CELL - g.nx * CELL / 2, (DECK_J + 1) * CELL + 0.55, g.colZ(g.nz - 3) + CELL * 0.4),
      floor: floorCells(i, i + 1, g.nz - 4, g.nz - 3, DECK_J),
      yaw: 0, pitch: 0.08, reload: 0, manner: null, recoil: 0, ammo: 'round',
    }));
    // player cannon on the forecastle
    {
      const { i, k } = s.pcannon, j = g.floorLayer(i);
      this.pcannon = add({
        kind: 'pcannon', i, hp: C.GEAR_HP.pcannon, r: 0.85, h: 1.3,
        pos: V().set((i + 0.5) * CELL - g.nx * CELL / 2, (j + 1) * CELL, g.colZ(k)),
        floor: floorCells(i - 1, i + 1, k - 1, k + 1, j),
        yaw: 0, pitch: 0.6, cooldown: 0, occupant: null,
      });
      this.pcannon.mouth = V();
    }
    // plank barrels in the hold
    this.barrels = s.barrels.map(({ i, k }) => add({ kind: 'barrel', i, hp: C.GEAR_HP.barrel, stock: C.BARREL_STOCK, refill: 0, r: 0.4, h: 1.0, pos: V().set(g.colX(i), CELL, g.colZ(k)), floor: floorCells(i, i, k, k, 0) }));
    // weapon rack on deck
    {
      const { i, k } = s.rack, j = g.floorLayer(i);
      this.rack = add({ kind: 'rack', i, hp: C.GEAR_HP.rack, r: 0.7, h: 1.6, pos: V().set(g.colX(i), (j + 1) * CELL, g.colZ(k)), floor: floorCells(i - 1, i + 1, k, k, j) });
    }
    // respawn platforms
    this.platforms = s.platforms.map(({ i, k }, n) => {
      const j = n === 2 ? 0 : g.floorLayer(i);
      return add({ kind: 'platform', i, hp: C.GEAR_HP.platform, r: 0, h: 0.15, pos: V().set(g.colX(i), (j + 1) * CELL, g.colZ(k)), floor: floorCells(i - 1, i, k - 1, k, j) });
    });
    // masts (the main one has a crow's nest)
    this.masts = s.masts.map((i, n) => add({
      kind: 'mast', n, i, hp: C.GEAR_HP.mast, r: 0.3, h: 14,
      pos: V().set((i + 0.5) * CELL - g.nx * CELL / 2 + CELL / 2, CELL, 0),
      floor: [], fallT: 0, nestY: n === 0 ? (DECK_J + 1) * CELL + (g.nx > 40 ? 9.6 : 8.4) : null,
    }));
    // the powder keg, stored in the hold
    const ks = s.kegSpot;
    this.keg = { home: this, ship: this, state: 'stored', pos: V().set(g.colX(ks.i), CELL, g.colZ(ks.k)), vel: V(), carrier: null, fuse: 0, lighter: null };
  }

  // ships sit dead still on the water (only a ship that's out tips over and sinks)
  updateTransform(t) {
    this.pos.set(this.cx, C.SHIP_BASE_Y - this.sink, this.cz);
    const qYaw = tQ.setFromAxisAngle(UP, this.yaw);
    const qList = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -this.list);
    this.quat.copy(qYaw).multiply(qList);
    this.matrix.compose(this.pos, this.quat, new THREE.Vector3(1, 1, 1));
    this.inv.copy(this.matrix).invert();
    this.invQuat.copy(this.quat).invert();
  }
  toWorld(v, out = V()) { return out.copy(v).applyMatrix4(this.matrix); }
  toLocal(v, out = V()) { return out.copy(v).applyMatrix4(this.inv); }
  dirToWorld(v, out = V()) { return out.copy(v).applyQuaternion(this.quat); }
  dirToLocal(v, out = V()) { return out.copy(v).applyQuaternion(this.invQuat); }

  // inside this ship's box (with a margin)?
  near(local, m = 0.6) {
    return Math.abs(local.x) < this.len / 2 + m && Math.abs(local.z) < this.wid / 2 + m && local.y > -0.5 && local.y < NY * CELL + 1;
  }

  updateHealth() {
    const pts = this.grid.hpSum() + this.planks.length * C.PLANK_WORTH * 5;
    this.health = Math.min(1, pts / this.grid.hpTotal);
  }

  intactPlatforms() { return this.platforms.filter(p => !p.broken); }
}

// ---------------- pirates ----------------
export class Pirate {
  constructor(id, home, name, isBot) {
    this.id = id; this.home = home; this.ship = home; this.name = name; this.isBot = isBot;
    this.pos = V(); this.vel = V(); this.yaw = 0; this.pitch = 0;
    this.input = { mx: 0, mz: 0, jump: false, fire: false, aim: false, use: false, alt: false, place: false, sprint: false, crouch: false, slot: 0, dyaw: 0, dpitch: 0, bomb: false };
    this.crouch = false;
    this.latch = {};
    // nestKOs: musket knockouts from the crow's nest; slashKOs: cutlass knockouts; zips: ropes ridden (for challenges)
    this.stats = { shots: 0, hits: 0, knockouts: 0, planks: 0, kegs: 0, blocks: 0, downs: 0, nestKOs: 0, slashKOs: 0, zips: 0 };
    this.alive = false; this.out = false; this.respawnT = 0.2 + id * 0.03;
    this.manning = null; this.inPC = null; this.inNest = null; this.flying = false;
    this.flyPos = V(); this.flyVel = V(); this.flyFrom = null; this.flyT = 0;
    this.onGround = false; this.health = 100; this.lastHitBy = null; this.lastHitT = -99;
    this.primary = 'musket'; this.slot = 'primary';
    this.reload = { musket: 0, blunderbuss: 0, flintlock: 0, cutlass: 0, hook: 0 };
    this.hooks = C.HOOKS_PER_GAME; this.zip = null; this.swingT = 0; this.bombs = C.BOMB.perLife;
    this.planks = 0; this.keg = null; this.defuseT = 0; this.walkPhase = 0;
    this.cosmetics = { hat: id % 3 === 0 ? 'tricorn' : 'bandana' };
    // online: a pirate steered from another computer. Its player moves it there and sends where it
    // is; the host only steps in (and bumps tp) when it moves them itself, like a respawn.
    this.remote = null; this.netPos = null; this.netVel = V(); this.netShip = -1; this.netTp = 0; this.netGround = true;
    this.tp = 0;
  }
  gun() { return this.slot === 'primary' ? this.primary : this.slot === 'secondary' ? 'flintlock' : this.slot; }
  get bodyH() { return this.crouch ? C.CROUCH_H : C.PIRATE_H; }
  get eyeH() { return this.crouch ? C.CROUCH_EYE : C.EYE; }
  edge(name) {
    const v = !!this.input[name];
    const was = !!this.latch[name];
    this.latch[name] = v;
    return v && !was;
  }
}

// ---------------- the match ----------------
export class Match {
  constructor(opts = {}) {
    this.n = opts.ships || 2;
    this.mode = C.MODES.includes(opts.mode) ? opts.mode : 'classic';
    if (this.mode === 'mega' && !C.MEGA[this.n]) this.mode = 'classic';
    this.layout = C.layoutFor(this.n, this.mode);
    this.difficulty = opts.difficulty || 'normal';
    this.ships = [];
    for (let s = 0; s < this.n; s++) this.ships.push(new Ship(this, s, this.n, this.layout));
    // team games: two fleets, each half of the ring (2v2 with 4 ships, 3v3 with 6)
    this.teams = !!opts.teams && this.n >= 4;
    for (const s of this.ships) s.team = this.teams ? Math.floor(s.id / (this.n / 2)) : null;
    this.pirates = [];
    this.balls = []; this.bombs = []; this.debris = []; this.events = [];
    this.t = 0; this.time = 0;
    // optional warm-up first: everyone runs about with instant reloads, then the ships are put back as new
    this.warmup = opts.warmup || 0;
    // bots off: the bot seats stay empty (nobody spawns there) until a real player takes one
    this.noBots = !!opts.noBots;
    this.ropes = []; this.ropeId = 0;   // ziplines between ships
    // weather: kind is 'clear', 'fog' or 'rain'; amount fades 0..1; night fades in late in a match
    this.weather = { kind: 'clear', amount: 0, t: 0, next: opts.endless ? Infinity : C.WEATHER_FIRST, until: 0 };
    this.night = 0;
    this.state = this.warmup > 0 ? 'warmup' : 'countdown'; this.countdown = opts.countdown ?? 3.5; this.overT = 0; this.winner = null;
    // the tutorial never ends on its own: no clock, nobody wins
    this.endless = !!opts.endless;
    const names = NAMES.slice().sort(() => Math.random() - 0.5);
    let id = 0;
    const humanShip = opts.spectate ? -1 : (opts.humanShip ?? 0);
    for (const ship of this.ships) {
      for (let c = 0; c < this.layout.crew; c++) {
        // online games pass the whole crew list so every computer has the same pirates
        const r = opts.roster ? opts.roster[id] : null;
        if (r) {
          const p = new Pirate(id++, ship, r.name, !!r.bot);
          p.isLocal = !!r.local; p.primary = r.primary || 'musket';
          if (r.cos) p.cosmetics = { ...r.cos };
          this.pirates.push(p);
          continue;
        }
        const human = ship.id === humanShip && c === 0;
        const p = new Pirate(id++, ship, human ? (opts.playerName || 'You') : names.pop(), !human);
        p.isLocal = human;
        if (human && opts.cosmetics) p.cosmetics = { ...opts.cosmetics };
        if (!human) p.primary = Math.random() < 0.5 ? 'musket' : 'blunderbuss';
        this.pirates.push(p);
      }
    }
    // bots off: the bot seats stay empty (nobody spawns there) until a real player takes one
    if (this.noBots) for (const p of this.pirates) if (p.isBot) this.emptySeat(p);
    for (const s of this.ships) s.updateHealth();
  }

  emit(e) { this.events.push(e); }
  aliveShips() { return this.ships.filter(s => !s.out); }

  // ======================= main loop =======================
  update(dt) {
    this.events.length = 0;
    // chat lines said between ticks go out with this one
    if (this.saidQueue && this.saidQueue.length) { for (const e of this.saidQueue) this.emit(e); this.saidQueue.length = 0; }
    this.t += dt;
    for (const s of this.ships) s.updateTransform(this.t);
    if (this.state === 'warmup') {
      this.warmup -= dt;
      for (const s of this.ships) { for (const c of s.cannons) c.reload = 0; s.pcannon.cooldown = 0; }
      for (const p of this.pirates) for (const k in p.reload) p.reload[k] = 0;
      if (this.warmup <= 0) this.endWarmup();
    } else if (this.state === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) { this.state = 'play'; this.emit({ type: 'start' }); }
    } else if (this.state === 'play') {
      this.time += dt;
      this.updateWeather(dt);
      if (!this.endless && this.time >= C.MATCH_TIME) {
        this.finish(this.leader(), 'time');
      }
    } else this.overT += dt;

    for (const p of this.pirates) this.updatePirate(p, dt);
    for (const s of this.ships) this.updateShip(s, dt);
    this.updateBalls(dt);
    this.updateBombs(dt);
    this.updateDebris(dt);
    this.updateRopes();
    if (this.state === 'play' && !this.endless) this.checkWin();
  }

  // the health a ship is out at: 10% all match, then after nightfall it rises towards SINK_TO
  sinkAt() {
    const f = Math.max(0, Math.min(1, (this.time - C.NIGHT_AT) / (C.MATCH_TIME - C.NIGHT_AT)));
    return this.endless ? C.OUT_AT : C.OUT_AT + (C.SINK_TO - C.OUT_AT) * f;
  }

  // same side? (same crew, or same team in team games). Pirates or ships.
  // Friendly fire: guns, cutlasses and cannonballs never hurt your own side. Kegs hurt everyone near them.
  friends(a, b) {
    if (!a || !b) return false;
    const sa = a.home || a, sb = b.home || b;
    return sa === sb || (sa.team != null && sa.team === sb.team);
  }

  emptySeat(p) {
    p.absent = true; p.alive = false; p.out = true; p.respawnT = Infinity;
    p.manning = p.inPC = p.inNest = null; p.flying = false;
    if (p.keg) this.dropKeg(p);
  }
  fillSeat(p) { p.absent = false; p.out = false; p.respawnT = 0; this.spawn(p); }

  updateWeather(dt) {
    const w = this.weather, rnd = (a, b) => a + Math.random() * (b - a);
    if (w.kind === 'clear' && this.time >= w.next) {
      w.kind = Math.random() < 0.5 ? 'fog' : 'rain'; w.until = this.time + rnd(...C.WEATHER_LAST);
      this.emit({ type: 'weather', kind: w.kind });
    }
    if (w.kind !== 'clear') {
      const fadingOut = this.time > w.until;
      w.amount = Math.max(0, Math.min(1, w.amount + (fadingOut ? -dt : dt) / C.WEATHER_FADE));
      if (fadingOut && w.amount <= 0) { this.emit({ type: 'weather', kind: 'clear', was: w.kind }); w.kind = 'clear'; w.next = this.time + rnd(...C.WEATHER_GAP); }
    }
    this.night = this.endless ? 0 : Math.max(0, Math.min(1, (this.time - C.NIGHT_AT) / C.NIGHT_FADE));
    if (this.time >= C.NIGHT_AT && !this.nightCalled && !this.endless) { this.nightCalled = true; this.emit({ type: 'nightfall' }); }
  }
  // how far you can see, 1 on a clear day: bots use it so fog and night hide you from them too
  visibility() {
    const w = this.weather, a = w.amount;
    const v = w.kind === 'fog' ? 1 - 0.65 * a : w.kind === 'rain' ? 1 - 0.35 * a : 1;
    return v * (1 - 0.4 * this.night);
  }

  // the warm-up is over: put every ship, keg and pirate back to how a match starts, and clear the scores
  endWarmup() {
    this.warmup = 0;
    for (const s of this.ships) {
      s.grid.reset();
      s.planks = []; s.plankVersion++;
      for (const g of s.gear) { g.broken = false; g.hp = g.maxHp; if (g.kind === 'mast') g.fallT = 0; }
      for (const c of s.cannons) { c.reload = 0; c.manner = null; c.recoil = 0; c.yaw = 0; c.pitch = 0.08; }
      Object.assign(s.pcannon, { cooldown: 0, occupant: null, yaw: 0, pitch: 0.6 });
      const k = s.keg, ks = s.spec.kegSpot, g = s.grid;
      Object.assign(k, { ship: s, state: 'stored', carrier: null, fuse: 0, lighter: null });
      k.pos.set(g.colX(ks.i), C.CELL, g.colZ(ks.k)); k.vel.set(0, 0, 0);
      s.health = 1; s.out = false; s.sink = 0; s.list = 0; s.lastCalled = false;
    }
    this.balls.length = 0; this.ropes.length = 0; this.bombs.length = 0;
    for (const p of this.pirates) {
      p.hooks = C.HOOKS_PER_GAME; p.zip = null;
      p.manning = p.inPC = p.inNest = null; p.keg = null; p.flying = false; p.planks = 0;
      if (p.absent) continue;
      p.out = false;
      for (const k in p.stats) p.stats[k] = 0;
      p.downBy = null;
      this.spawn(p);
    }
    this.state = 'countdown'; this.countdown = 3.5;
    this.emit({ type: 'warmupOver' });
  }

  finish(winner, why) {
    if (this.state === 'over') return;
    this.state = 'over'; this.winner = winner; this.why = why;
    this.emit({ type: 'over', winner: winner ? winner.id : null, why });
  }

  checkWin() {
    // a crew down to its very last pirate: call it out once
    for (const s of this.ships) {
      if (s.out || s.lastCalled) continue;
      const crew = this.pirates.filter(p => p.home === s && !p.absent);
      const left = crew.filter(p => !p.out);
      if (crew.length > 1 && left.length === 1) { s.lastCalled = true; this.emit({ type: 'lastPirate', id: left[0].id, ship: s.id }); }
    }
    if (this.mode === 'deathmatch') {
      const target = this.dmTarget(), sc = this.dmScores();
      const best = sc.sort((a, b) => b.ko - a.ko)[0];
      if (best && best.ko >= target) this.finish(best.ship, 'kills');
      return;
    }
    for (const s of this.ships) {
      if (s.out) continue;
      // empty seats (bots off) don't count: a ship nobody sails can only be wrecked
      const crew = this.pirates.filter(p => p.home === s && !p.absent);
      if (crew.length && crew.every(p => p.out)) this.knockOutShip(s, 'crew');
    }
    const left = this.aliveShips();
    if (this.teams) {
      // last fleet afloat: its healthiest ship stands for the team
      const fleets = new Set(left.map(s => s.team));
      if (fleets.size <= 1) this.finish(left.sort((a, b) => b.health - a.health)[0] || null, left.length ? 'last' : 'none');
      return;
    }
    if (left.length <= 1) this.finish(left[0] || null, left.length ? 'last' : 'none');
  }

  // deathmatch: knockouts a crew (or fleet) needs, and everyone's score. Each entry stands for one crew,
  // or in team games one fleet (its first ship)
  dmTarget() { return Math.round(C.DM_TARGET[this.n] * (this.teams ? 1.5 : 1)); }
  dmScores() {
    const out = [];
    for (const s of this.ships) {
      const ko = this.pirates.filter(p => p.home === s).reduce((a, p) => a + p.stats.knockouts, 0);
      const key = this.teams ? s.team : s.id;
      let e = out.find(x => x.key === key);
      if (!e) out.push(e = { key, ship: s, ko: 0 });
      e.ko += ko;
    }
    return out;
  }

  // when time runs out: the healthiest ship, or in team games the fleet with the most ship left between them
  leader() {
    if (this.mode === 'deathmatch') return this.dmScores().sort((a, b) => b.ko - a.ko)[0]?.ship || null;
    const left = this.aliveShips().sort((a, b) => b.health - a.health);
    if (!this.teams) return left[0] || null;
    const sum = t => left.filter(s => s.team === t).reduce((a, s) => a + s.health, 0);
    const best = sum(0) >= sum(1) ? 0 : 1;
    return left.find(s => s.team === best) || null;
  }

  knockOutShip(s, why) {
    if (s.out) return;
    s.out = true; s.outT = 0; s.why = why;
    for (const p of this.pirates) {
      if (p.home !== s) continue;
      if (p.alive) this.downPirate(p, 'ship');
      p.out = true;
    }
    this.emit({ type: 'shipOut', ship: s.id, why });
  }

  // ======================= ships =======================
  updateShip(s, dt) {
    for (const b of s.barrels) {
      if (b.stock >= C.BARREL_STOCK) { b.refill = 0; continue; }
      if (this.state === 'warmup') { b.stock = C.BARREL_STOCK; continue; }
      b.refill += dt;
      if (b.refill >= C.BARREL_REFILL) { b.refill = 0; b.stock++; }
    }
    s.healthT -= dt;
    if (s.healthT <= 0) {
      s.healthT = 0.25;
      s.updateHealth();
      if (!s.out && this.state === 'play' && this.mode !== 'deathmatch' && s.health <= this.sinkAt()) this.knockOutShip(s, 'wrecked');
    }
    if (s.out) {
      s.outT += dt;
      s.sink += dt * (0.25 + s.outT * 0.3);
      s.list = Math.min(0.35, s.list + dt * 0.04);
    }
    for (const c of s.cannons) {
      if (c.reload > 0) c.reload = Math.max(0, c.reload - dt);
      c.recoil = Math.max(0, c.recoil - dt * 3);
    }
    if (s.pcannon.cooldown > 0) s.pcannon.cooldown = Math.max(0, s.pcannon.cooldown - dt);
    // gear falls off when the floor under it is gone
    for (const g of s.gear) {
      if (g.broken || !g.floor.length) continue;
      if (g.floor.every(n => s.grid.hp[n] === 0)) this.breakGear(g, null);
    }
    for (const m of s.masts) if (m.broken) m.fallT += dt;
    this.updateKeg(s.keg, dt);
  }

  breakGear(g, by) {
    if (g.broken) return;
    // deathmatch: respawn platforms can't be smashed, so nobody is ever out for good
    if (g.kind === 'platform' && this.mode === 'deathmatch') { g.hp = g.maxHp; return; }
    g.broken = true; g.hp = 0;
    const s = g.ship;
    if (g.kind === 'cannon' && g.manner) { g.manner.manning = null; g.manner = null; }
    if (g.kind === 'pcannon' && g.occupant) { g.occupant.inPC = null; g.occupant = null; }
    if (g.kind === 'mast') {
      for (const p of this.pirates) if (p.inNest === g) { p.inNest = null; p.vel.set(0, 0, 0); p.onGround = false; }
    }
    if (by && !this.friends(by, s)) by.stats.blocks += 6;
    this.emit({ type: 'gearBroken', ship: s.id, kind: g.kind, n: g.n, pos: s.toWorld(tA.copy(g.pos).add(tB.set(0, 0.5, 0))) });
  }

  // ======================= pirates =======================
  spawn(p) {
    const plats = p.home.intactPlatforms();
    if (!plats.length) return false;
    // the platform with the fewest of our crew standing on it
    const crowd = pl => this.pirates.filter(q => q !== p && q.alive && q.ship === p.home && q.pos.distanceTo(pl.pos) < 1.2).length;
    const least = Math.min(...plats.map(crowd));
    const free = plats.filter(pl => crowd(pl) === least);
    const pl = free[(Math.random() * free.length) | 0];
    p.ship = p.home;
    p.pos.copy(pl.pos).add(tA.set((Math.random() - 0.5) * 0.3, 0.16, (Math.random() - 0.5) * 0.3));
    // if something (or someone) is in the way, shuffle to a clear spot that still has floor under it
    const crowded = () => this.pirates.some(q => q !== p && q.alive && q.ship === p.home && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 0.6 && Math.abs(q.pos.y - p.pos.y) < 1.5);
    if (this.collides(p.ship, p.pos.x, p.pos.y, p.pos.z) || crowded()) {
      const base = p.pos.clone();
      for (let n = 0; n < 40; n++) {
        p.pos.copy(base).add(tA.set((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.6));
        if (!this.collides(p.ship, p.pos.x, p.pos.y, p.pos.z) && p.ship.grid.solidAt(p.pos.x, p.pos.y - 0.3, p.pos.z) && !crowded()) break;
        p.pos.copy(base);
      }
    }
    p.vel.set(0, 0, 0); p.yaw = 0; p.pitch = 0; p.tp++;
    p.alive = true; p.health = 100; p.flying = false; p.manning = p.inPC = p.inNest = null; p.crouch = false;
    p.planks = 0; p.keg = null; p.lastHitBy = null; p.bombs = C.BOMB.perLife;
    for (const k in p.reload) p.reload[k] = 0;
    this.emit({ type: 'spawn', id: p.id });
    return true;
  }

  updatePirate(p, dt) {
    if (p.absent) return;
    if (p.swingT > 0) p.swingT = Math.max(0, p.swingT - dt);
    for (const k in p.reload) if (p.reload[k] > 0) p.reload[k] = Math.max(0, p.reload[k] - dt);
    if (!p.alive) {
      if (p.out || this.state === 'over') return;
      p.respawnT -= dt;
      if (p.respawnT <= 0) {
        if (!this.spawn(p)) { p.out = true; this.emit({ type: 'out', id: p.id }); }
      }
      return;
    }
    const inp = p.input;
    const frozen = this.state === 'countdown' || this.state === 'over';

    // ---- looking / aiming ----
    if (p.manning) {
      const c = p.manning;
      if (inp.slot >= 1 && inp.slot <= C.AMMO.length && c.ammo !== C.AMMO[inp.slot - 1]) { c.ammo = C.AMMO[inp.slot - 1]; this.emit({ type: 'ammo', id: p.id, ammo: c.ammo }); }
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
    inp.dyaw = 0; inp.dpitch = 0;

    if (p.flying) { this.updateFlight(p, dt); return; }

    // ---- buttons ----
    if (inp.slot >= 1 && inp.slot <= C.SLOTS.length && !p.manning) p.slot = C.SLOTS[inp.slot - 1];
    inp.slot = 0;
    if (p.zip) { this.updateZip(p, dt); return; }
    if (p.edge('use')) this.use(p);
    const altEdge = p.edge('alt');
    if (p.keg && altEdge && !frozen && !p.inPC) this.lightKeg(p);
    else if (inp.alt && !p.keg) this.tryDefuse(p, dt);
    else p.defuseT = 0;
    if (p.edge('place') && !frozen) this.placePlank(p);
    if (p.edge('bomb') && !frozen && !p.manning && !p.inPC && !p.keg) this.throwBomb(p);
    if (inp.fire && !frozen) {
      if (p.manning) this.fireCannon(p, p.manning);
      else if (p.inPC) { if (p.edge('fire')) this.launch(p, p.inPC); }
      else if (!p.keg) {
        const id = p.gun();
        if (id === 'cutlass') this.swing(p);
        else if (id === 'hook') { if (p.edge('fire')) this.shootHook(p); }
        else this.fireGun(p);
      }
    }
    if (!inp.fire) p.latch.fire = false;

    // ---- moving ----
    if (p.manning || p.inPC || p.inNest) p.crouch = false;
    if (p.manning) {
      const c = p.manning;
      if (c.broken) this.leave(p);
      else {
        const want = tA.set(c.pivot.x - Math.sin(c.yaw) * 1.05, c.pos.y + 0.001, c.pivot.z - Math.cos(c.yaw) * 1.05);
        p.pos.lerp(want, Math.min(1, dt * 10)); p.vel.set(0, 0, 0); p.onGround = true;
      }
    } else if (p.inPC) {
      const c = p.inPC;
      if (c.broken) this.leave(p);
      else { p.pos.set(c.pos.x, c.pos.y + 0.4, c.pos.z); p.vel.set(0, 0, 0); }
    } else if (p.inNest) {
      const m = p.inNest;
      p.pos.set(m.pos.x + 0.35, m.nestY, 0.2); p.vel.set(0, 0, 0); p.onGround = true;
    } else if (p.remote) this.moveRemote(p, dt);
    else this.movePirate(p, dt, frozen);

    // ---- into the sea? ----
    const wp = p.ship.toWorld(p.pos, tC);
    // inside the hull (standing in the hold) the walls keep the sea out
    const inHull = p.ship.near(p.pos, -0.3) && p.pos.y > 0.3;
    if (!inHull && wp.y < waveHeight(wp.x, wp.z, this.t) - 0.15) this.downPirate(p, 'sea');
    else if (p.health <= 0) this.downPirate(p, 'blast');
  }

  // ---------- interacting ----------
  // what pressing E would do right now (also used to show the prompt)
  useTarget(p) {
    if (p.manning || p.inPC) return { kind: 'leave' };
    if (p.inNest) return { kind: 'down' };
    const s = p.ship;
    if (p.keg) {
      const pc = s.pcannon;
      if (!pc.broken && !pc.occupant && pc.cooldown <= 0 && Math.hypot(pc.pos.x - p.pos.x, pc.pos.z - p.pos.z) < C.REACH + 0.5 && Math.abs(pc.pos.y - p.pos.y) < 1.3) return { kind: 'pcannonKeg', thing: pc };
      return { kind: 'dropKeg' };
    }
    let best = null, bd = C.REACH;
    // a bot can say which thing it's after, so a nearby player cannon doesn't steal the press
    const consider = (thing, kind, d) => { if (thing === p.useWant) d -= 5; if (d < bd) { bd = d; best = { thing, kind }; } };
    const hd = o => Math.hypot(o.x - p.pos.x, o.z - p.pos.z);
    const level = o => Math.abs(o.y - p.pos.y) < 1.3;
    for (const g of s.gear) {
      if (g.broken || (g.kind !== 'mast' && !level(g.pos))) continue;
      if (g.kind === 'cannon' && !g.manner) consider(g, 'cannon', hd(g.pos));
      if (g.kind === 'pcannon' && !g.occupant) consider(g, 'pcannon', hd(g.pos) - 0.5);
      if (g.kind === 'barrel') consider(g, 'barrel', hd(g.pos));
      if (g.kind === 'rack') consider(g, 'rack', hd(g.pos));
      if (g.kind === 'mast' && g.nestY && Math.abs(p.pos.y - (DECK_J + 1) * CELL) < 0.6 && !this.pirates.some(q => q.inNest === g)) consider(g, 'mast', hd(g.pos) + 0.2);
    }
    for (const sh of this.ships) {
      const k = sh.keg;
      if (k.ship === s && (k.state === 'stored' || k.state === 'placed') && Math.abs(k.pos.y - p.pos.y) < 1.3) consider(k, 'keg', hd(k.pos) - 0.3);
    }
    // either end of a zipline
    for (const r of this.ropes) for (const end of ['a', 'b']) {
      const e = r[end];
      if (e.ship === s && Math.abs(e.stand.y - p.pos.y) < 1.6) consider(r, end === 'a' ? 'ropeA' : 'ropeB', hd(e.stand) - 0.2);
    }
    return best;
  }

  use(p) {
    const tgt = this.useTarget(p);
    if (!tgt) return;
    const t = tgt.thing, s = p.ship;
    switch (tgt.kind) {
      case 'leave': this.leave(p); break;
      case 'down': this.climbDown(p); break;
      case 'dropKeg': this.dropKeg(p); break;
      case 'pcannonKeg': t.occupant = p; p.inPC = t; t.yaw = 0; t.pitch = 0.6; this.emit({ type: 'enterPC', id: p.id }); break;
      case 'cannon': t.manner = p; p.manning = t; this.emit({ type: 'man', id: p.id }); break;
      case 'pcannon':
        if (t.cooldown > 0) { this.emit({ type: 'denied', id: p.id, why: 'cooldown' }); break; }
        t.occupant = p; p.inPC = t; t.yaw = 0; t.pitch = 0.6; this.emit({ type: 'enterPC', id: p.id }); break;
      case 'barrel':
        if (p.planks >= C.PLANK_CARRY) break;
        if (t.stock <= 0) { this.emit({ type: 'denied', id: p.id, why: 'empty' }); break; }
        { const n = Math.min(C.PLANK_GRAB, C.PLANK_CARRY - p.planks, t.stock); t.stock -= n; p.planks += n; } this.emit({ type: 'grab', id: p.id, pos: s.toWorld(t.pos) }); break;
      case 'rack':
        p.primary = p.primary === 'musket' ? 'blunderbuss' : 'musket'; p.slot = 'primary';
        this.emit({ type: 'rack', id: p.id, gun: p.primary }); break;
      case 'mast':
        if (this.pirates.some(q => q.inNest === t)) { this.emit({ type: 'denied', id: p.id, why: 'nest' }); break; }
        p.inNest = t; this.emit({ type: 'climb', id: p.id }); break;
      case 'keg': t.state = 'carried'; t.carrier = p; p.keg = t; this.emit({ type: 'kegPickup', id: p.id, ship: t.home.id }); break;
      case 'ropeA': case 'ropeB': this.startZip(p, t, tgt.kind === 'ropeA' ? 'a' : 'b'); break;
    }
  }

  leave(p) {
    if (p.manning) {
      const c = p.manning; c.manner = null; p.manning = null;
      p.pos.set(c.pivot.x - Math.sin(c.yaw) * 1.3, c.pos.y + 0.01, c.pivot.z - Math.cos(c.yaw) * 1.3);
    }
    if (p.inPC) {
      const c = p.inPC; c.occupant = null; p.inPC = null;
      p.pos.set(c.pos.x - 1.2, c.pos.y + 0.01, c.pos.z - 0.6);
    }
    if (this.collides(p.ship, p.pos.x, p.pos.y, p.pos.z)) p.pos.y += CELL;
    p.tp++;
  }

  climbDown(p) {
    const m = p.inNest; p.inNest = null;
    p.pos.set(m.pos.x - 0.7, (DECK_J + 1) * CELL + 0.01, 0.6);
    p.vel.set(0, 0, 0); p.tp++;
  }

  // ---------- planks ----------
  // a cracked block on your own ship that you're looking at (one plank fixes it)
  crackedTarget(p) {
    const s = p.ship, g = s.grid;
    if (s !== p.home) return -1;
    const eye = tA.set(p.pos.x, p.pos.y + p.eyeH, p.pos.z);
    const look = this.look(p, V()), pt = V();
    for (let d = 0.3; d <= C.PLANK_REACH; d += 0.05) {
      pt.copy(eye).addScaledVector(look, d);
      if (this.plankAt(s, pt, 0.02)) return -1;
      const [i, j, k] = g.toCell(pt.x, pt.y, pt.z);
      if (g.solid(i, j, k)) {
        const n = g.idx(i, j, k);
        return g.counts(n) && g.hp[n] <= g.maxHp(n) * C.REPAIR_AT ? n : -1;
      }
    }
    return -1;
  }

  plankGhost(p) {
    if (!p.alive || p.planks <= 0 || p.manning || p.inPC || p.flying) return null;
    const s = p.ship, g = s.grid;
    const crack = this.crackedTarget(p);
    if (crack >= 0) {
      const [i, j, k] = g.ijk(crack);
      return { ship: s, repair: crack, c: g.center(i, j, k, V()), q: new THREE.Quaternion(), blocked: false };
    }
    const eye = tA.set(p.pos.x, p.pos.y + p.eyeH, p.pos.z);
    const look = V().set(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
    const right = V().set(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
    let hit = null, normal = null;
    let prev = g.toCell(eye.x, eye.y, eye.z);
    const pt = V();
    for (let d = 0.3; d <= C.PLANK_REACH; d += 0.05) {
      pt.copy(eye).addScaledVector(look, d);
      const c = g.toCell(pt.x, pt.y, pt.z);
      if (g.solid(c[0], c[1], c[2])) {
        normal = V().set(prev[0] - c[0], prev[1] - c[1], prev[2] - c[2]);
        if (normal.lengthSq() !== 1) normal.set(0, 1, 0).multiplyScalar(look.y < 0 ? 1 : -1);
        hit = pt.clone().addScaledVector(look, -0.05);
        break;
      }
      const pk = this.plankAt(s, pt, 0.02);
      if (pk) { normal = V().set(0, 1, 0).applyQuaternion(pk.q); if (normal.dot(look) > 0) normal.negate(); hit = pt.clone().addScaledVector(look, -0.05); break; }
      prev = c;
    }
    const X = V(), Y = V(), Z = V();
    let c;
    if (hit && Math.abs(normal.y) > 0.7) {
      Y.set(0, Math.sign(normal.y), 0); X.copy(right); c = hit.clone().addScaledVector(Y, C.PLANK.thick / 2);
    } else if (hit) {
      Y.copy(normal).setY(0).normalize(); X.crossVectors(UP, Y).normalize(); c = hit.clone().addScaledVector(Y, C.PLANK.thick / 2);
    } else {
      Y.set(0, 1, 0); X.copy(right); c = eye.clone().addScaledVector(look, 2.6);
    }
    Z.crossVectors(X, Y);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    // no planks inside a pirate
    for (const o of this.pirates) {
      if (!o.alive || o.ship !== s) continue;
      if (Math.hypot(o.pos.x - c.x, o.pos.z - c.z) < 0.55 && c.y > o.pos.y - 0.1 && c.y < o.pos.y + C.PIRATE_H + 0.05) return { ship: s, c, q, blocked: true };
    }
    return { ship: s, c, q, blocked: s.planks.length >= C.MAX_PLANKS };
  }

  placePlank(p, ghost = null) {
    const gh = ghost || this.plankGhost(p);
    if (!gh || gh.blocked) return false;
    if (gh.repair != null) {
      const g = gh.ship.grid, n = gh.repair;
      if (!g.hp[n]) return false;
      g.hp[n] = Math.max(g.hp[n], Math.round(g.maxHp(n) * C.REPAIR_TO)); g.version++;
      p.planks--;
      if (gh.ship === p.home) p.stats.planks++;
      this.emit({ type: 'repair', id: p.id, pos: gh.ship.toWorld(gh.c) });
      return true;
    }
    gh.ship.planks.push({ c: gh.c.clone(), q: gh.q.clone(), by: p.id });
    gh.ship.plankVersion++;
    p.planks--;
    if (gh.ship === p.home) p.stats.planks++;
    this.emit({ type: 'plank', id: p.id, pos: gh.ship.toWorld(gh.c) });
    return true;
  }

  // distance from a point to a plank's box (local space of the ship)
  plankAt(s, pt, r) {
    for (const pk of s.planks) {
      if (pk.c.distanceToSquared(pt) > 1.5) continue;
      const l = tD.copy(pt).sub(pk.c).applyQuaternion(tQ.copy(pk.q).invert());
      const dx = Math.max(Math.abs(l.x) - C.PLANK.len / 2, 0), dy = Math.max(Math.abs(l.y) - C.PLANK.thick / 2, 0), dz = Math.max(Math.abs(l.z) - C.PLANK.wide / 2, 0);
      if (dx * dx + dy * dy + dz * dz < r * r) return pk;
    }
    return null;
  }

  // ---------- movement ----------
  movePirate(p, dt, frozen) {
    const inp = p.input;
    // wedged inside something (a block that came back, a gear piece, a plank)? after a moment,
    // pop out to the nearest clear spot instead of staying stuck
    if (this.collides(p.ship, p.pos.x, p.pos.y, p.pos.z, p.bodyH)) {
      p.wedgedT = (p.wedgedT || 0) + dt;
      if (p.wedgedT > 0.4) { this.unwedge(p); p.wedgedT = 0; }
    } else p.wedgedT = 0;
    let mx = frozen ? 0 : inp.mx, mz = frozen ? 0 : inp.mz;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    const wx = sy * mz - cy * mx, wz = cy * mz + sy * mx;
    // crouch while C is held; stand back up only when there's headroom
    if (inp.crouch && !frozen) p.crouch = true;
    else if (p.crouch && !this.collides(p.ship, p.pos.x, p.pos.y, p.pos.z, C.PIRATE_H)) p.crouch = false;
    // sprint: Shift, going forwards, not crouched, carrying the keg or aiming
    const sprinting = inp.sprint && mz > 0.3 && !p.crouch && !p.keg && !inp.aim;
    const speed = C.WALK * (p.keg ? 0.75 : 1) * (p.crouch ? C.CROUCH_SPEED : sprinting ? C.SPRINT : 1);
    const accel = p.onGround ? 14 : 3;
    p.vel.x += (wx * speed - p.vel.x) * Math.min(1, accel * dt);
    p.vel.z += (wz * speed - p.vel.z) * Math.min(1, accel * dt);
    if (inp.jump && p.onGround && !frozen) { p.vel.y = C.JUMP; p.onGround = false; }
    p.vel.y = Math.max(-30, p.vel.y - C.GRAVITY * dt);
    if (p.onGround && Math.hypot(p.vel.x, p.vel.z) > 0.5) p.walkPhase += dt * 9;
    const steps = Math.ceil(Math.max(Math.abs(p.vel.x), Math.abs(p.vel.y), Math.abs(p.vel.z)) * dt / 0.15) || 1;
    const sdt = dt / steps;
    for (let s = 0; s < steps; s++) {
      this.moveAxis(p, 'x', p.vel.x * sdt);
      this.moveAxis(p, 'z', p.vel.z * sdt);
      p.onGround = false;
      this.moveAxis(p, 'y', p.vel.y * sdt);
    }
  }

  // a pirate steered from another computer: take the position it sent, unless it's from
  // before we last moved them ourselves (tp) or from a different ship
  moveRemote(p, dt) {
    if (p.netPos && p.netShip === p.ship.id && p.netTp === p.tp) {
      // a quick sanity check on where a player says they are: nobody runs faster than a sprint,
      // and nobody jumps several metres straight up. A move that breaks that
      // (a modified game, or a bad glitch) is refused and the player is put back where they were.
      p.moveBudget = Math.min(6, (p.moveBudget ?? 6) + dt * (C.WALK * C.SPRINT * 1.6 + 2));
      const step = Math.hypot(p.netPos.x - p.pos.x, p.netPos.z - p.pos.z);
      const bad = step > p.moveBudget || (p.netPos.y - p.pos.y > 2.5 && !p.flying);
      if (bad) { p.vel.set(0, 0, 0); p.tp++; p.moveBudget = 6; return; }
      p.moveBudget -= step;
      p.pos.copy(p.netPos); p.vel.copy(p.netVel); p.onGround = p.netGround;
    } else p.vel.set(0, 0, 0);
    if (p.onGround && Math.hypot(p.vel.x, p.vel.z) > 0.5) p.walkPhase += dt * 9;
  }

  collides(s, x, y, z, h = C.PIRATE_H) {
    const g = s.grid, r = C.PIRATE_R;
    const [i0, j0, k0] = g.toCell(x - r, y + 0.02, z - r);
    const [i1, j1, k1] = g.toCell(x + r, y + h, z + r);
    for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (g.solid(i, j, k)) return true;
    for (const o of s.gear) {
      if (o.broken || o.r === 0) continue;
      if (o.kind === 'mast') { if (Math.hypot(x - o.pos.x, z - o.pos.z) < o.r + r && y < 14) return true; continue; }
      if (y > o.pos.y + o.h || y + h < o.pos.y) continue;
      if (Math.hypot(x - o.pos.x, z - o.pos.z) < o.r + r * 0.8) return true;
    }
    for (const sh of this.ships) {
      const k = sh.keg;
      if (k.ship !== s || k.state === 'carried' || k.state === 'gone') continue;
      if (y < k.pos.y + 0.75 && y + h > k.pos.y && Math.hypot(x - k.pos.x, z - k.pos.z) < 0.3 + r * 0.8) return true;
    }
    if (s.planks.length) {
      for (const hh of [0.3, 0.85, 1.4]) { if (hh > h) break; tB.set(x, y + hh, z); if (this.plankAt(s, tB, 0.29)) return true; }
    }
    return false;
  }

  moveAxis(p, axis, d) {
    if (d === 0) return;
    const s = p.ship, pos = p.pos, old = pos[axis];
    pos[axis] += d;
    const h = p.bodyH;
    if (!this.collides(s, pos.x, pos.y, pos.z, h)) return;
    if (axis !== 'y') {
      const oy = pos.y;
      if (p.onGround || p.vel.y <= 0.5) {
        for (const up of [0.13, 0.26, 0.39, CELL + 0.01]) {
          pos.y = oy + up;
          if (!this.collides(s, pos.x, pos.y, pos.z, h)) { p.onGround = true; return; }
        }
        pos.y = oy;
      }
      pos[axis] = old; p.vel[axis] = 0;
    } else {
      pos.y = old;
      if (d < 0) {
        // settle down onto whatever is below
        let lo = 0, hi = -d;
        for (let it = 0; it < 6; it++) { const m = (lo + hi) / 2; if (this.collides(s, pos.x, old - m, pos.z, h)) hi = m; else lo = m; }
        pos.y = old - lo;
        p.onGround = true;
      }
      p.vel.y = 0;
    }
  }

  // ---------- going down ----------
  downPirate(p, cause, by = null) {
    if (!p.alive) return;
    p.alive = false;
    if (p.manning) { p.manning.manner = null; p.manning = null; }
    if (p.inPC) { p.inPC.occupant = null; p.inPC = null; }
    p.inNest = null; p.flying = false; p.zip = null; p.zipping = false;
    const wp = p.ship.toWorld(tA.copy(p.pos).add(tB.set(0, 0.9, 0)), V());
    if (p.keg) {
      const k = p.keg; p.keg = null; k.carrier = null;
      if (cause === 'sea') { k.state = 'gone'; this.emit({ type: 'kegLost', ship: k.home.id, pos: wp }); }
      else { k.state = k.fuse > 0 ? 'lit' : 'placed'; k.ship = p.ship; k.pos.copy(p.pos); k.vel.set(0, 0, 0); }
    }
    p.planks = 0;
    p.stats.downs++;
    const killer = by || (p.lastHitBy && this.t - p.lastHitT < 7 ? p.lastHitBy : null);
    const credit = killer && !this.friends(killer, p) ? killer : null;
    if (credit) {
      credit.stats.knockouts++;
      if (cause === 'slashed') credit.stats.slashKOs++;
      if (cause === 'shot' && credit.inNest && credit.gun() === 'musket') credit.stats.nestKOs++;
      // bots show off now and then
      if (credit.brain && Math.random() < 0.15) this.emote(credit);
    }
    p.downBy = credit;
    if (p.home.intactPlatforms().length && !p.home.out) p.respawnT = C.RESPAWN;
    else p.out = true;
    this.emit({ type: 'down', id: p.id, ship: p.home.id, cause, by: credit ? credit.id : null, pos: wp, out: p.out });
  }

  // ======================= guns =======================
  look(p, out = V()) {
    return out.set(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
  }
  eyeWorld(p, out = V()) { return p.ship.toWorld(tA.set(p.pos.x, p.pos.y + p.eyeH, p.pos.z), out); }

  fireGun(p) {
    const gunId = p.gun(), gun = C.GUNS[gunId];
    if (p.reload[gunId] > 0) return;
    p.reload[gunId] = gun.reload;
    p.stats.shots++;
    const eye = this.eyeWorld(p);
    const dirW = p.ship.dirToWorld(this.look(p));
    let anyHit = null;
    for (let n = 0; n < gun.pellets; n++) {
      const d = dirW.clone();
      const spread = p.input.aim ? gun.aimSpread : gun.spread;
      if (spread) {
        const u = V().crossVectors(d, UP).normalize(), w = V().crossVectors(u, d);
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
        d.addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r).normalize();
      }
      const hit = this.raycast(eye, d, gun.range, p);
      if (hit.pirate) {
        const q = hit.pirate;
        if (!this.friends(q, p)) {
          q.health -= gun.damage;
          q.lastHitBy = p; q.lastHitT = this.t;
          p.stats.hits++;
          this.emit({ type: 'hit', id: q.id, by: p.id, pos: hit.point.clone() });
          if (q.health <= 0) this.downPirate(q, 'shot', p);
        }
      }
      else if (hit.block && !this.friends(hit.block.ship, p) && Math.random() < gun.blockChance) {
        const { ship, n } = hit.block;
        if (ship.grid.damage(n, gun.blockDmg)) {
          const [i, j, k] = ship.grid.ijk(n);
          const broken = [{ n, type: ship.grid.type[n], pos: ship.toWorld(ship.grid.center(i, j, k, V())) }];
          for (const m of ship.grid.looseBlocks()) { const [a, b2, c] = ship.grid.ijk(m); broken.push({ n: m, type: ship.grid.type[m], pos: ship.toWorld(ship.grid.center(a, b2, c, V())), loose: true }); }
          if (ship.grid.counts(n)) p.stats.blocks += broken.length;
          this.spawnDebris(ship, broken, hit.point, 0.4);
        }
        this.emit({ type: 'chip', pos: hit.point.clone() });
      }
      if (!anyHit || hit.pirate) anyHit = hit;
    }
    this.emit({ type: 'gunshot', id: p.id, gun: gunId, from: eye.clone(), to: anyHit.point.clone(), dir: dirW });
  }

  // first thing a ray hits: a pirate or a ship block
  raycast(o, d, range, skip) {
    let best = range, pirate = null, block = null;
    for (const q of this.pirates) {
      if (!q.alive || q === skip || (skip && this.friends(q, skip))) continue;
      const feet = q.flying ? q.flyPos : q.ship.toWorld(tA.copy(q.pos), tB);
      // closest approach between the ray and the pirate's vertical middle line
      const c = tC.copy(feet); c.y += q.crouch ? 0.6 : 0.9;
      const t = tD.copy(c).sub(o).dot(d);
      if (t < 0 || t > best) continue;
      const pt = V().copy(o).addScaledVector(d, t);
      const dx = pt.x - c.x, dz = pt.z - c.z, dy = pt.y - c.y;
      if (dx * dx + dz * dz < 0.36 * 0.36 && Math.abs(dy) < (q.crouch ? 0.65 : 0.95)) { best = t; pirate = q; block = null; }
    }
    // ship blocks
    for (const s of this.ships) {
      const lo = s.toLocal(o, V()), ld = s.dirToLocal(d, V());
      // skip ships the ray can't reach
      const toC = Math.hypot(s.cx - o.x, s.cz - o.z);
      if (toC - s.len / 2 - 2 > best) continue;
      for (let t = 0; t < best; t += 0.2) {
        tA.copy(lo).addScaledVector(ld, t);
        if (s.grid.solidAt(tA.x, tA.y, tA.z)) {
          if (t < best) { const [i, j, k] = s.grid.toCell(tA.x, tA.y, tA.z); best = t; pirate = null; block = { ship: s, n: s.grid.idx(i, j, k) }; }
          break;
        }
      }
    }
    return { point: V().copy(o).addScaledVector(d, best), pirate, block };
  }

  // quick chat: one of the ready-made lines, at most one every 1.5 s each
  say(p, n) {
    if (!p || !(n >= 0 && n < C.CHAT.length) || this.t - (p.saidT ?? -9) < 1.5) return;
    p.saidT = this.t;
    (this.saidQueue ||= []).push({ type: 'chat', id: p.id, n });
  }

  // an emote from the shop (B): just for show, at most one every couple of seconds
  emote(p) {
    if (!p || !p.alive || this.t - (p.emoteT ?? -9) < 2.4) return;
    p.emoteT = this.t;
    const kind = (p.cosmetics && p.cosmetics.emote) || (p.brain ? ['wave', 'salute', 'point', 'laugh', 'jig', 'bow'][(Math.random() * 6) | 0] : 'wave');
    (this.saidQueue ||= []).push({ type: 'emote', id: p.id, kind });
  }

  // ======================= cutlass =======================
  swing(p) {
    if (p.reload.cutlass > 0) return;
    p.reload.cutlass = C.GUNS.cutlass.reload;
    this.emit({ type: 'swing', id: p.id });
    p.swingT = 0.3;
    const look = this.look(p), me = p.ship.toWorld(tA.copy(p.pos), V());
    const fwd = p.ship.dirToWorld(V().set(look.x, 0, look.z).normalize());
    // anyone in front of us and within reach
    let hitSomeone = false;
    for (const q of this.pirates) {
      if (!q.alive || q === p || this.friends(q, p) || q.flying) continue;
      const at = q.ship.toWorld(tB.copy(q.pos), V());
      const to = at.sub(me);
      if (Math.abs(to.y) > 1.4) continue;
      to.y = 0;
      const d = to.length();
      if (d > C.GUNS.cutlass.range || (d > 0.3 && to.normalize().dot(fwd) < 0.45)) continue;
      q.health -= C.GUNS.cutlass.damage; q.lastHitBy = p; q.lastHitT = this.t;
      p.stats.hits++; hitSomeone = true;
      this.emit({ type: 'hit', id: q.id, by: p.id, pos: q.ship.toWorld(tB.copy(q.pos).add(tC.set(0, 1.1, 0)), V()) });
      if (q.health <= 0) this.downPirate(q, 'slashed', p);
    }
    // cut any zipline that ends near us
    for (const r of this.ropes.slice()) for (const end of ['a', 'b']) {
      const e = r[end];
      if (e.ship === p.ship && e.stand.distanceTo(p.pos) < C.ROPE_CUT_RANGE) { this.cutRope(r, p); break; }
    }
    return hitSomeone;
  }

  // ======================= grappling hook and ziplines =======================
  // shoot the hook: it sticks where it hits (a block on any ship), and the other end drops at our feet
  shootHook(p) {
    if (p.reload.hook > 0) return;
    if (p.hooks <= 0) { this.emit({ type: 'denied', id: p.id, why: 'hooks' }); return; }
    p.reload.hook = C.GUNS.hook.reload;
    const eye = this.eyeWorld(p), dirW = p.ship.dirToWorld(this.look(p));
    const hit = this.raycast(eye, dirW, C.GUNS.hook.range, p);
    this.emit({ type: 'hookShot', id: p.id, from: eye.clone(), to: hit.point.clone() });
    if (!hit.block || hit.pirate) { this.emit({ type: 'hookMiss', id: p.id, pos: hit.point.clone() }); return; }
    const far = hit.block.ship, farLocal = far.toLocal(hit.point, V());
    if (far === p.ship && farLocal.distanceTo(p.pos) < 4) { this.emit({ type: 'hookMiss', id: p.id, pos: hit.point.clone() }); return; }
    const stand = this.standSpotNear(far, farLocal);
    if (!stand) { this.emit({ type: 'hookMiss', id: p.id, pos: hit.point.clone() }); return; }
    p.hooks--;
    const g = p.ship.grid, [i, j, k] = g.toCell(p.pos.x, p.pos.y - 0.2, p.pos.z);
    const rope = {
      id: ++this.ropeId, owner: p.id,
      a: { ship: far, local: farLocal, n: hit.block.n, stand },
      b: { ship: p.ship, local: p.pos.clone().add(new THREE.Vector3(0, 0.05, 0)), n: g.solid(i, j, k) ? g.idx(i, j, k) : -1, stand: p.pos.clone() },
    };
    this.ropes.push(rope);
    this.emit({ type: 'rope', id: p.id, pos: hit.point.clone() });
  }

  // somewhere a pirate can stand near a point on a ship: a clear spot with floor under it
  standSpotNear(s, at) {
    const g = s.grid;
    for (const up of [0.3, 0.8, 1.3, 1.8, 2.4, 3.0]) for (let rad = 0; rad <= 1.5; rad += 0.25) for (let a = 0; a < (rad ? 8 : 1); a++) {
      const x = at.x + Math.cos(a * Math.PI / 4) * rad, z = at.z + Math.sin(a * Math.PI / 4) * rad;
      // drop down onto whatever floor is below this spot
      let y = at.y + up;
      if (!s.near(tD.set(x, y, z), -0.3)) continue;
      const [ci, cj, ck] = g.toCell(x, y, z);
      let jj = cj; while (jj > 0 && !g.solid(ci, jj - 1, ck)) jj--;
      if (jj <= 0 && !g.solid(ci, 0, ck)) continue;
      y = jj * CELL + 0.01;
      if (y > at.y + 3.2 || y < at.y - 3.5) continue;
      if (!this.collides(s, x, y, z)) return new THREE.Vector3(x, y, z);
    }
    return null;
  }

  ropeWorld(e, out = V()) { return e.ship.toWorld(e.local, out); }

  startZip(p, r, from) {
    const to = from === 'a' ? 'b' : 'a';
    const A = this.ropeWorld(r[from]), B = this.ropeWorld(r[to]);
    p.zip = { rope: r, from, to, s: 0, len: Math.max(1, A.distanceTo(B)) }; p.zipping = true;
    p.crouch = false; p.tp++;
    this.emit({ type: 'zip', id: p.id });
  }

  // hang under the rope and slide along it; at the far end, step off onto that ship
  updateZip(p, dt) {
    const z = p.zip, r = z.rope;
    if (!this.ropes.includes(r)) { this.dropOffZip(p); return; }
    z.s = Math.min(1, z.s + C.ZIP_SPEED * dt / z.len);
    const A = this.ropeWorld(r[z.from]), B = this.ropeWorld(r[z.to]);
    const w = A.lerp(B, z.s); w.y -= 1.75 - Math.sin(z.s * Math.PI) * 0.2;
    p.ship.toLocal(w, p.pos); p.vel.set(0, 0, 0); p.onGround = false;
    if (z.s >= 1) {
      const end = r[z.to];
      p.ship = end.ship; p.pos.copy(end.stand); p.zip = null; p.zipping = false; p.tp++;
      if (this.collides(p.ship, p.pos.x, p.pos.y, p.pos.z)) this.unwedge(p);
      p.stats.zips++;
      this.emit({ type: 'zipLand', id: p.id });
    }
  }
  // the rope was cut under us: let go and fall
  dropOffZip(p) { p.zip = null; p.zipping = false; p.vel.set(0, -1, 0); p.tp++; }

  cutRope(r, by = null) {
    const i = this.ropes.indexOf(r);
    if (i < 0) return;
    this.ropes.splice(i, 1);
    this.emit({ type: 'ropeCut', by: by ? by.id : -1, pos: this.ropeWorld(r.a).lerp(this.ropeWorld(r.b), 0.5) });
  }

  updateRopes() {
    for (const r of this.ropes.slice()) {
      const gone = e => (e.n >= 0 && !e.ship.grid.hp[e.n]) || e.ship.out && e.ship.sink > 1;
      if (gone(r.a) || gone(r.b)) this.cutRope(r);
    }
  }

  // ======================= cannons =======================
  fireCannon(p, c) {
    if (c.reload > 0 || c.broken) return;
    // once night falls the gun crews go all out: cannons reload twice as fast, so the match finds a winner
    // 3v3: three ships' guns on one target sink it fast, so team games with 6 ships reload slower
    c.reload = this.layout.reload * (this.time >= C.NIGHT_AT ? 0.5 : 1) * (this.teams && this.n === 6 ? 1.6 : 1); c.recoil = 1;
    const s = c.ship;
    const dl = V().set(Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch));
    const m = s.toWorld(V().copy(dl).multiplyScalar(1.35).add(c.pivot));
    const d = s.dirToWorld(dl);
    this.balls.push({ pos: m.clone(), vel: d.clone().multiplyScalar(C.CANNON_SPEED), owner: p, life: 5, under: -1, from: s, kind: c.ammo || 'round' });
    p.stats.shots++;
    this.emit({ type: 'fire', pos: m, dir: d, id: p.id });
  }

  cannonMuzzle(c) {
    const s = c.ship;
    const dl = V().set(Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch));
    return { pos: s.toWorld(V().copy(dl).multiplyScalar(1.35).add(c.pivot)), dir: s.dirToWorld(dl), speed: C.CANNON_SPEED };
  }
  pcMuzzle(c) {
    const s = c.ship;
    const dl = V().set(Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch));
    return { pos: s.toWorld(V().copy(dl).multiplyScalar(1.3).add(tA.copy(c.pos).add(tB.set(0, 0.7, 0)))), dir: s.dirToWorld(dl), speed: C.LAUNCH_SPEED };
  }

  // ======================= player cannon =======================
  launch(p, c) {
    if (c.broken || c.cooldown > 0) return;
    const m = this.pcMuzzle(c);
    c.cooldown = C.LAUNCH_COOLDOWN; c.occupant = null; p.inPC = null;
    p.flying = true; p.flyFrom = c.ship; p.flyT = 0;
    p.flyPos.copy(m.pos); p.flyVel.copy(m.dir).multiplyScalar(m.speed);
    this.emit({ type: 'launch', id: p.id, pos: m.pos, dir: m.dir, ship: c.ship.id });
  }

  updateFlight(p, dt) {
    const steps = 4, sdt = dt / steps;
    for (let s = 0; s < steps; s++) {
      p.flyT += sdt;
      const prev = tC.copy(p.flyPos);
      p.flyVel.y -= C.GRAVITY_BALL * sdt;
      p.flyPos.addScaledVector(p.flyVel, sdt);
      if (p.flyPos.y < waveHeight(p.flyPos.x, p.flyPos.z, this.t) - 0.1) {
        p.ship = p.flyFrom; p.ship.toLocal(p.flyPos, p.pos);
        this.emit({ type: 'splash', pos: p.flyPos.clone(), big: true });
        this.downPirate(p, 'sea');
        return;
      }
      for (const sh of this.ships) {
        if (sh === p.flyFrom && p.flyT < 0.5) continue;
        const l = sh.toLocal(p.flyPos, V());
        if (!sh.near(l, 0.4)) continue;
        if (this.collides(sh, l.x, l.y, l.z) || l.y < NY * CELL) {
          // step back until we're clear, then carry on as a normal pirate on that ship
          const back = sh.toLocal(prev, V());
          let pos = l;
          if (this.collides(sh, l.x, l.y, l.z)) pos = back;
          for (let up = 0; up < 8 && this.collides(sh, pos.x, pos.y, pos.z); up++) pos.y += CELL / 2;
          p.ship = sh; p.pos.copy(pos);
          p.vel.copy(sh.dirToLocal(p.flyVel)).multiplyScalar(0.5);
          p.flying = false; p.onGround = false; p.tp++;
          this.emit({ type: 'land', id: p.id, ship: sh.id });
          return;
        }
      }
    }
  }

  // ======================= powder keg =======================
  dropKeg(p) {
    const k = p.keg; if (!k) return;
    p.keg = null; k.carrier = null;
    k.ship = p.ship; k.state = k.fuse > 0 ? 'lit' : 'placed';
    k.pos.set(p.pos.x + Math.sin(p.yaw) * 0.6, p.pos.y + 0.05, p.pos.z + Math.cos(p.yaw) * 0.6);
    if (this.kegBlocked(k)) k.pos.set(p.pos.x, p.pos.y + 0.05, p.pos.z);
    k.vel.set(0, 0, 0);
  }
  kegBlocked(k) { return k.ship.grid.solidAt(k.pos.x, k.pos.y + 0.3, k.pos.z); }

  lightKeg(p) {
    const k = p.keg;
    this.dropKeg(p);
    k.state = 'lit'; k.fuse = C.KEG_FUSE; k.lighter = p;
    this.emit({ type: 'kegLit', ship: k.ship.id, home: k.home.id, id: p.id, pos: k.ship.toWorld(k.pos) });
  }

  tryDefuse(p, dt) {
    let target = null;
    for (const s of this.ships) {
      const k = s.keg;
      if (k.state !== 'lit' || k.ship !== p.ship) continue;
      if (Math.hypot(k.pos.x - p.pos.x, k.pos.z - p.pos.z) < 1.7 && Math.abs(k.pos.y - p.pos.y) < 1.3) target = k;
    }
    const still = Math.hypot(p.vel.x, p.vel.z) < 0.35 && !p.input.mx && !p.input.mz && p.onGround;
    if (!target || !still) { p.defuseT = 0; return; }
    p.defuseT += dt;
    if (p.defuseT >= C.KEG_DEFUSE) {
      p.defuseT = 0;
      target.state = 'placed'; target.fuse = 0; target.lighter = null;
      this.emit({ type: 'kegDefused', id: p.id, ship: target.ship.id, pos: target.ship.toWorld(target.pos) });
    }
  }

  updateKeg(k, dt) {
    if (k.state === 'gone') return;
    if (k.state === 'carried') {
      const c = k.carrier;
      if (!c || !c.alive) { k.state = 'placed'; k.carrier = null; return; }
      k.ship = c.ship;
      if (!c.flying) k.pos.set(c.pos.x, c.pos.y + 0.9, c.pos.z);
      return;
    }
    // falling if the floor's gone
    const s = k.ship;
    const below = s.grid.solidAt(k.pos.x, k.pos.y - 0.05, k.pos.z) || this.plankAt(s, tA.set(k.pos.x, k.pos.y - 0.05, k.pos.z), 0.05);
    if (!below) {
      k.vel.y -= C.GRAVITY * dt; k.pos.addScaledVector(k.vel, dt);
      const [i, j, kk] = s.grid.toCell(k.pos.x, k.pos.y, k.pos.z);
      if (s.grid.solid(i, j, kk)) { k.pos.y = (j + 1) * CELL; k.vel.set(0, 0, 0); }
      const w = s.toWorld(k.pos, tB);
      if (w.y < waveHeight(w.x, w.z, this.t)) {
        k.state = 'gone';
        this.emit({ type: 'splash', pos: w.clone(), big: true });
        this.emit({ type: 'kegLost', ship: k.home.id, pos: w.clone() });
        return;
      }
    } else k.vel.set(0, 0, 0);
    if (k.state === 'lit') {
      k.fuse -= dt;
      if (k.fuse <= 0) this.explodeKeg(k);
    }
  }

  explodeKeg(k, setOffBy = null) {
    if (k.state === 'gone') return;
    const s = k.ship;
    if (k.carrier) { k.carrier.keg = null; }
    k.state = 'gone'; k.carrier = null;
    const lp = k.pos.clone().add(tA.set(0, 0.4, 0));
    const wpos = s.toWorld(lp);
    // a keg someone lit belongs to them; one set off by a cannonball belongs to the shooter
    const by = k.lighter || setOffBy;
    const broken = this.blast(s, lp, C.KEG_RADIUS, by, 16);
    for (const g of s.gear) if (!g.broken && g.pos.distanceTo(lp) < C.KEG_RADIUS + 0.6) this.breakGear(g, by);
    this.removePlanks(s, lp, C.KEG_RADIUS);
    for (const p of this.pirates) {
      if (!p.alive) continue;
      const pw = p.flying ? p.flyPos : p.ship.toWorld(tB.copy(p.pos).add(tC.set(0, 0.9, 0)), V());
      const d = pw.distanceTo(wpos);
      if (d < C.KEG_KO_RADIUS) { p.health = 0; if (by && !this.friends(by, p)) { p.lastHitBy = by; p.lastHitT = this.t; } }
      else if (d < C.KEG_PUSH_RADIUS && p.ship === s && !p.flying) {
        const f = 1 - d / C.KEG_PUSH_RADIUS;
        const dir = s.dirToLocal(V().copy(pw).sub(wpos).normalize());
        if (p.manning || p.inPC) this.leave(p);
        p.vel.addScaledVector(dir, 12 * f); p.vel.y += 5 * f; p.onGround = false;
        p.health -= 40 * f;
        if (p.remote) this.emit({ type: 'push', id: p.id, v: dir.clone().multiplyScalar(12 * f).add(tC.set(0, 5 * f, 0)) });
      }
    }
    if (by && !this.friends(by, s)) by.stats.kegs++;
    this.emit({ type: 'kegBoom', ship: s.id, home: k.home.id, pos: wpos, broken, by: by ? by.id : null });
    this.spawnDebris(s, broken, wpos, 1.6);
  }

  // ======================= cannonballs =======================
  updateBalls(dt) {
    const steps = 4, sdt = dt / steps;
    for (let b = this.balls.length - 1; b >= 0; b--) {
      const ball = this.balls[b];
      let dead = false;
      for (let st = 0; st < steps && !dead; st++) {
        const from = ball.pos.clone();
        if (ball.under >= 0) {
          ball.vel.multiplyScalar(Math.pow(0.04, sdt)); ball.under += sdt;
          if (ball.under > 0.3) { dead = true; break; }
        } else ball.vel.y -= C.GRAVITY_BALL * sdt;
        ball.pos.addScaledVector(ball.vel, sdt);
        ball.life -= sdt;
        for (const s of this.ships) {
          const hit = this.traceShip(s, from, ball.pos, ball);
          if (hit) { this.impact(s, hit, ball); dead = true; break; }
        }
        if (dead) break;
        // flying pirates can be swatted out of the air
        for (const p of this.pirates) {
          if (p.alive && p.flying && p.flyPos.distanceTo(ball.pos) < 0.7 && !this.friends(p, ball.owner)) {
            p.health = 0; p.lastHitBy = ball.owner; p.lastHitT = this.t;
            this.downPirate(p, 'blast', ball.owner);
          }
        }
        const sea = waveHeight(ball.pos.x, ball.pos.z, this.t);
        if (ball.under < 0 && ball.pos.y < sea) { ball.under = 0; this.emit({ type: 'splash', pos: ball.pos.clone().setY(sea), big: true }); }
        if (ball.life <= 0) dead = true;
      }
      if (dead) this.balls.splice(b, 1);
    }
  }

  // ======================= bombs =======================
  throwBomb(p) {
    if (p.bombs <= 0) { this.emit({ type: 'denied', id: p.id, why: 'bomb' }); return; }
    p.bombs--;
    const eye = this.eyeWorld(p), dir = p.ship.dirToWorld(this.look(p));
    const pos = eye.clone().addScaledVector(dir, 0.5);
    const vel = dir.clone().multiplyScalar(C.BOMB.speed); vel.y += C.BOMB.lift;
    this.bombs.push({ id: (this.bombN = (this.bombN || 0) + 1), pos, vel, owner: p, fuse: C.BOMB.fuse, ship: null, local: null, sunk: false });
    this.emit({ type: 'bombThrow', id: p.id, pos: pos.clone() });
  }

  updateBombs(dt) {
    for (let n = this.bombs.length - 1; n >= 0; n--) {
      const b = this.bombs[n];
      b.fuse -= dt;
      if (b.ship) b.pos.copy(b.ship.toWorld(b.local));
      else if (!b.sunk) {
        const steps = 3, sdt = dt / steps;
        for (let st = 0; st < steps && !b.ship; st++) {
          const from = b.pos.clone();
          b.vel.y -= C.GRAVITY * sdt; b.pos.addScaledVector(b.vel, sdt);
          for (const s of this.ships) {
            const l = s.toLocal(b.pos, V());
            if (!s.near(l, 0.3)) continue;
            if (s.grid.solidAt(l.x, l.y, l.z) || (s.planks.length && this.plankAt(s, l, 0.15))) {
              // stick just short of what it hit
              const lf = s.toLocal(from, V());
              b.ship = s; b.local = lf; b.pos.copy(s.toWorld(lf)); b.vel.set(0, 0, 0);
              this.emit({ type: 'bombLand', pos: b.pos.clone() });
              break;
            }
          }
          const sea = waveHeight(b.pos.x, b.pos.z, this.t);
          if (!b.ship && b.pos.y < sea) { b.sunk = true; this.emit({ type: 'splash', pos: b.pos.clone().setY(sea), big: false }); break; }
        }
      }
      if (b.sunk) { this.bombs.splice(n, 1); continue; }
      if (b.fuse <= 0) { this.explodeBomb(b); this.bombs.splice(n, 1); }
    }
  }

  // smaller than a keg: knocks out anyone right next to it, shoves people further out, and knocks a small
  // hole. Like guns and cannonballs, it never hurts your own side
  explodeBomb(b) {
    const B = C.BOMB, by = b.owner;
    const s = b.ship || this.ships.find(x => x.near(x.toLocal(b.pos, V()), 1));
    let broken = [];
    if (s) {
      const lp = s.toLocal(b.pos, V());
      if (!this.friends(s, by)) {
        broken = this.blast(s, lp, B.blockRadius, by, B.blockDmg);
        this.removePlanks(s, lp, B.blockRadius * 0.8);
        for (const g of s.gear) {
          if (g.broken || g.kind === 'mast') continue;
          if (g.pos.distanceTo(lp) < B.blockRadius + g.r * 0.5) { g.hp -= B.gearDmg; if (g.hp <= 0) this.breakGear(g, by); }
        }
        const k = s.keg;
        if (k.ship === s && (k.state === 'stored' || k.state === 'placed' || k.state === 'lit') && k.pos.distanceTo(lp) < 1.2) this.explodeKeg(k, by);
      }
      for (const p of this.pirates) {
        if (!p.alive || p.ship !== s || p.flying || this.friends(p, by)) continue;
        const centre = tA.set(p.pos.x, p.pos.y + 0.9, p.pos.z), d = centre.distanceTo(lp);
        if (d < B.koRadius) { p.health = 0; p.lastHitBy = by; p.lastHitT = this.t; continue; }
        if (d < B.pushRadius) {
          const f = 1 - d / B.pushRadius;
          const dir = tB.copy(centre).sub(lp); dir.y = Math.max(dir.y, 0.25); dir.normalize();
          if (p.manning || p.inPC) this.leave(p);
          if (p.inNest) p.inNest = null;
          p.vel.addScaledVector(dir, 9 * f); p.vel.y += 3 * f; p.onGround = false;
          p.health -= 45 * f; p.lastHitBy = by; p.lastHitT = this.t;
          if (p.remote) this.emit({ type: 'push', id: p.id, v: dir.clone().multiplyScalar(9 * f).add(tC.set(0, 3 * f, 0)) });
        }
      }
      this.spawnDebris(s, broken, b.pos, 0.8);
    }
    this.emit({ type: 'bombBoom', pos: b.pos.clone(), ship: s ? s.id : -1, broken, by: by ? by.id : null });
  }

  traceShip(s, from, to, ball) {
    const a = s.toLocal(from, V()), b = s.toLocal(to, V());
    if (!s.near(a, 1.5) && !s.near(b, 1.5)) {
      // a fast ball could skip over: only bother if the segment crosses the box
      const mid = V().lerpVectors(a, b, 0.5);
      if (!s.near(mid, 2)) return null;
    }
    const len = a.distanceTo(b), n = Math.max(1, Math.ceil(len / 0.15));
    const pt = V();
    for (let i = 1; i <= n; i++) {
      pt.lerpVectors(a, b, i / n);
      if (!s.near(pt, 0.6) && pt.y < 15) continue;
      for (const p of this.pirates) {
        if (!p.alive || p.ship !== s || p.flying) continue;
        const dx = pt.x - p.pos.x, dz = pt.z - p.pos.z, dy = pt.y - (p.pos.y + 0.9);
        if (dx * dx + dz * dz < 0.25 && Math.abs(dy) < 1.0) return { local: pt.clone(), pirate: p };
      }
      for (const g of s.gear) {
        if (g.broken) continue;
        if (g.kind === 'mast') { if (Math.hypot(pt.x - g.pos.x, pt.z - g.pos.z) < 0.4 && pt.y > (DECK_J + 1) * CELL && pt.y < 14) return { local: pt.clone(), gear: g }; continue; }
        if (g.r && Math.hypot(pt.x - g.pos.x, pt.z - g.pos.z) < g.r * 0.8 && pt.y > g.pos.y && pt.y < g.pos.y + g.h) return { local: pt.clone(), gear: g };
      }
      const k = s.keg;
      if (k.ship === s && k.state !== 'gone' && k.state !== 'carried' && pt.distanceTo(tA.copy(k.pos).add(tB.set(0, 0.4, 0))) < 0.5) return { local: pt.clone(), keg: k };
      if (s.grid.solidAt(pt.x, pt.y, pt.z)) return { local: pt.clone() };
      if (s.planks.length && this.plankAt(s, pt, 0.2)) return { local: pt.clone() };
    }
    return null;
  }

  // knock blocks out round a point: full damage in the middle, less further out.
  // Returns the blocks that broke.
  blast(s, lp, rSoft, by, maxDmg) {
    const g = s.grid, broken = [];
    const [i0, j0, k0] = g.toCell(lp.x - rSoft, lp.y - rSoft, lp.z - rSoft);
    const [i1, j1, k1] = g.toCell(lp.x + rSoft, lp.y + rSoft, lp.z + rSoft);
    const c3 = V();
    for (let j = Math.max(0, j0); j <= Math.min(g.ny - 1, j1); j++)
      for (let k = Math.max(0, k0); k <= Math.min(g.nz - 1, k1); k++)
        for (let i = Math.max(0, i0); i <= Math.min(g.nx - 1, i1); i++) {
          const n = g.idx(i, j, k);
          if (!g.hp[n]) continue;
          const d = g.center(i, j, k, c3).distanceTo(lp);
          if (d >= rSoft) continue;
          const dmg = Math.round(maxDmg * Math.pow(1 - d / rSoft, 0.7) + (Math.random() - 0.5));
          if (dmg > 0 && g.damage(n, dmg)) broken.push({ n, type: g.type[n], pos: s.toWorld(c3) });
        }
    for (const n of g.looseBlocks()) {
      const [i, j, k] = g.ijk(n);
      broken.push({ n, type: g.type[n], pos: s.toWorld(g.center(i, j, k, c3)), loose: true });
    }
    if (by && !this.friends(by, s)) by.stats.blocks += broken.filter(b => g.counts(b.n)).length;
    return broken;
  }

  // nearest clear spot around a stuck pirate: try short steps out in a widening ring, then upwards
  unwedge(p) {
    const s = p.ship, o = p.pos.clone();
    for (const up of [0, 0.5, 1.0, 1.5]) for (let rad = 0.15; rad <= 1.2; rad += 0.15) for (let a = 0; a < 8; a++) {
      const x = o.x + Math.cos(a * Math.PI / 4) * rad, z = o.z + Math.sin(a * Math.PI / 4) * rad, y = o.y + up;
      if (!this.collides(s, x, y, z, p.bodyH)) { p.pos.set(x, y, z); p.vel.set(0, 0, 0); if (p.remote) p.tp++; return true; }
    }
    return false;
  }

  removePlanks(s, lp, r) {
    const before = s.planks.length;
    s.planks = s.planks.filter(pk => pk.c.distanceTo(lp) > r);
    if (s.planks.length !== before) s.plankVersion++;
  }

  impact(s, hit, ball) {
    const lp = hit.local, shooter = ball.owner;
    if (shooter && !this.friends(shooter, s)) shooter.stats.hits++;
    if (hit.keg) { this.explodeKeg(hit.keg, shooter); }
    const kind = ball.kind || 'round', A = C.AMMO_INFO[kind];
    const rad = (this.layout.blast || C.BLAST_SOFT) * (kind === 'chain' ? 0.75 : 1), own = this.friends(s, shooter);
    const broken = own || !A.blockMul ? [] : this.blast(s, lp, rad, shooter, this.layout.dmg * A.blockMul);
    if (!own && A.blockMul) this.removePlanks(s, lp, rad * 0.9);
    for (const g of s.gear) {
      if (g.broken || own || !A.gearMul) continue;
      let dmg = 0;
      const d = g.pos.distanceTo(lp), reach = C.GEAR_BLAST + g.r * 0.5;
      if (hit.gear === g) dmg = C.GEAR_HIT;
      else if (g.kind !== 'mast' && d < reach) dmg = Math.max(1, Math.round(3 * (1 - d / reach)));
      // chain shot whips through the rigging: masts near where it lands get torn too
      else if (g.kind === 'mast' && A.mastReach && Math.hypot(g.pos.x - lp.x, g.pos.z - lp.z) < A.mastReach && lp.y > (C.DECK_J + 1) * C.CELL - 0.3) dmg = 4;
      dmg = Math.round(dmg * A.gearMul);
      if (dmg) { g.hp -= dmg; if (g.hp <= 0) this.breakGear(g, shooter); }
    }
    const k = s.keg;
    if (k.ship === s && (k.state === 'stored' || k.state === 'placed' || k.state === 'lit') && k.pos.distanceTo(lp) < 1.0) this.explodeKeg(k, shooter);
    for (const p of this.pirates) {
      if (!p.alive || p.ship !== s || p.flying || this.friends(p, shooter)) continue;
      const centre = tA.set(p.pos.x, p.pos.y + 0.9, p.pos.z);
      const d = centre.distanceTo(lp);
      if (hit.pirate === p) {
        p.health = 0;
        if (shooter && !this.friends(shooter, p)) { p.lastHitBy = shooter; p.lastHitT = this.t; }
        continue;
      }
      const pushR = A.push || C.BLAST_PUSH, pushV = A.pushSpeed || C.BLAST_PUSH_SPEED;
      if (d < pushR) {
        const f = 1 - d / pushR;
        const dir = tB.copy(centre).sub(lp); dir.y = Math.max(dir.y, 0.2); dir.normalize();
        if (p.manning || p.inPC) this.leave(p);
        if (p.inNest) p.inNest = null;
        const up = kind === 'shock' ? 6 : 3.5;
        p.vel.addScaledVector(dir, pushV * f); p.vel.y += up * f; p.onGround = false;
        p.health -= (A.hurt ?? 55) * f;
        if (p.remote) this.emit({ type: 'push', id: p.id, v: dir.clone().multiplyScalar(pushV * f).add(tC.set(0, up * f, 0)) });
        if (shooter && !this.friends(shooter, p)) { p.lastHitBy = shooter; p.lastHitT = this.t; }
      }
    }
    const wpos = s.toWorld(lp);
    this.emit({ type: 'impact', pos: wpos, ship: s.id, broken, pirate: !!hit.pirate, by: shooter ? shooter.id : null, kind });
    this.spawnDebris(s, broken, wpos, 1);
  }

  spawnDebris(s, broken, wpos, power) {
    for (const b of broken) {
      if (this.debris.length > 420) break;
      const out = V().copy(b.pos).sub(wpos).normalize();
      this.debris.push({
        pos: b.pos.clone(),
        vel: V().set((Math.random() - 0.5) * 5, 3 + Math.random() * 5, (Math.random() - 0.5) * 5).addScaledVector(out, 4 * power),
        type: b.type, ship: s.id, life: 4 + Math.random(), floating: false,
        rot: V().set(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        spin: V().set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10),
      });
    }
  }

  updateDebris(dt) {
    for (let n = this.debris.length - 1; n >= 0; n--) {
      const d = this.debris[n];
      d.life -= dt;
      if (d.life <= 0) { this.debris.splice(n, 1); continue; }
      const sea = waveHeight(d.pos.x, d.pos.z, this.t);
      if (d.pos.y < sea) {
        if (!d.floating) { d.floating = true; this.emit({ type: 'splash', pos: d.pos.clone().setY(sea), big: false }); }
        d.vel.multiplyScalar(Math.pow(0.1, dt)); d.vel.y += (sea - d.pos.y) * 8 * dt; d.spin.multiplyScalar(Math.pow(0.2, dt));
      } else d.vel.y -= 12 * dt;
      d.pos.addScaledVector(d.vel, dt);
      d.rot.addScaledVector(d.spin, dt);
    }
  }

  // ======================= results =======================
  crewStats(ship) {
    const ps = this.pirates.filter(p => p.home === ship);
    const sum = k => ps.reduce((a, p) => a + p.stats[k], 0);
    return { knockouts: sum('knockouts'), shots: sum('shots'), hits: sum('hits'), planks: sum('planks'), kegs: sum('kegs'), blocks: sum('blocks') };
  }
}
