// Draws a ship: its blocks, deck clutter, masts, sails, rigging, flag and cannons.
import * as THREE from 'three';
import * as C from '../config.js';
import { cellCenter, idx, HULL, DECK, RAIL, TRIM, STAIR, floorLayer, isCannonPort } from '../shipgrid.js';
import { plankTexture, sailTexture, flagTexture } from './textures.js';

const { CELL, NX, NZ, DECK_J, QUARTER_I, FORE_I } = C;
export const TEAM_COLOR = {
  blue: new THREE.Color('#2f6fe0'), red: new THREE.Color('#d8382f'),
};
export const TEAM_COLOR_ALT = {   // colour-blind friendly palette
  blue: new THREE.Color('#2f6fe0'), red: new THREE.Color('#f08a1c'),
};

function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

const BASE = {
  [HULL]: new THREE.Color('#6e4528'),
  [DECK]: new THREE.Color('#c79a63'),
  [RAIL]: new THREE.Color('#7c4a28'),
  [STAIR]: new THREE.Color('#a87a48'),
};
const BELOW_WATER = new THREE.Color('#3e5a52');   // weed-green bottom paint
const GOLD = new THREE.Color('#d9a632');
const WINDOW = new THREE.Color('#ffd98a');
const PORT = new THREE.Color('#2a1a10');

let sharedPlank = null, sharedSail = null;

export class ShipView {
  constructor(scene, ship, palette) {
    this.ship = ship;
    this.palette = palette;
    this.group = new THREE.Group();
    scene.add(this.group);
    const g = ship.grid;
    sharedPlank = sharedPlank || plankTexture();
    sharedSail = sharedSail || sailTexture();

    // ---- blocks ----
    const geo = new THREE.BoxGeometry(CELL, CELL, CELL);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: sharedPlank });
    this.blocks = new THREE.InstancedMesh(geo, mat, g.cells.length);
    this.blocks.castShadow = true; this.blocks.receiveShadow = true;
    this.group.add(this.blocks);
    this.baseColors = [];
    const team = palette[ship.team];
    const waterJ = Math.floor(-C.SHIP_BASE_Y / CELL);
    g.cells.forEach(n => {
      const i = n % NX, k = Math.floor(n / NX) % NZ, j = Math.floor(n / (NX * NZ));
      const t = g.type[n];
      const col = new THREE.Color();
      if (t === TRIM) col.copy(team).multiplyScalar(0.9);
      else if (t === HULL && j < waterJ) col.copy(BELOW_WATER);
      else col.copy(BASE[t] || BASE[HULL]);
      // a gold band and gunport squares along the hull
      const side = k <= 1 || k >= NZ - 2 || g.type[idx(i, j, k + (k < NZ / 2 ? -1 : 1))] === undefined;
      if (t === HULL && j === DECK_J - 2 && (i % 5 === 2) && i > 6 && i < NX - 8) col.copy(PORT);
      if (t === HULL && j === waterJ && i > 1 && i < NX - 3) col.copy(GOLD).multiplyScalar(0.85);
      // stern cabin windows
      if (t === DECK && i === 0 && j > DECK_J && j < floorLayer(0) && k > 3 && k < NZ - 4 && k % 2 === 0) col.copy(WINDOW);
      let shade = 1;
      if (t === DECK || t === STAIR) shade = 0.9 + 0.12 * hash(k * 13 + Math.floor(i / 7) * 3) + 0.04 * hash(n);
      else shade = 0.86 + 0.14 * hash(j * 7 + Math.floor(i / 9) * 5) + 0.05 * hash(n);
      if (col.equals(WINDOW)) shade = 1;
      col.multiplyScalar(shade);
      this.baseColors.push(col);
    });
    this.version = -1;
    this.mtx = new THREE.Matrix4();

    // ---- deck clutter tied to the block it sits on (it vanishes if that block breaks) ----
    this.decor = [];
    const add = (obj, i, j, k) => {
      this.group.add(obj);
      this.decor.push({ obj, n: idx(i, j, k) });
    };
    const woodDark = new THREE.MeshLambertMaterial({ color: 0x5a3a22, flatShading: true });
    const woodMid = new THREE.MeshLambertMaterial({ color: 0x9a6a3c, flatShading: true });
    const ironMat = new THREE.MeshLambertMaterial({ color: 0x2b2d31, flatShading: true });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xd9a632, flatShading: true });
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0xc9b07a, flatShading: true });
    const deckTop = j => (j + 1) * CELL;
    const pos = (i, k) => [(i + 0.5) * CELL - NX * CELL / 2, (k + 0.5) * CELL - NZ * CELL / 2];
    const barrel = () => {
      const b = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.62, 9), woodMid);
      body.scale.set(1, 1, 1);
      const bulge = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.3, 9), woodMid);
      for (const y of [-0.22, 0.22]) {
        const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.05, 9), ironMat);
        hoop.position.y = y; b.add(hoop);
      }
      b.add(body, bulge);
      b.children.forEach(m => { m.castShadow = true; });
      return b;
    };
    const crate = () => {
      const c = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), woodMid);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.62), woodDark);
      const band2 = band.clone(); band.position.y = 0.2; band2.position.y = -0.2;
      const x1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.75, 0.62), woodDark);
      x1.rotation.z = 0.78;
      c.add(box, band, band2, x1);
      c.children.forEach(m => { m.castShadow = true; });
      return c;
    };
    // barrels and crates by the masts and on the quarterdeck
    for (const [i, k, kind] of [[14, 2, 'b'], [15, 2, 'b'], [14, 3, 'c'], [31, 3, 'b'], [30, 2, 'c'], [3, 3, 'b'], [4, 3, 'b'], [3, 12, 'c'], [41, 11, 'b'], [41, 4, 'c'], [24, 2, 'b']]) {
      const j = floorLayer(i);
      const o = kind === 'b' ? barrel() : crate();
      const [x, z] = pos(i, k);
      o.position.set(x, deckTop(j) + 0.31, z);
      o.rotation.y = hash(i * 31 + k) * 3;
      add(o, i, j, k);
    }
    // ship's wheel on the quarterdeck
    {
      const i = 6, k = NZ / 2, j = floorLayer(i);
      const wheel = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 0.2), woodDark);
      post.position.y = 0.45;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 5, 12), woodMid);
      rim.position.y = 1.0; rim.rotation.y = Math.PI / 2;
      wheel.add(post, rim);
      for (let s = 0; s < 8; s++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.02, 0.04), woodMid);
        sp.position.y = 1.0; sp.rotation.x = s * Math.PI / 8;
        wheel.add(sp);
      }
      const [x, z] = pos(i, k);
      wheel.position.set(x, deckTop(j), z - CELL / 2);
      add(wheel, i, j, k);
    }
    // stacks of cannonballs behind the guns
    for (const ci of C.CANNON_I) {
      const k = NZ / 2 + 1, i = ci + 3 <= 35 ? ci + 3 : ci - 2, j = DECK_J;
      const pile = new THREE.Group();
      for (const [x, y, z] of [[-0.12, 0.11, -0.1], [0.12, 0.11, -0.1], [0, 0.11, 0.12], [0, 0.3, 0]]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 5), ironMat);
        b.position.set(x, y, z); pile.add(b);
      }
      const [x, z] = pos(i, k);
      pile.position.set(x, deckTop(j), z);
      add(pile, i, j, k);
    }
    // coiled ropes
    for (const [i, k] of [[19, 3], [34, 12], [11, 4]]) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 5, 10), ropeMat);
      coil.rotation.x = Math.PI / 2;
      const [x, z] = pos(i, k);
      coil.position.set(x, deckTop(DECK_J) + 0.07, z);
      add(coil, i, DECK_J, k);
    }
    // lanterns on the stern rail
    for (const k of [2, NZ - 3]) {
      const i = 0, j = floorLayer(0) + 2;
      const lan = new THREE.Group();
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.4, 6), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 6), ironMat);
      cap.position.y = 0.28;
      lan.add(cage, cap);
      const [x, z] = pos(i, k);
      lan.position.set(x, deckTop(j) + 0.2, z);
      add(lan, i, j, k);
    }
    // figurehead and bowsprit (tied to the bow blocks)
    {
      const i = NX - 2, j = DECK_J, k = NZ / 2;
      const bow = new THREE.Group();
      const sprit = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.17, 7, 7), woodDark);
      sprit.rotation.z = -Math.PI / 2 + 0.3;
      sprit.position.set(3.2, 1.6, 0);
      const fig = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.1, 6), goldMat);
      fig.rotation.z = -Math.PI / 2 + 0.4;
      fig.position.set(1.0, 0.1, 0);
      bow.add(sprit, fig);
      bow.position.set(NX * CELL / 2 - 1.2, deckTop(j), -CELL / 2);
      add(bow, i, j, k);
      this.bowspritTip = new THREE.Vector3(NX * CELL / 2 - 1.2 + 6.4, deckTop(j) + 2.6, -CELL / 2);
    }
    // anchors hanging on the bow
    for (const s of [-1, 1]) {
      const i = NX - 6, j = DECK_J - 1, k = s < 0 ? 1 : NZ - 2;
      const anc = new THREE.Group();
      const shank = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), ironMat);
      const arm = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 4, 8, Math.PI), ironMat);
      arm.rotation.z = Math.PI; arm.position.y = -0.4;
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 0.08), ironMat);
      stock.position.y = 0.5;
      anc.add(shank, arm, stock);
      const [x] = pos(i, k);
      anc.position.set(x, (j + 0.5) * CELL, s * (CELL * 2.3));
      anc.rotation.y = Math.PI / 2;
      add(anc, i, j, k);
    }

    // ---- masts, sails, crow's nest ----
    const wood = woodDark;
    const sailMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: sharedSail, side: THREE.DoubleSide, flatShading: true });
    const stripeMat = new THREE.MeshLambertMaterial({ color: team, side: THREE.DoubleSide, flatShading: true });
    this.mastTops = [];
    this.masts = ship.masts.map((m, mi) => {
      const pivot = new THREE.Group();
      pivot.position.set(m.x, (DECK_J + 1) * CELL, 0);
      const H = mi === 0 ? 13 : 12;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, H, 8), wood);
      pole.position.y = H / 2; pole.castShadow = true;
      pivot.add(pole);
      // crow's nest
      const nest = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.6, 0.55, 8, 1, true), woodMid);
      nest.material = woodMid; nest.position.y = H * 0.86;
      const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 8), woodDark);
      floor.position.y = H * 0.86 - 0.26;
      pivot.add(nest, floor);
      const sails = [[H * 0.36, 6.8, 3.8], [H * 0.66, 5.0, 2.8]];
      for (const [y, w, h] of sails) {
        const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, w + 0.8, 6), wood);
        yard.rotation.x = Math.PI / 2; yard.position.set(0, y + h / 2, 0);
        pivot.add(yard);
        const sg = new THREE.PlaneGeometry(w, h, 8, 5);
        const p = sg.attributes.position;
        for (let q = 0; q < p.count; q++) {
          const sx = p.getX(q) / (w / 2), sy = p.getY(q) / (h / 2);
          p.setZ(q, (1 - sx * sx) * (1 - sy * sy * 0.45) * 0.85);
        }
        sg.computeVertexNormals();
        const sail = new THREE.Mesh(sg, sailMat);
        sail.rotation.y = Math.PI / 2;
        sail.position.set(0.18, y, 0);
        sail.castShadow = true;
        pivot.add(sail);
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.98, h * 0.2, 8, 1), stripeMat);
        const sp = stripe.geometry.attributes.position;
        for (let q = 0; q < sp.count; q++) { const sx = sp.getX(q) / (w / 2); sp.setZ(q, (1 - sx * sx) * 0.85 * 0.98 + 0.03); }
        stripe.rotation.y = Math.PI / 2;
        stripe.position.set(0.18, y, 0);
        pivot.add(stripe);
      }
      if (mi === 0) {
        const fg = new THREE.PlaneGeometry(2.0, 1.25, 8, 1);
        fg.translate(1.0, 0, 0);
        const flag = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ map: flagTexture(team), side: THREE.DoubleSide }));
        flag.position.set(0, H + 0.1, 0);
        pivot.add(flag);
        this.flag = flag;
        this.flagBase = fg.attributes.position.array.slice();
      } else {
        const pen = new THREE.Mesh(new THREE.ConeGeometry(0.25, 2.2, 3), stripeMat);
        pen.rotation.z = -Math.PI / 2; pen.position.set(1.1, H + 0.1, 0);
        pivot.add(pen);
      }
      this.mastTops.push(new THREE.Vector3(m.x, (DECK_J + 1) * CELL + H * 0.84, 0));
      this.group.add(pivot);
      return pivot;
    });

    // ---- rigging: shrouds from the crow's nests down to the rails, and stays between masts ----
    const pts = [];
    for (const top of this.mastTops) {
      for (const s of [-1, 1]) {
        for (let r = -2; r <= 2; r++) {
          const base = new THREE.Vector3(top.x + r * 0.45, (DECK_J + 2.6) * CELL, s * (NZ * CELL / 2 - 0.4));
          pts.push(top.clone().add(new THREE.Vector3(r * 0.1, 0, s * 0.5)), base);
        }
        // ratlines (rungs)
        for (let h = 1; h < 8; h++) {
          const f = h / 8;
          const a = new THREE.Vector3(top.x - 0.9, (DECK_J + 2.6) * CELL, s * (NZ * CELL / 2 - 0.4)).lerp(top.clone().add(new THREE.Vector3(-0.2, 0, s * 0.5)), f);
          const b = new THREE.Vector3(top.x + 0.9, (DECK_J + 2.6) * CELL, s * (NZ * CELL / 2 - 0.4)).lerp(top.clone().add(new THREE.Vector3(0.2, 0, s * 0.5)), f);
          pts.push(a, b);
        }
      }
    }
    pts.push(this.mastTops[0].clone(), this.mastTops[1].clone());
    pts.push(this.mastTops[1].clone().add(new THREE.Vector3(0, 1.5, 0)), this.bowspritTip.clone());
    pts.push(this.mastTops[0].clone().add(new THREE.Vector3(0, 1.5, 0)), new THREE.Vector3(-NX * CELL / 2 + 0.6, (floorLayer(0) + 3) * CELL, 0));
    this.rigging = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x3b2c1e, transparent: true, opacity: 0.85 }));
    this.group.add(this.rigging);
    this.riggingMasts = this.mastTops.length;

    // ---- cannons ----
    const iron = new THREE.MeshLambertMaterial({ color: 0x2b2d31 });
    const carriageMat = new THREE.MeshLambertMaterial({ color: 0x4a2e1a, flatShading: true });
    const rubbleMat = new THREE.MeshLambertMaterial({ color: 0x55504a, flatShading: true });
    this.cannons = ship.cannons.map(c => {
      const root = new THREE.Group();
      root.position.copy(c.pivot);
      const yawG = new THREE.Group();
      root.add(yawG);
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.32, 1.25), carriageMat);
      carriage.position.y = -0.36; carriage.castShadow = true;
      const cheekL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.35, 1.0), carriageMat);
      cheekL.position.set(-0.32, -0.1, 0.05);
      const cheekR = cheekL.clone(); cheekR.position.x = 0.32;
      yawG.add(carriage, cheekL, cheekR);
      for (const sx of [-0.42, 0.42]) for (const sz of [-0.42, 0.42]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.1, 10), carriageMat);
        w.rotation.z = Math.PI / 2; w.position.set(sx, -0.42, sz);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 6), iron);
        hub.rotation.z = Math.PI / 2; hub.position.copy(w.position);
        yawG.add(w, hub);
      }
      const pitchG = new THREE.Group();
      yawG.add(pitchG);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.25, 1.75, 12), iron);
      barrel.rotation.x = Math.PI / 2; barrel.position.z = 0.35; barrel.castShadow = true;
      pitchG.add(barrel);
      for (const z of [-0.2, 0.55, 1.18]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(z > 1 ? 0.19 : 0.235, 0.045, 6, 12), iron);
        ring.position.z = z;
        pitchG.add(ring);
      }
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), iron);
      knob.position.z = -0.58;
      pitchG.add(knob);
      const rubble = new THREE.Group();
      for (let r = 0; r < 5; r++) {
        const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + hash(r + c.n * 9) * 0.12, 0), rubbleMat);
        b.position.set((hash(r * 3 + c.n) - 0.5) * 0.9, -0.45, (hash(r * 7 + c.n) - 0.5) * 0.9);
        rubble.add(b);
      }
      const bent = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.25, 1.5, 10), iron);
      bent.rotation.set(Math.PI / 2 - 0.4, 0.5, 0); bent.position.set(0, -0.35, 0);
      rubble.add(bent);
      rubble.visible = false;
      root.add(rubble);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.85, depthWrite: false });
      const reloadRing = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.76, 32, 1, 0, Math.PI * 2), ringMat);
      reloadRing.rotation.x = -Math.PI / 2; reloadRing.position.y = -0.53;
      root.add(reloadRing);
      this.group.add(root);
      return { root, yawG, pitchG, rubble, reloadRing, ringMat, lastFrac: -1 };
    });

    this.sync(true);
  }

  sync(force) {
    const g = this.ship.grid;
    if (!force && g.version === this.version) return;
    this.version = g.version;
    const v = new THREE.Vector3(), col = new THREE.Color();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    g.cells.forEach((n, slot) => {
      const hp = g.hp[n];
      if (!hp) { this.blocks.setMatrixAt(slot, zero); return; }
      const i = n % NX, k = Math.floor(n / NX) % NZ, j = Math.floor(n / (NX * NZ));
      cellCenter(i, j, k, v);
      this.mtx.makeTranslation(v.x, v.y, v.z);
      this.blocks.setMatrixAt(slot, this.mtx);
      col.copy(this.baseColors[slot]);
      if (hp < g.maxHp(n)) col.multiplyScalar(0.5);  // cracked and scorched
      this.blocks.setColorAt(slot, col);
    });
    this.blocks.instanceMatrix.needsUpdate = true;
    if (this.blocks.instanceColor) this.blocks.instanceColor.needsUpdate = true;
    for (const d of this.decor) d.obj.visible = g.hp[d.n] > 0;
  }

  update(t) {
    const s = this.ship;
    this.group.position.copy(s.pos);
    this.group.quaternion.copy(s.quat);
    this.sync(false);
    let anyFallen = false;
    s.masts.forEach((m, mi) => {
      const pv = this.masts[mi];
      if (m.fallen) {
        anyFallen = true;
        const a = Math.min(1, m.fallT * m.fallT * 0.9) * 1.45;
        pv.rotation.x = -a;
        if (m.fallT > 5) pv.visible = false;
      } else { pv.rotation.x = 0; pv.visible = true; }
    });
    this.rigging.visible = !anyFallen;
    if (this.flag) {
      const p = this.flag.geometry.attributes.position;
      for (let q = 0; q < p.count; q++) {
        const x = this.flagBase[q * 3];
        p.setZ(q, Math.sin(x * 3 - t * 7) * 0.16 * x);
      }
      p.needsUpdate = true;
    }
    s.cannons.forEach((c, n) => {
      const v = this.cannons[n];
      v.yawG.visible = !c.broken;
      v.rubble.visible = c.broken;
      v.yawG.rotation.y = c.yaw;
      v.pitchG.rotation.x = -c.pitch;
      v.yawG.position.set(-Math.sin(c.yaw) * c.recoil * 0.35, 0, -Math.cos(c.yaw) * c.recoil * 0.35);
      const frac = c.broken ? 0 : 1 - c.reload / C.RELOAD;
      if (Math.abs(frac - v.lastFrac) > 0.01) {
        v.lastFrac = frac;
        v.reloadRing.geometry.dispose();
        v.reloadRing.geometry = new THREE.RingGeometry(0.66, 0.76, 32, 1, 0, Math.max(0.001, Math.PI * 2 * frac));
      }
      v.reloadRing.visible = !c.broken;
      v.ringMat.color.set(frac >= 1 ? 0x7dff8a : 0xffd34d);
    });
  }
}
