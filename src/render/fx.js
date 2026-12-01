// Smoke, splashes, flashes, flying planks, cannonballs and glitter.
import * as THREE from 'three';
import { HULL, DECK, RAIL, TRIM, STAIR, FLOOR } from '../shipgrid.js';
import { CANNON_SPEED, GRAVITY_BALL } from '../config.js';
import { waveHeight } from '../waves.js';

const DEBRIS_COL = { [HULL]: '#6a4127', [DECK]: '#c0905a', [RAIL]: '#7c4a28', [STAIR]: '#a87a48', [FLOOR]: '#8a6040' };

export class Fx {
  constructor(scene, colors) {
    this.scene = scene;
    this.colors = colors.map(c => new THREE.Color(c));
    // pooled puffs: each has its own material so it can fade
    this.puffs = [];
    const geo = new THREE.IcosahedronGeometry(1, 0);
    for (let n = 0; n < 260; n++) {
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, flatShading: true }));
      m.visible = false;
      scene.add(m);
      this.puffs.push({ m, life: 0, max: 1, vel: new THREE.Vector3(), grow: 1, base: 0.3, fade: 1, grav: 0 });
    }
    this.puffN = 0;
    // glitter for knocked-out pirates
    const gg = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.glitter = new THREE.InstancedMesh(gg, new THREE.MeshBasicMaterial({ color: 0xffffff }), 600);
    this.glitter.count = 0;
    this.glitter.frustumCulled = false;
    scene.add(this.glitter);
    this.gl = [];
    // cannonballs
    this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }), 80);
    this.balls.frustumCulled = false;
    this.chainScale = new THREE.Vector3(2.2, 0.75, 0.75);
    // thrown bombs: a black ball with a fizzing fuse
    this.bombs = [];
    const bombGeo = new THREE.SphereGeometry(0.17, 12, 10), bombMat = new THREE.MeshLambertMaterial({ color: 0x18181c });
    const capGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.08, 8), capMat = new THREE.MeshLambertMaterial({ color: 0x6b5a3a });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc24a });
    for (let i = 0; i < 24; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(bombGeo, bombMat));
      const cap = new THREE.Mesh(capGeo, capMat); cap.position.y = 0.18; g.add(cap);
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), sparkMat); spark.position.y = 0.25; g.add(spark);
      g.userData.spark = spark; g.visible = false; scene.add(g); this.bombs.push(g);
    }
    scene.add(this.balls);
    // flying planks
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), new THREE.MeshLambertMaterial({ color: 0xffffff }), 400);
    this.debris.frustumCulled = false; this.debris.castShadow = true;
    scene.add(this.debris);
    // flash light
    this.flash = new THREE.PointLight(0xffb057, 0, 18, 2);
    scene.add(this.flash);
    this.flashT = 0;
    // aim guide: dots along the arc and a ring where it lands
    this.guideDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 0.85, depthWrite: false }), 60);
    this.guideDots.frustumCulled = false; this.guideDots.count = 0;
    scene.add(this.guideDots);
    this.guideRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 28), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    this.guideRing.visible = false;
    scene.add(this.guideRing);
    // repair highlight box
    this.repairBox = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.52), new THREE.MeshBasicMaterial({ color: 0x7dff8a, wireframe: true, transparent: true, opacity: 0.9 }));
    this.repairBox.visible = false;
    scene.add(this.repairBox);
    // soft round smoke for guns (sprites always face the camera, so no hard edges)
    const sc = document.createElement('canvas'); sc.width = sc.height = 64;
    const sx = sc.getContext('2d'), gr = sx.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    sx.fillStyle = gr; sx.fillRect(0, 0, 64, 64);
    const softTex = new THREE.CanvasTexture(sc);
    this.wisps = [];
    for (let n = 0; n < 80; n++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xf0ece4, transparent: true, depthWrite: false, opacity: 0 }));
      sp.visible = false; scene.add(sp);
      this.wisps.push({ sp, life: 0, max: 1, vel: new THREE.Vector3(), size: 0.1, grow: 1, fade: 0.6 });
    }
    this.wispN = 0;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.col = new THREE.Color();
  }

  puff(pos, { color = 0xffffff, size = 0.4, grow = 2.5, life = 1.6, vel = null, opacity = 0.85, grav = -0.6 } = {}) {
    const p = this.puffs[this.puffN = (this.puffN + 1) % this.puffs.length];
    p.m.position.copy(pos);
    p.m.material.color.set(color);
    p.m.material.opacity = opacity;
    p.m.visible = true;
    p.m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    p.life = 0; p.max = life * (0.8 + Math.random() * 0.4); p.base = size; p.grow = grow; p.fade = opacity; p.grav = grav;
    if (vel) p.vel.copy(vel); else p.vel.set((Math.random() - 0.5) * 0.6, 0.4 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6);
    p.m.scale.setScalar(size);
  }

  muzzle(pos, dir) {
    for (let n = 0; n < 4; n++) {
      const v = dir.clone().multiplyScalar(2 + Math.random() * 5).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random(), (Math.random() - 0.5) * 1.5));
      this.puff(pos.clone().addScaledVector(dir, n * 0.2), { size: 0.25 + Math.random() * 0.2, grow: 2.2, life: 1.1, vel: v, color: n < 1 ? 0xfff0c0 : 0xf2f2f2, opacity: 0.55, grav: -0.3 });
    }
    this.puff(pos, { size: 0.5, grow: 1.5, life: 0.15, color: 0xffc04a, opacity: 1, vel: new THREE.Vector3() });
    this.flash.position.copy(pos); this.flash.distance = 18;
    this.flash.intensity = 60; this.flashT = 0.12;
  }

  splash(pos, big) {
    const n = big ? 14 : 4;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random();
      const v = new THREE.Vector3(Math.cos(a) * r * 2, (big ? 5 : 2.5) + Math.random() * 4, Math.sin(a) * r * 2);
      this.puff(pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3)), { size: big ? 0.28 : 0.16, grow: 0.8, life: 1.1, vel: v, color: i % 3 ? 0xffffff : 0xbfe8f5, grav: 11, opacity: 0.95 });
    }
    if (big) for (let i = 0; i < 6; i++) this.puff(pos, { size: 0.5, grow: 2.2, life: 1.4, color: 0xf4fbff, opacity: 0.6, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 0.3, (Math.random() - 0.5) * 3), grav: 0 });
  }

  impact(pos, kind = 'round') {
    if (kind === 'shock') {
      // a blue shockwave and no splinters: it doesn't break anything
      for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; this.puff(pos, { size: 0.3, grow: 2, life: 0.7, color: 0x6fc4ff, opacity: 0.8, vel: new THREE.Vector3(Math.cos(a) * 7, 0.6, Math.sin(a) * 7), grav: 0 }); }
      this.puff(pos, { size: 1.2, grow: 3, life: 0.25, color: 0xbfe6ff, opacity: 1, vel: new THREE.Vector3() });
      this.flash.position.copy(pos); this.flash.distance = 18; this.flash.intensity = 30; this.flashT = 0.1;
      return;
    }
    for (let i = 0; i < 4; i++) this.puff(pos, { size: 0.3, grow: 2, life: 0.9, opacity: 0.6, color: i < 2 ? 0x9a8a78 : 0xd8d2c8, vel: new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4) });
    this.puff(pos, { size: 0.6, grow: 1.8, life: 0.18, color: 0xffb14a, opacity: 1, vel: new THREE.Vector3() });
    this.flash.position.copy(pos); this.flash.distance = 18; this.flash.intensity = 40; this.flashT = 0.1;
  }

  wisp(pos, vel, size, life, grow, fade = 0.55, color = 0xf0ece4) {
    const w = this.wisps[this.wispN = (this.wispN + 1) % this.wisps.length];
    w.sp.position.copy(pos); w.sp.visible = true; w.sp.material.color.set(color);
    w.vel.copy(vel); w.size = size; w.grow = grow; w.life = 0; w.max = life; w.fade = fade;
    w.sp.scale.setScalar(size); w.sp.material.opacity = fade;
  }
  // a small puff at the muzzle that drifts forward and up, plus a quick flash
  gunSmoke(pos, dir) {
    for (let i = 0; i < 2; i++) {
      const v = dir.clone().multiplyScalar(0.8 + i * 0.5).add(new THREE.Vector3((Math.random() - 0.5) * 0.15, 0.25 + Math.random() * 0.15, (Math.random() - 0.5) * 0.15));
      this.wisp(pos.clone().addScaledVector(dir, i * 0.06), v, 0.1 + i * 0.03, 0.6 + Math.random() * 0.3, 2.5, 0.35);
    }
    this.wisp(pos, new THREE.Vector3(), 0.18, 0.06, 1, 1, 0xffd27a);
  }
  chip(pos) {
    for (let i = 0; i < 3; i++) this.wisp(pos, new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.4, (Math.random() - 0.5) * 0.6), 0.08, 0.5, 2.5, 0.6, 0xd8c0a0);
  }
  bulletHit(pos) { this.puff(pos, { size: 0.06, grow: 1.5, life: 0.4, color: 0xd8c8a8, opacity: 0.8, vel: new THREE.Vector3(0, 0.5, 0), grav: 0 }); }

  dust(pos) {
    this.puff(pos, { size: 0.12, grow: 1.4, life: 0.6, color: 0xe9d8b8, opacity: 0.8, vel: new THREE.Vector3((Math.random() - 0.5), 0.8, (Math.random() - 0.5)) });
  }

  // chunky red pixels when someone is hit (no gore, just blocky bits)
  redPixels(pos, n = 10, big = false) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = (big ? 3 : 1.6) + Math.random() * (big ? 4 : 2.5);
      const r = Math.sqrt(1 - u * u);
      this.gl.push({ p: pos.clone(), v: new THREE.Vector3(Math.cos(a) * r * s, Math.abs(u) * s + (big ? 2 : 1), Math.sin(a) * r * s), life: 0.6 + Math.random() * (big ? 1 : 0.5), c: i % 4 === 0 ? 0x8a1010 : 0xd42020, rot: 0, size: big ? 1.6 : 1 });
    }
    if (this.gl.length > 600) this.gl.splice(0, this.gl.length - 600);
  }

  kegBoom(pos) {
    for (let i = 0; i < 14; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 10, Math.random() * 9, (Math.random() - 0.5) * 10);
      this.puff(pos, { size: 0.5 + Math.random() * 0.5, grow: 2.8, life: 1.5, color: i < 6 ? 0xffb03a : i < 10 ? 0x6a5a4a : 0xc8c0b4, vel: v, opacity: 0.95, grav: 0.5 });
    }
    this.puff(pos, { size: 2.2, grow: 2.5, life: 0.3, color: 0xfff0a0, opacity: 1, vel: new THREE.Vector3() });
    this.flash.position.copy(pos); this.flash.intensity = 220; this.flash.distance = 40; this.flashT = 0.25;
  }

  sparks(pos) {
    if (Math.random() < 0.5) this.puff(pos, { size: 0.04, grow: 0.5, life: 0.35, color: Math.random() < 0.5 ? 0xffd060 : 0xfff4c0, opacity: 1, vel: new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2), grav: 6 });
  }

  // draw where the cannonball would go
  showGuide(muzzle, dir, t, speed = CANNON_SPEED) {
    const p = muzzle.clone(), v = dir.clone().multiplyScalar(speed);
    let n = 0;
    const dt = 0.035;
    for (let s = 0; s < 200 && n < 60; s++) {
      v.y -= GRAVITY_BALL * dt;
      p.addScaledVector(v, dt);
      if (s % 2 === 0) { this.m.makeTranslation(p.x, p.y, p.z); this.guideDots.setMatrixAt(n++, this.m); }
      if (p.y < waveHeight(p.x, p.z, t)) break;
    }
    this.guideDots.count = n;
    this.guideDots.instanceMatrix.needsUpdate = true;
    this.guideRing.visible = true;
    this.guideRing.position.set(p.x, Math.max(p.y, waveHeight(p.x, p.z, t)) + 0.05, p.z);
    this.guideRing.rotation.x = -Math.PI / 2;
  }
  hideGuide() { this.guideDots.count = 0; this.guideRing.visible = false; }

  update(dt, match) {
    for (const w of this.wisps) {
      if (!w.sp.visible) continue;
      w.life += dt;
      if (w.life >= w.max) { w.sp.visible = false; continue; }
      const k = w.life / w.max;
      w.vel.multiplyScalar(Math.pow(0.35, dt)); w.vel.y += 0.15 * dt;
      w.sp.position.addScaledVector(w.vel, dt);
      w.sp.scale.setScalar(w.size * (1 + w.grow * Math.sqrt(k)));
      w.sp.material.opacity = w.fade * (1 - k) * (1 - k);
    }
    for (const p of this.puffs) {
      if (!p.m.visible) continue;
      p.life += dt;
      if (p.life >= p.max) { p.m.visible = false; continue; }
      const k = p.life / p.max;
      p.vel.y -= p.grav * dt;
      p.vel.multiplyScalar(Math.pow(0.5, dt));
      p.m.position.addScaledVector(p.vel, dt);
      p.m.scale.setScalar(p.base * (1 + p.grow * Math.sqrt(k)));
      p.m.material.opacity = p.fade * (1 - k * k);
    }
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.intensity = 0; }

    // glitter
    let g = 0;
    for (let i = this.gl.length - 1; i >= 0; i--) {
      const q = this.gl[i];
      q.life -= dt;
      if (q.life <= 0) { this.gl.splice(i, 1); continue; }
      q.v.y -= 12 * dt; q.v.multiplyScalar(Math.pow(0.5, dt));
      q.p.addScaledVector(q.v, dt);
      this.m.makeScale(q.size || 1, q.size || 1, q.size || 1).setPosition(q.p);
      this.glitter.setMatrixAt(g, this.m);
      this.glitter.setColorAt(g, this.col.set(q.c));
      g++;
    }
    this.glitter.count = g;
    this.glitter.instanceMatrix.needsUpdate = true;
    if (this.glitter.instanceColor) this.glitter.instanceColor.needsUpdate = true;

    // cannonballs with a little smoke trail
    this.bombs.forEach((g, i) => {
      const b = match.bombs[i];
      g.visible = !!b;
      if (!b) return;
      g.position.copy(b.pos);
      const flick = 0.7 + Math.random() * 0.6 + (b.fuse < 0.8 ? 0.6 : 0);
      g.userData.spark.scale.setScalar(flick);
      if (Math.random() < dt * 8) this.puff(g.userData.spark.getWorldPosition(new THREE.Vector3()), { size: 0.03, grow: 1.5, life: 0.3, color: 0xcfcfcf, opacity: 0.6, vel: new THREE.Vector3(0, 0.6, 0), grav: 0 });
    });
    // chain shot is two balls on a chain, drawn as a spinning stretched ball; shock shot glows blue
    const now = performance.now() / 1000;
    match.balls.forEach((b, i) => {
      if (b.kind === 'chain') {
        this.e.set(0, now * 14 + i, 0);
        this.m.makeRotationFromEuler(this.e).scale(this.chainScale).setPosition(b.pos);
      } else this.m.makeTranslation(b.pos.x, b.pos.y, b.pos.z);
      this.balls.setMatrixAt(i, this.m);
      this.balls.setColorAt(i, this.col.set(b.kind === 'chain' ? 0x8a8a92 : b.kind === 'shock' ? 0x4fb6ff : 0x1d1d22));
      if (b.under < 0 && Math.random() < dt * 10) this.puff(b.pos, { size: 0.1, grow: 1.3, life: 0.4, color: b.kind === 'shock' ? 0x8fd2ff : 0xdedede, opacity: 0.35, vel: new THREE.Vector3(0, 0.2, 0), grav: 0 });
    });
    this.balls.count = match.balls.length;
    this.balls.instanceMatrix.needsUpdate = true;
    if (this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;

    // planks
    match.debris.forEach((d, i) => {
      this.e.set(d.rot.x, d.rot.y, d.rot.z);
      this.m.makeRotationFromEuler(this.e).setPosition(d.pos);
      if (d.life < 1) this.m.scale(new THREE.Vector3(d.life, d.life, d.life));
      this.debris.setMatrixAt(i, this.m);
      this.debris.setColorAt(i, d.type === TRIM ? this.colors[d.ship] : this.col.set(DEBRIS_COL[d.type] || '#6a4127'));
    });
    this.debris.count = match.debris.length;
    this.debris.instanceMatrix.needsUpdate = true;
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
  }
}
