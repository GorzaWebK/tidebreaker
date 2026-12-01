// Things that are only there to look at: lanterns for the night, sharks circling, a kraken in the
// middle of the ring (kept low so it never blocks a shot), and an animal wandering each deck.
// None of it is part of the game rules, so none of it is sent online.
import * as THREE from 'three';
import * as C from '../config.js';
import { waveHeight } from '../waves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mat = (c, extra = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...extra });
const box = (w, h, d, c, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? mat(c) : c); m.position.set(x, y, z); m.castShadow = true; return m; };
const DECK_Y = (C.DECK_J + 1) * C.CELL;

// ---------------- lanterns ----------------
export class Lanterns {
  constructor(match, root, quality) {
    this.match = match; this.list = [];
    const glass = new THREE.MeshBasicMaterial({ color: 0xffc46b });
    for (const s of match.ships) {
      for (const sx of [-1, 1]) {
        const g = new THREE.Group();
        g.add(box(0.06, 1.2, 0.06, 0x3b2a1a, 0, -0.6, 0));
        g.add(box(0.26, 0.04, 0.26, 0x2b2b2b, 0, 0.17, 0));
        g.add(box(0.26, 0.04, 0.26, 0x2b2b2b, 0, -0.17, 0));
        const glow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.2), glass.clone()); g.add(glow);
        const local = V(sx * (s.len / 2 - 1.6), DECK_Y + 2.2, 0);
        root.add(g);
        let light = null;
        if (quality !== 'low' && sx === 1) { light = new THREE.PointLight(0xffb45a, 0, 16, 2); g.add(light); }
        this.list.push({ s, g, glow, light, local });
      }
    }
  }
  update(t, night) {
    for (const L of this.list) {
      L.s.toWorld(L.local, L.g.position);
      L.g.visible = !(L.s.out && L.s.sink > 2);
      const on = night * (0.9 + 0.1 * Math.sin(t * 7 + L.local.x));
      L.glow.material.color.setRGB(0.35 + 0.65 * on, 0.25 + 0.52 * on, 0.15 + 0.27 * on);
      if (L.light) L.light.intensity = on * 14;
    }
  }
}

// ---------------- sharks ----------------
function sharkFin() {
  const g = new THREE.Group();
  const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(0.9, 0); shape.lineTo(0.15, 0.85); shape.lineTo(0, 0);
  const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false }), mat(0x4a5560));
  fin.position.set(-0.45, 0, -0.03); fin.rotation.y = Math.PI / 2; g.add(fin);
  const tail = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }), mat(0x4a5560));
  tail.scale.setScalar(0.45); tail.position.set(0, 0, 1.6); tail.rotation.y = Math.PI / 2; g.add(tail);
  return g;
}
export class Sharks {
  constructor(match, root) {
    this.list = [];
    const R = C.LAYOUTS[match.n].radius, n = Math.max(2, match.n);
    for (let i = 0; i < n; i++) {
      // circle in the gaps between ships, or just outside the ring
      const a = (i + 0.5) / n * Math.PI * 2 - Math.PI / 2, r = R * (i % 2 ? 0.55 : 1.45);
      const g = sharkFin(); g.scale.setScalar(1.4); root.add(g);
      this.list.push({ g, cx: Math.cos(a) * r, cz: Math.sin(a) * r, rad: 5 + (i % 3) * 2, sp: 0.35 + 0.1 * (i % 3), ph: i * 2.1, dash: null });
    }
  }
  // someone fell in: the nearest shark rushes over
  rush(pos) {
    let best = null, bd = Infinity;
    for (const s of this.list) { const d = Math.hypot(s.g.position.x - pos.x, s.g.position.z - pos.z); if (d < bd) { bd = d; best = s; } }
    if (best && bd < 40) best.dash = { from: best.g.position.clone(), to: pos.clone(), t: 0, done: false };
    return best && bd < 40;
  }
  update(t, dt, onChomp) {
    for (const s of this.list) {
      let x, z, yaw;
      if (s.dash) {
        const d = s.dash; d.t += dt / 1.1;
        const k = Math.min(1, d.t);
        x = d.from.x + (d.to.x - d.from.x) * k; z = d.from.z + (d.to.z - d.from.z) * k;
        yaw = Math.atan2(d.to.x - d.from.x, d.to.z - d.from.z);
        if (k >= 1 && !d.done) { d.done = true; onChomp && onChomp(d.to); }
        if (d.t > 1.6) { s.cx = x - Math.cos(s.ph) * s.rad; s.cz = z - Math.sin(s.ph) * s.rad; s.dash = null; }
      } else {
        s.ph += dt * s.sp;
        x = s.cx + Math.cos(s.ph) * s.rad; z = s.cz + Math.sin(s.ph) * s.rad;
        yaw = s.ph + Math.PI;
      }
      s.g.position.set(x, waveHeight(x, z, t) - 0.15, z);
      s.g.rotation.y = yaw;
    }
  }
}

// ---------------- kraken ----------------
// sits in the middle of the ring, mostly under water: a hump, two eyes, and tentacles that rise a
// little and sink again. Nothing comes higher than about 2.5 m, well under a deck-to-deck shot.
export class Kraken {
  constructor(match, root) {
    this.g = new THREE.Group(); root.add(this.g);
    const skin = mat(0x7a2a3a), under = mat(0xb5626e);
    const head = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    head.scale.set(1, 0.6, 1.2); this.g.add(head);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), mat(0xf2e6a0)); eye.position.set(sx * 1.1, 1.05, 2.85); this.g.add(eye);
      const pupil = box(0.12, 0.5, 0.12, 0x111111, sx * 1.1, 1.05, 3.27); this.g.add(pupil);
    }
    this.arms = [];
    for (let i = 0; i < 7; i++) {
      const arm = new THREE.Group(), a = i / 7 * Math.PI * 2;
      arm.position.set(Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4); arm.rotation.y = -a + Math.PI / 2;
      this.g.add(arm);
      const segs = []; let parent = arm;
      for (let k = 0; k < 6; k++) {
        const r = 0.42 * (1 - k * 0.13);
        const seg = new THREE.Group(); seg.position.y = k ? 0.55 : -0.6; parent.add(seg);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, 0.6, 6), k % 2 ? under : skin); m.position.y = 0.3; seg.add(m);
        segs.push(seg); parent = seg;
      }
      this.arms.push({ arm, segs, ph: i * 1.3, rise: 0 });
    }
    this.next = 4;
  }
  update(t, dt) {
    this.g.position.set(0, waveHeight(0, 0, t) - 0.9 + Math.sin(t * 0.6) * 0.15, 0);
    this.g.rotation.y = Math.sin(t * 0.1) * 0.4;
    // now and then one tentacle rises up out of the water, curls, and sinks
    this.next -= dt;
    if (this.next <= 0) { const a = this.arms[(Math.random() * this.arms.length) | 0]; if (a.rise <= 0) a.rise = 0.0001; this.next = 3 + Math.random() * 5; }
    for (const a of this.arms) {
      if (a.rise > 0) { a.rise += dt / 5; if (a.rise >= 1) a.rise = 0; }
      const up = a.rise > 0 ? Math.sin(a.rise * Math.PI) : 0;
      a.arm.position.y = -1.8 + up * 2.2;
      a.segs.forEach((s, k) => { s.rotation.x = 0.25 + Math.sin(t * 1.4 + a.ph + k * 0.6) * 0.25 + up * 0.18 * k; });
    }
  }
}

// ---------------- an animal on every deck ----------------
const ANIMALS = ['cat', 'parrot', 'dog', 'crab', 'goat', 'tortoise'];
function animalModel(kind) {
  const g = new THREE.Group(), b = new THREE.Group(); g.add(b); g.userData.body = b;
  const legs = [];
  const leg = (c, x, z, h = 0.18, w = 0.06) => { const l = box(w, h, w, c, x, h / 2, z); b.add(l); legs.push(l); };
  if (kind === 'cat') {
    b.add(box(0.2, 0.18, 0.45, 0x2d2d2d, 0, 0.28, 0)); b.add(box(0.18, 0.17, 0.16, 0x2d2d2d, 0, 0.4, 0.27));
    b.add(box(0.05, 0.07, 0.03, 0x2d2d2d, -0.06, 0.52, 0.27)); b.add(box(0.05, 0.07, 0.03, 0x2d2d2d, 0.06, 0.52, 0.27));
    b.add(box(0.04, 0.04, 0.02, 0x9be36a, -0.05, 0.42, 0.355)); b.add(box(0.04, 0.04, 0.02, 0x9be36a, 0.05, 0.42, 0.355));
    const tail = box(0.04, 0.3, 0.04, 0x2d2d2d, 0, 0.45, -0.24); tail.rotation.x = -0.4; b.add(tail);
    for (const [x, z] of [[-0.06, 0.15], [0.06, 0.15], [-0.06, -0.15], [0.06, -0.15]]) leg(0x2d2d2d, x, z, 0.2);
  } else if (kind === 'dog') {
    b.add(box(0.24, 0.22, 0.55, 0xa8723c, 0, 0.36, 0)); b.add(box(0.2, 0.2, 0.22, 0xa8723c, 0, 0.5, 0.34));
    b.add(box(0.12, 0.1, 0.12, 0x6e4622, 0, 0.45, 0.48)); b.add(box(0.06, 0.12, 0.04, 0x6e4622, -0.09, 0.58, 0.3)); b.add(box(0.06, 0.12, 0.04, 0x6e4622, 0.09, 0.58, 0.3));
    const tail = box(0.05, 0.22, 0.05, 0xa8723c, 0, 0.5, -0.3); tail.rotation.x = -0.6; b.add(tail); g.userData.tail = tail;
    for (const [x, z] of [[-0.08, 0.18], [0.08, 0.18], [-0.08, -0.18], [0.08, -0.18]]) leg(0x8a5a2e, x, z, 0.26, 0.07);
  } else if (kind === 'goat') {
    b.add(box(0.26, 0.26, 0.55, 0xe8e2d3, 0, 0.45, 0)); b.add(box(0.18, 0.2, 0.24, 0xe8e2d3, 0, 0.62, 0.33));
    for (const sx of [-1, 1]) { const h = box(0.04, 0.16, 0.04, 0x8a7a5a, sx * 0.06, 0.78, 0.28); h.rotation.x = -0.6; b.add(h); }
    b.add(box(0.05, 0.1, 0.05, 0xb8ad94, 0, 0.5, 0.45));   // beard
    for (const [x, z] of [[-0.09, 0.18], [0.09, 0.18], [-0.09, -0.18], [0.09, -0.18]]) leg(0x6a5f4a, x, z, 0.32, 0.06);
  } else if (kind === 'crab') {
    b.add(box(0.34, 0.12, 0.26, 0xd8432a, 0, 0.14, 0));
    for (const sx of [-1, 1]) {
      b.add(box(0.03, 0.08, 0.03, 0xd8432a, sx * 0.07, 0.24, 0.1)); b.add(box(0.05, 0.05, 0.05, 0x111111, sx * 0.07, 0.29, 0.1));
      const claw = box(0.1, 0.08, 0.12, 0xe0552f, sx * 0.24, 0.16, 0.16); b.add(claw);
      for (let k = 0; k < 3; k++) { const l = box(0.18, 0.03, 0.03, 0xb83a24, sx * 0.24, 0.07, -0.08 + k * 0.08); l.rotation.z = sx * 0.4; b.add(l); legs.push(l); }
    }
  } else if (kind === 'tortoise') {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x5c6b2e)); shell.scale.set(1, 0.7, 1.25); shell.position.y = 0.1; b.add(shell);
    b.add(box(0.12, 0.1, 0.14, 0x9a9a62, 0, 0.14, 0.38));
    for (const [x, z] of [[-0.18, 0.18], [0.18, 0.18], [-0.18, -0.18], [0.18, -0.18]]) leg(0x8a8a58, x, z, 0.12, 0.09);
  } else {   // parrot
    b.add(box(0.14, 0.24, 0.14, 0xd8302a, 0, 0.26, 0)); b.add(box(0.13, 0.13, 0.13, 0xd8302a, 0, 0.44, 0.03));
    b.add(box(0.05, 0.06, 0.07, 0xf2c542, 0, 0.42, 0.12));
    for (const sx of [-1, 1]) { const w = box(0.03, 0.2, 0.12, 0x2f6fc9, sx * 0.085, 0.28, -0.01); b.add(w); legs.push(w); }
    b.add(box(0.08, 0.16, 0.04, 0x2a9a4a, 0, 0.13, -0.1));
    leg(0x555555, -0.03, 0, 0.12, 0.025); leg(0x555555, 0.03, 0, 0.12, 0.025);
  }
  g.userData.legs = legs;
  return g;
}
const SPEED = { cat: 0.9, dog: 1.3, goat: 0.8, crab: 0.5, tortoise: 0.25, parrot: 1.8 };
export class ShipAnimals {
  constructor(match, root) {
    this.list = match.ships.map((s, i) => {
      const kind = ANIMALS[i % ANIMALS.length], g = animalModel(kind);
      root.add(g);
      const a = { s, kind, g, pos: V(0, DECK_Y, 0), to: null, wait: Math.random() * 2, yaw: 0, phase: 0, hop: 0 };
      a.pos.copy(this.spot(s) || V(0, DECK_Y, 0));
      return a;
    });
  }
  // a random spot on top of the ship that's clear to stand on
  spot(s) {
    const g = s.grid;
    for (let n = 0; n < 20; n++) {
      const i = 3 + ((Math.random() * (g.nx - 6)) | 0), k = 2 + ((Math.random() * (g.nz - 4)) | 0);
      let j = C.DECK_J + 3; while (j > C.DECK_J - 1 && !g.solid(i, j, k)) j--;
      if (j < C.DECK_J || g.solid(i, j + 1, k) || g.solid(i, j + 2, k)) continue;
      return V(g.colX(i), (j + 1) * C.CELL, g.colZ(k));
    }
    return null;
  }
  update(t, dt) {
    for (const a of this.list) {
      const gone = a.s.out && a.s.sink > 0.5;
      a.g.visible = !gone;
      if (gone) continue;
      if (!a.to) { a.wait -= dt; if (a.wait <= 0) { a.to = this.spot(a.s); a.wait = 2 + Math.random() * 4; if (a.to) a.from = a.pos.clone(), a.hop = 0; } }
      let moving = false;
      if (a.to) {
        const d = a.to.clone().sub(a.pos), flat = Math.hypot(d.x, d.z), sp = SPEED[a.kind];
        if (flat < 0.08) { a.pos.copy(a.to); a.to = null; }
        else {
          const step = Math.min(flat, sp * dt);
          a.pos.x += d.x / flat * step; a.pos.z += d.z / flat * step;
          const total = Math.max(0.01, Math.hypot(a.to.x - a.from.x, a.to.z - a.from.z)), k = 1 - flat / total;
          a.pos.y = a.from.y + (a.to.y - a.from.y) * k + (a.kind === 'parrot' ? Math.sin(k * Math.PI) * 1.2 : 0);
          // crabs walk sideways
          a.yaw = Math.atan2(d.x, d.z) + (a.kind === 'crab' ? Math.PI / 2 : 0);
          moving = true;
        }
      }
      a.phase += dt * (moving ? 12 : 0);
      a.g.position.copy(a.s.toWorld(a.pos));
      a.g.quaternion.copy(a.s.quat).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a.yaw));
      a.g.userData.legs.forEach((l, n) => { l.rotation.x = moving ? Math.sin(a.phase + n * Math.PI) * (a.kind === 'parrot' ? 1.2 : 0.5) : 0; });
      if (a.g.userData.tail) a.g.userData.tail.rotation.z = Math.sin(t * 9) * 0.5;
      a.g.userData.body.position.y = moving && a.kind !== 'parrot' ? Math.abs(Math.sin(a.phase)) * 0.02 : 0;
    }
  }
}
