// Low-poly pirates: walk cycle, hats, the gun in their hands, kegs and planks they carry, name tags.
import * as THREE from 'three';
import * as C from '../config.js';
import { makeHat } from './hats.js';
import * as I from './items.js';
import { OUTFITS, BEARDS, PATCHES, makePet, applyGunSkin } from './cosmetics.js';
import { poseEmote, EMOTE_TIME } from './flair.js';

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

// one pirate model, with whatever they're wearing. Used in games, the menu and the shop.
export function buildPirate(p, colorHex, withTag = false) {
  const team = new THREE.Color(colorHex);
  const L = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const shirt = L(team), trousers = L(0x2f2a3a), skinCol = SKIN[p.id % SKIN.length], skin = L(skinCol), dark = L(0x1c1a1f);
  const cos = p.cosmetics || {};
  const g = new THREE.Group(), body = new THREE.Group();
  g.add(body);
  const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; body.add(b); return b; };
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.75, 0.22), trousers); legL.geometry.translate(0, -0.375, 0);
  const legR = legL.clone(); legL.position.set(-0.13, 0.8, 0); legR.position.set(0.13, 0.8, 0);
  body.add(legL, legR);
  // outfit (always shows the ship colour somewhere)
  const sleeve = (OUTFITS[cos.outfit] || OUTFITS.stripes)(body, shirt, !!(p.id % 2));
  box(0.34, 0.34, 0.32, skin, 0, 1.6, 0);
  box(0.05, 0.06, 0.02, dark, -0.08, 1.63, 0.165); box(0.05, 0.06, 0.02, dark, 0.08, 1.63, 0.165);
  (BEARDS[cos.beard] || BEARDS.none)(body, new THREE.Color(skinCol).getHex());
  if (cos.patch) (PATCHES[cos.patch] || PATCHES.none)(body);
  else if (p.id % 3 === 0) box(0.1, 0.09, 0.02, dark, 0.08, 1.63, 0.17);   // some bots have a patch
  const hat = makeHat(cos.hat || 'bandana');
  if (cos.hat === 'bandana' || !cos.hat) hat.traverse(o => { if (o.isMesh && o.material.color.getHex() === 0x2f6fe0) o.material = shirt; });
  hat.position.y = 1.77; body.add(hat);
  const armMat = sleeve === 'team' ? shirt : sleeve != null ? L(sleeve) : skin;
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.58, 0.16), armMat); armL.geometry.translate(0, -0.27, 0);
  if (sleeve != null) { const hand = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.14), skin); hand.position.y = -0.53; armL.add(hand); }
  const armR = armL.clone(); armL.position.set(-0.34, 1.36, 0); armR.position.set(0.34, 1.36, 0);
  body.add(armL, armR);
  // shoulder pet
  const pet = makePet(cos.pet);
  if (pet) { pet.position.set(-0.3, 1.42, -0.03); pet.userData.y0 = 1.42; body.add(pet); }
  // guns held in the right hand
  const guns = { musket: I.musket(), blunderbuss: I.blunderbuss(), flintlock: I.flintlock(), cutlass: I.cutlass(), hook: I.hookGun() };
  for (const k in guns) { const gm = guns[k]; applyGunSkin(gm, cos.skin); gm.rotation.set(Math.PI / 2, Math.PI, 0); gm.position.set(-0.02, -0.52, 0.05); gm.visible = false; armR.add(gm); }
  // a keg in both arms, planks under one arm
  const keg = I.powderKeg(); keg.scale.setScalar(0.8); keg.position.set(0, 0.8, 0.32); keg.visible = false; body.add(keg);
  const planks = new THREE.Group();
  for (let n = 0; n < 2; n++) { const pk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 1.1), L(0xc79a63)); pk.position.set(-0.36, 1.0 + n * 0.06, 0.1); planks.add(pk); }
  planks.visible = false; body.add(planks);
  let tag = null;
  if (withTag) { tag = nameTag(p.name, '#' + team.clone().lerp(new THREE.Color(0xffffff), 0.45).getHexString()); tag.position.y = 2.3; g.add(tag); }
  return { g, body, legL, legR, armL, armR, guns, keg, planks, tag, pet };
}

export class PiratesView {
  constructor(scene, match, colors) {
    this.match = match;
    this.scene = scene;
    this.colors = colors;
    this.views = match.pirates.map(p => this.build(p, colors[p.home.id]));
  }

  // someone took over this pirate (or left it to a bot): new name tag and cosmetics
  rebuild(p) {
    const old = this.views[p.id];
    if (old) this.scene.remove(old.g);
    this.views[p.id] = this.build(p, this.colors[p.home.id]);
  }

  build(p, colorHex) {
    const v = buildPirate(p, colorHex, true);
    this.scene.add(v.g);
    return v;
  }

  // myHome: the local player's ship. Only your own crew get name tags, so tags never give away where enemies hide.
  update(t, localId, camPos, myHome = null) {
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
      // crouching: drop the body and bend the legs forward so the feet stay on the deck
      v.body.position.y = p.crouch ? -0.4 : 0;
      if (p.crouch) { v.legL.rotation.x = -1.0 + sw * 0.3; v.legR.rotation.x = -1.0 - sw * 0.3; }
      else if (p.zip || p.zipping) { v.legL.rotation.x = 0.3; v.legR.rotation.x = 0.1; }
      else { v.legL.rotation.x = sw; v.legR.rotation.x = -sw; }
      const gunId = p.gun();
      for (const k in v.guns) v.guns[k].visible = !p.keg && !p.manning && !p.inPC && k === gunId;
      v.keg.visible = !!p.keg;
      v.planks.visible = p.planks > 0 && !p.keg;
      if (v.pet) v.pet.userData.anim(t + p.id * 1.7);
      if (p.keg) { v.armL.rotation.x = v.armR.rotation.x = -1.2; }
      else if (p.manning || p.inPC) { v.armR.rotation.x = -0.9; v.armL.rotation.x = -0.9; }
      else if (p.zip || p.zipping) { v.armR.rotation.x = v.armL.rotation.x = -3.0; }   // hanging off the rope
      else if (p.swingT > 0) { v.armR.rotation.x = -2.4 + (1 - p.swingT / 0.3) * 2.2; v.armL.rotation.x = -sw * 0.8; }
      else if (p.defuseT > 0) { v.armR.rotation.x = -1.4 + Math.sin(t * 20) * 0.2; v.armL.rotation.x = -1.2; }
      else { v.armR.rotation.x = -1.3 - p.pitch * 0.8; v.armL.rotation.x = -sw * 0.8; }
      // an emote plays over the normal pose (not while busy on a gun, flying or carrying something)
      const et = performance.now() / 1000 - (p.emoteAt ?? -99), busy = p.keg || p.manning || p.inPC || p.flying || p.zip || p.zipping;
      if (et < EMOTE_TIME && !busy) { poseEmote(v, p.emoteKind, et); for (const k in v.guns) v.guns[k].visible = false; }
      else if (v.emoting) { v.body.rotation.x = 0; v.body.rotation.z = 0; v.armL.rotation.z = 0; v.armR.rotation.z = 0; }
      v.emoting = et < EMOTE_TIME && !busy;
      const d = camPos.distanceTo(wp);
      if (d < 1.0) { v.g.visible = false; continue; }   // don't fill the screen with someone standing in your face
      // tags only over your own side: your crew, and your fleet in team games
      v.tag.visible = d < 50 && !!myHome && (p.home === myHome || (myHome.team != null && p.home.team === myHome.team));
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
