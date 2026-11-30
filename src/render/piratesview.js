// Low-poly pirates: walk cycle, hats, the gun in their hands, kegs and planks they carry, name tags.
import * as THREE from 'three';
import * as C from '../config.js';
import { makeHat } from './hats.js';
import * as I from './items.js';

const SKIN = ['#f1c7a0', '#d9a074', '#a86f47', '#7a4a2c', '#f5d4b8'];

function nameTag(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = '600 30px "Barlow Condensed", sans-serif';
  const w = Math.min(250, x.measureText(text).width + 24);
  x.fillStyle = 'rgba(10,20,30,0.55)'; x.beginPath(); x.roundRect((256 - w) / 2, 10, w, 44, 12); x.fill();
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1); s.renderOrder = 10;
  return s;
}

export class PiratesView {
  constructor(scene, match, colors) {
    this.match = match;
    this.scene = scene;
    this.views = match.pirates.map(p => this.build(p, colors[p.home.id]));
  }

  build(p, colorHex) {
    const team = new THREE.Color(colorHex);
    const L = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    const shirt = L(team), white = L(0xf3efe6), trousers = L(0x2f2a3a), skin = L(SKIN[p.id % SKIN.length]), dark = L(0x1c1a1f);
    const g = new THREE.Group(), body = new THREE.Group();
    g.add(body);
    const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; body.add(b); return b; };
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.75, 0.22), trousers); legL.geometry.translate(0, -0.375, 0);
    const legR = legL.clone(); legL.position.set(-0.13, 0.8, 0); legR.position.set(0.13, 0.8, 0);
    body.add(legL, legR);
    box(0.52, 0.6, 0.3, (p.id % 2) ? shirt : white, 0, 1.1, 0);
    for (let s = 0; s < 3; s++) box(0.535, 0.07, 0.315, (p.id % 2) ? white : shirt, 0, 0.92 + s * 0.17, 0);
    box(0.54, 0.08, 0.32, dark, 0, 0.83, 0);
    box(0.34, 0.34, 0.32, skin, 0, 1.6, 0);
    box(0.05, 0.06, 0.02, dark, -0.08, 1.63, 0.165); box(0.05, 0.06, 0.02, dark, 0.08, 1.63, 0.165);
    if (p.id % 3 === 0) box(0.1, 0.09, 0.02, dark, 0.08, 1.63, 0.17);
    const hat = makeHat(p.cosmetics.hat || 'bandana');
    if (p.cosmetics.hat === 'bandana' || !p.cosmetics.hat) hat.traverse(o => { if (o.isMesh && o.material.color.getHex() === 0x2f6fe0) o.material = shirt; });
    hat.position.y = 1.77; body.add(hat);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.58, 0.16), skin); armL.geometry.translate(0, -0.27, 0);
    const armR = armL.clone(); armL.position.set(-0.34, 1.36, 0); armR.position.set(0.34, 1.36, 0);
    body.add(armL, armR);
    // guns held in the right hand
    const guns = { musket: I.musket(), blunderbuss: I.blunderbuss(), flintlock: I.flintlock() };
    for (const k in guns) { const gm = guns[k]; gm.rotation.x = Math.PI / 2; gm.position.set(0.02, -0.52, 0.05); gm.visible = false; armR.add(gm); }
    // a keg in both arms, planks under one arm
    const keg = I.powderKeg(); keg.scale.setScalar(0.8); keg.position.set(0, 0.8, 0.32); keg.visible = false; body.add(keg);
    const planks = new THREE.Group();
    for (let n = 0; n < 2; n++) { const pk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 1.1), L(0xc79a63)); pk.position.set(-0.36, 1.0 + n * 0.06, 0.1); planks.add(pk); }
    planks.visible = false; body.add(planks);
    const tag = nameTag(p.name, '#' + team.clone().lerp(new THREE.Color(0xffffff), 0.45).getHexString());
    tag.position.y = 2.3; g.add(tag);
    this.scene.add(g);
    return { g, body, legL, legR, armL, armR, guns, keg, planks, tag };
  }

  update(t, localId, camPos) {
    const m = this.match, q = new THREE.Quaternion();
    for (const p of m.pirates) {
      const v = this.views[p.id];
      const show = p.alive && p.id !== localId;
      v.g.visible = show;
      if (!show) continue;
      let wp;
      if (p.flying) {
        wp = p.flyPos.clone();
        v.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.flyVel.clone().normalize());
        v.body.rotation.y = 0;
      } else {
        wp = p.ship.toWorld(p.pos);
        v.g.quaternion.copy(p.ship.quat);
        v.body.rotation.y = p.yaw;
      }
      v.g.position.copy(wp);
      const sw = Math.sin(p.walkPhase) * 0.6 * Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 3);
      v.legL.rotation.x = sw; v.legR.rotation.x = -sw;
      const gunId = p.gun();
      for (const k in v.guns) v.guns[k].visible = !p.keg && !p.manning && !p.inPC && k === gunId;
      v.keg.visible = !!p.keg;
      v.planks.visible = p.planks > 0 && !p.keg;
      if (p.keg) { v.armL.rotation.x = v.armR.rotation.x = -1.2; }
      else if (p.manning || p.inPC) { v.armR.rotation.x = -0.9; v.armL.rotation.x = -0.9; }
      else if (p.defuseT > 0) { v.armR.rotation.x = -1.4 + Math.sin(t * 20) * 0.2; v.armL.rotation.x = -1.2; }
      else { v.armR.rotation.x = -1.3 - p.pitch * 0.8; v.armL.rotation.x = -sw * 0.8; }
      const d = camPos.distanceTo(wp);
      if (d < 1.0) { v.g.visible = false; continue; }   // don't fill the screen with someone standing in your face
      v.tag.visible = d < 50;
      const sc = THREE.MathUtils.clamp(d / 14, 0.7, 2.4);
      v.tag.scale.set(1.6 * sc, 0.4 * sc, 1);
    }
  }
}

// kegs live in the world, not on one ship, because they get carried and fired across
export class KegsView {
  constructor(scene, match) {
    this.match = match;
    this.views = match.ships.map(() => {
      const plain = I.powderKeg(), lit = I.powderKeg({ lit: true });
      lit.visible = false; scene.add(plain, lit);
      return { plain, lit };
    });
  }
  update(t) {
    this.match.ships.forEach((s, n) => {
      const k = s.keg, v = this.views[n];
      const show = k.state !== 'gone' && k.state !== 'carried';
      v.plain.visible = show && k.state !== 'lit';
      v.lit.visible = show && k.state === 'lit';
      if (!show) return;
      const o = k.state === 'lit' ? v.lit : v.plain;
      o.position.copy(k.ship.toWorld(k.pos));
      o.quaternion.copy(k.ship.quat);
      if (k.state === 'lit') { const sc = 1 + Math.max(0, Math.sin(t * (14 - k.fuse * 2))) * 0.05; o.scale.setScalar(sc); }
    });
  }
}
