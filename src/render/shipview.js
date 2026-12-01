// Draws one ship: its blocks, planks, gear, masts, sails, rigging and flag.
import * as THREE from 'three';
import * as C from '../config.js';
import { HULL, DECK, RAIL, TRIM, STAIR, FLOOR } from '../shipgrid.js';
import { plankTexture, sailTexture, flagTexture, crackTexture } from './textures.js';
import * as I from './items.js';

const { CELL, DECK_J } = C;
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

const BASE = {
  [HULL]: new THREE.Color('#6e4528'), [DECK]: new THREE.Color('#c79a63'), [RAIL]: new THREE.Color('#7c4a28'),
  [STAIR]: new THREE.Color('#a87a48'), [FLOOR]: new THREE.Color('#8a6040'),
};
const GOLD = new THREE.Color('#d9a632'), PORT = new THREE.Color('#2a1a10'), WINDOW = new THREE.Color('#ffd98a');
let plankTex = null, sailTex = null, crackTex = null;

export class ShipView {
  constructor(scene, ship, color) {
    this.ship = ship;
    this.color = new THREE.Color(color);
    const g = ship.grid;
    this.group = new THREE.Group();
    scene.add(this.group);
    plankTex = plankTex || plankTexture();
    sailTex = sailTex || sailTexture();

    // ---- blocks ----
    crackTex = crackTex || crackTexture();
    const blockGeo = new THREE.BoxGeometry(CELL, CELL, CELL);
    this.damage = new Float32Array(g.cells.length);
    blockGeo.setAttribute('aDamage', new THREE.InstancedBufferAttribute(this.damage, 1));
    const blockMat = new THREE.MeshLambertMaterial({ map: plankTex });
    // blocks crack as they get close to breaking (no health bars)
    blockMat.onBeforeCompile = sh => {
      sh.uniforms.crackMap = { value: crackTex };
      sh.vertexShader = 'attribute float aDamage;\nvarying float vDamage;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDamage = aDamage;');
      sh.fragmentShader = 'uniform sampler2D crackMap;\nvarying float vDamage;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        vec4 ck = texture2D(crackMap, vMapUv);
        float crack = step(0.45, vDamage) * ck.r + step(0.7, vDamage) * ck.g;
        diffuseColor.rgb *= (1.0 - 0.18 * vDamage) * (1.0 - 0.8 * clamp(crack, 0.0, 1.0));`);
    };
    this.blocks = new THREE.InstancedMesh(blockGeo, blockMat, g.cells.length);
    this.blocks.castShadow = true; this.blocks.receiveShadow = true;
    this.group.add(this.blocks);
    this.baseColors = g.cells.map(n => {
      const [i, j, k] = g.ijk(n), t = g.type[n];
      const col = new THREE.Color();
      if (t === TRIM) col.copy(this.color).multiplyScalar(0.9);
      else col.copy(BASE[t] || BASE[HULL]);
      if (t === HULL && j === 1 && i > 1 && i < g.nx - 3) col.copy(GOLD).multiplyScalar(0.85);
      if (t === HULL && j === DECK_J - 2 && i % 5 === 2 && i > 4 && i < g.nx - 6) col.copy(PORT);
      if (t === DECK && i === 0 && j > DECK_J && j < g.floorLayer(0) && k > 3 && k < g.nz - 4 && k % 2 === 0) col.copy(WINDOW);
      const shade = (t === DECK || t === STAIR || t === FLOOR) ? 0.9 + 0.12 * hash(k * 13 + Math.floor(i / 7) * 3) + 0.04 * hash(n)
        : 0.86 + 0.14 * hash(j * 7 + Math.floor(i / 9) * 5) + 0.05 * hash(n);
      if (!col.equals(WINDOW)) col.multiplyScalar(shade);
      return col;
    });
    this.version = -1;

    // ---- planks players put down ----
    this.planks = new THREE.InstancedMesh(new THREE.BoxGeometry(C.PLANK.len, C.PLANK.thick, C.PLANK.wide), new THREE.MeshLambertMaterial({ map: plankTex, color: 0xd8b07a }), C.MAX_PLANKS);
    this.planks.count = 0; this.planks.castShadow = true; this.planks.receiveShadow = true;
    this.group.add(this.planks);
    this.plankVersion = -1;

    // ---- a lantern in the hold ----
    const holdLight = new THREE.PointLight(0xffc070, 6, 14, 1.5);
    holdLight.position.set(0, 2.4, 0);
    this.group.add(holdLight);

    // ---- gear ----
    const hex = this.color.getHex();
    this.gearViews = ship.gear.map(gr => {
      let obj;
      switch (gr.kind) {
        case 'cannon': obj = this.cannonModel(gr); break;
        case 'pcannon': obj = I.playerCannon(hex); break;
        case 'barrel': obj = I.plankBarrel(); break;
        case 'rack': obj = I.weaponRack(); obj.rotation.y = Math.PI; break;
        case 'platform': obj = I.respawnPlatform(hex); break;
        case 'mast': obj = this.mastModel(gr); break;
      }
      if (gr.kind !== 'cannon' && gr.kind !== 'mast') obj.position.copy(gr.pos);
      this.group.add(obj);
      let rubble = null;
      if (gr.kind !== 'mast' && gr.kind !== 'platform') {
        rubble = this.rubble(gr.kind === 'pcannon' ? 1.2 : gr.kind === 'cannon' ? 0.9 : 0.6);
        rubble.position.copy(gr.pos);
        rubble.visible = false;
        this.group.add(rubble);
      }
      return { gear: gr, obj, rubble };
    });
    this.pcBarrel = this.gearViews.find(v => v.gear.kind === 'pcannon').obj.children.find(c => c.isGroup);

    // ---- ship's wheel, lanterns, anchors ----
    this.decor = [];
    const wood = new THREE.MeshLambertMaterial({ color: 0x9a6a3c, flatShading: true }), dark = new THREE.MeshLambertMaterial({ color: 0x5a3a22, flatShading: true });
    const iron = new THREE.MeshLambertMaterial({ color: 0x2b2d31, flatShading: true });
    const tie = (obj, i, j, k) => { this.group.add(obj); this.decor.push({ obj, n: g.idx(i, j, k) }); };
    {
      const i = Math.max(2, Math.round(g.spec.quarterI * 0.7)), k = Math.round(g.nz / 2), j = g.floorLayer(i);
      const w = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 0.2), dark); post.position.y = 0.45;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 5, 12), wood); rim.position.y = 1.0; rim.rotation.y = Math.PI / 2;
      w.add(post, rim);
      for (let s = 0; s < 8; s++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.02, 0.04), wood); sp.position.y = 1.0; sp.rotation.x = s * Math.PI / 8; w.add(sp); }
      w.position.set(g.colX(i), (j + 1) * CELL, g.colZ(k) - CELL / 2);
      w.children.forEach(m => { m.castShadow = true; });
      tie(w, i, j, k);
    }
    for (const k of [2, g.nz - 3]) {
      const j = g.floorLayer(0) + 2, lan = new THREE.Group();
      lan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.4, 6), new THREE.MeshBasicMaterial({ color: 0xffd27a })));
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 6), iron); cap.position.y = 0.28; lan.add(cap);
      lan.position.set(g.colX(0), (j + 1) * CELL + 0.2, g.colZ(k));
      tie(lan, 0, j, k);
    }
    {
      const i = g.nx - 2, j = DECK_J, k = Math.round(g.nz / 2);
      const bow = new THREE.Group();
      const sprit = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.17, 6, 7), dark); sprit.rotation.z = -Math.PI / 2 + 0.3; sprit.position.set(2.8, 1.5, 0);
      const fig = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.1, 6), new THREE.MeshLambertMaterial({ color: 0xd9a632, flatShading: true })); fig.rotation.z = -Math.PI / 2 + 0.4; fig.position.set(1.0, 0.1, 0);
      bow.add(sprit, fig);
      bow.position.set(g.nx * CELL / 2 - 1.2, (j + 1) * CELL, -CELL / 2);
      tie(bow, i, j, k);
      this.bowTip = new THREE.Vector3(g.nx * CELL / 2 - 1.2 + 5.6, (j + 1) * CELL + 2.3, -CELL / 2);
    }

    // ---- rigging between the masts and down to the rails ----
    const pts = [];
    const tops = ship.masts.map(m => new THREE.Vector3(m.pos.x, (DECK_J + 1) * CELL + this.mastH(m) * 0.84, 0));
    for (const top of tops) for (const s of [-1, 1]) {
      for (let r = -2; r <= 2; r++) pts.push(top.clone().add(new THREE.Vector3(r * 0.1, 0, s * 0.5)), new THREE.Vector3(top.x + r * 0.45, (DECK_J + 2.6) * CELL, s * (g.nz * CELL / 2 - 0.4)));
      for (let h = 1; h < 8; h++) {
        const f = h / 8;
        pts.push(new THREE.Vector3(top.x - 0.9, (DECK_J + 2.6) * CELL, s * (g.nz * CELL / 2 - 0.4)).lerp(top.clone().add(new THREE.Vector3(-0.2, 0, s * 0.5)), f),
                 new THREE.Vector3(top.x + 0.9, (DECK_J + 2.6) * CELL, s * (g.nz * CELL / 2 - 0.4)).lerp(top.clone().add(new THREE.Vector3(0.2, 0, s * 0.5)), f));
      }
    }
    pts.push(tops[0].clone(), tops[1].clone(), tops[1].clone().add(new THREE.Vector3(0, 1.5, 0)), this.bowTip.clone());
    this.rigging = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x3b2c1e, transparent: true, opacity: 0.85 }));
    this.group.add(this.rigging);

    this.sync(true);
  }

  mastH(m) { return (m.n === 0 ? 13 : 12) * (this.ship.grid.nx > 40 ? 1 : 0.85); }

  mastModel(m) {
    const H = this.mastH(m), g = this.ship.grid;
    const pivot = new THREE.Group();
    pivot.position.set(m.pos.x, (DECK_J + 1) * CELL, 0);
    const wood = new THREE.MeshLambertMaterial({ color: 0x5c3b23, flatShading: true }), woodMid = new THREE.MeshLambertMaterial({ color: 0x9a6a3c, flatShading: true });
    // the pole goes right down into the hold
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, H + DECK_J * CELL, 8), wood);
    pole.position.y = (H - DECK_J * CELL) / 2; pole.castShadow = true;
    pivot.add(pole);
    if (m.nestY) {
      const ny = m.nestY - (DECK_J + 1) * CELL;
      const nest = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.7, 0.6, 8, 1, true), woodMid); nest.material.side = THREE.DoubleSide;
      nest.position.y = ny + 0.3;
      const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.08, 8), wood); floor.position.y = ny - 0.04;
      pivot.add(nest, floor);
    }
    const sailMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: sailTex, side: THREE.DoubleSide, flatShading: true });
    const stripeMat = new THREE.MeshLambertMaterial({ color: this.color, side: THREE.DoubleSide, flatShading: true });
    const scale = g.nx > 40 ? 1 : 0.8;
    for (const [y, w, h] of [[H * 0.36, 6.8 * scale, 3.8 * scale], [H * 0.66, 5.0 * scale, 2.8 * scale]]) {
      const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, w + 0.8, 6), wood); yard.rotation.x = Math.PI / 2; yard.position.y = y + h / 2; pivot.add(yard);
      const sg = new THREE.PlaneGeometry(w, h, 8, 5), p = sg.attributes.position;
      for (let q = 0; q < p.count; q++) { const sx = p.getX(q) / (w / 2), sy = p.getY(q) / (h / 2); p.setZ(q, (1 - sx * sx) * (1 - sy * sy * 0.45) * 0.85); }
      sg.computeVertexNormals();
      const sail = new THREE.Mesh(sg, sailMat); sail.rotation.y = Math.PI / 2; sail.position.set(0.18, y, 0); sail.castShadow = true; pivot.add(sail);
      const st = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.98, h * 0.2, 8, 1), stripeMat), sp = st.geometry.attributes.position;
      for (let q = 0; q < sp.count; q++) { const sx = sp.getX(q) / (w / 2); sp.setZ(q, (1 - sx * sx) * 0.85 * 0.98 + 0.03); }
      st.rotation.y = Math.PI / 2; st.position.set(0.18, y, 0); pivot.add(st);
    }
    if (m.n === 0) {
      const fg = new THREE.PlaneGeometry(2.0, 1.25, 8, 1); fg.translate(1.0, 0, 0);
      this.flag = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ map: flagTexture(this.color), side: THREE.DoubleSide }));
      this.flag.position.y = H + 0.1; pivot.add(this.flag);
      this.flagBase = fg.attributes.position.array.slice();
    }
    return pivot;
  }

  cannonModel(c) {
    const iron = new THREE.MeshLambertMaterial({ color: 0x2b2d31 }), carriageMat = new THREE.MeshLambertMaterial({ color: 0x4a2e1a, flatShading: true });
    const root = new THREE.Group(); root.position.copy(c.pivot);
    const yawG = new THREE.Group(); root.add(yawG);
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.32, 1.25), carriageMat); carriage.position.y = -0.36; carriage.castShadow = true; yawG.add(carriage);
    for (const s of [-0.32, 0.32]) { const ch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.35, 1.0), carriageMat); ch.position.set(s, -0.1, 0.05); yawG.add(ch); }
    for (const sx of [-0.42, 0.42]) for (const sz of [-0.42, 0.42]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.1, 10), carriageMat); w.rotation.z = Math.PI / 2; w.position.set(sx, -0.42, sz); yawG.add(w); }
    const pitchG = new THREE.Group(); yawG.add(pitchG);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.25, 1.75, 12), iron); barrel.rotation.x = Math.PI / 2; barrel.position.z = 0.35; barrel.castShadow = true; pitchG.add(barrel);
    for (const z of [-0.2, 0.55, 1.18]) { const r = new THREE.Mesh(new THREE.TorusGeometry(z > 1 ? 0.19 : 0.235, 0.045, 6, 12), iron); r.position.z = z; pitchG.add(r); }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), iron); knob.position.z = -0.58; pitchG.add(knob);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.85, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.76, 32), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = -0.53; root.add(ring);
    root.userData = { yawG, pitchG, ring, ringMat, lastFrac: -1 };
    return root;
  }

  rubble(size) {
    const g = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: 0x5a4a3a, flatShading: true });
    for (let r = 0; r < 6; r++) {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + Math.random() * 0.14 * size, 0), r % 2 ? m : new THREE.MeshLambertMaterial({ color: 0x3a3632, flatShading: true }));
      b.position.set((Math.random() - 0.5) * size, 0.08, (Math.random() - 0.5) * size);
      g.add(b);
    }
    return g;
  }

  sync(force) {
    const g = this.ship.grid;
    if (force || g.version !== this.version) {
      this.version = g.version;
      const v = new THREE.Vector3(), col = new THREE.Color(), mtx = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
      g.cells.forEach((n, slot) => {
        const hp = g.hp[n];
        if (!hp) { this.blocks.setMatrixAt(slot, zero); return; }
        const [i, j, k] = g.ijk(n);
        g.center(i, j, k, v);
        this.blocks.setMatrixAt(slot, mtx.makeTranslation(v.x, v.y, v.z));
        this.blocks.setColorAt(slot, col.copy(this.baseColors[slot]));
        this.damage[slot] = 1 - hp / g.maxHp(n);
      });
      this.blocks.instanceMatrix.needsUpdate = true;
      if (this.blocks.instanceColor) this.blocks.instanceColor.needsUpdate = true;
      this.blocks.geometry.attributes.aDamage.needsUpdate = true;
      for (const d of this.decor) d.obj.visible = g.hp[d.n] > 0;
    }
    if (force || this.ship.plankVersion !== this.plankVersion) {
      this.plankVersion = this.ship.plankVersion;
      const mtx = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
      this.ship.planks.forEach((pk, n) => this.planks.setMatrixAt(n, mtx.compose(pk.c, pk.q, one)));
      this.planks.count = this.ship.planks.length;
      this.planks.instanceMatrix.needsUpdate = true;
      // three.js works out where an instanced mesh is only once, from the planks that existed then
      // (usually none), and then hides the lot whenever that spot is off screen. Recompute it every
      // time the planks change, or planks flicker and vanish depending on where you look.
      this.planks.computeBoundingSphere();
    }
  }

  update(t) {
    const s = this.ship;
    this.group.position.copy(s.pos);
    this.group.quaternion.copy(s.quat);
    this.group.visible = s.sink < 14;
    this.sync(false);
    let mastDown = false;
    for (const v of this.gearViews) {
      const gr = v.gear;
      if (gr.kind === 'mast') {
        if (gr.broken) { mastDown = true; v.obj.rotation.x = -Math.min(1, gr.fallT * gr.fallT * 0.9) * 1.45; v.obj.visible = gr.fallT < 5; }
        else { v.obj.rotation.x = 0; v.obj.visible = true; }   // put back up after the warm-up
        continue;
      }
      v.obj.visible = !gr.broken;
      if (v.rubble) v.rubble.visible = gr.broken;
      if (gr.kind === 'cannon' && !gr.broken) {
        const u = v.obj.userData;
        u.yawG.rotation.y = gr.yaw; u.pitchG.rotation.x = -gr.pitch;
        u.yawG.position.set(-Math.sin(gr.yaw) * gr.recoil * 0.35, 0, -Math.cos(gr.yaw) * gr.recoil * 0.35);
        const frac = 1 - gr.reload / this.ship.match.layout.reload;
        if (Math.abs(frac - u.lastFrac) > 0.01) {
          u.lastFrac = frac; u.ring.geometry.dispose();
          u.ring.geometry = new THREE.RingGeometry(0.66, 0.76, 32, 1, 0, Math.max(0.001, Math.PI * 2 * frac));
          u.ringMat.color.set(frac >= 1 ? 0x7dff8a : 0xffd34d);
        }
      }
      if (gr.kind === 'pcannon' && !gr.broken) {
        v.obj.rotation.y = gr.yaw;
        if (this.pcBarrel) this.pcBarrel.rotation.x = Math.PI / 2 - gr.pitch;
      }
    }
    this.rigging.visible = !mastDown;
    if (this.flag) {
      const p = this.flag.geometry.attributes.position;
      for (let q = 0; q < p.count; q++) { const x = this.flagBase[q * 3]; p.setZ(q, Math.sin(x * 3 - t * 7) * 0.16 * x); }
      p.needsUpdate = true;
    }
  }
}
