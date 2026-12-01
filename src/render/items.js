// Low-poly models for the gear on board: powder keg, player cannon, weapon rack,
// respawn platform, plank barrel and the three guns. Same chunky style as the ships.
import * as THREE from 'three';
import { plankTexture } from './textures.js';

const mats = {};
const M = (c, extra = {}) => {
  const key = c + JSON.stringify(extra);
  return mats[key] || (mats[key] = new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...extra }));
};
function part(g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, typeof mat === 'number' ? M(mat) : mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m); return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 10, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

const WOOD = 0x9a6a3c, WOOD_DARK = 0x5a3a22, WOOD_DEEP = 0x3e2614, IRON = 0x2b2d31, BRASS = 0xa8823a, BRONZE = 0x9a6a2a;

function stencil(draw, w = 64, h = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function barrelBody(g, color, r = 0.32, h = 0.8) {
  part(g, cyl(r, r, h, 12), color, 0, h / 2, 0);
  part(g, cyl(r * 1.08, r * 1.08, h * 0.45, 12), color, 0, h / 2, 0);
  for (const y of [0.1, 0.9]) part(g, cyl(r * 1.02, r * 1.02, 0.045, 12), IRON, 0, h * y, 0);
  for (const y of [0.33, 0.67]) part(g, cyl(r * 1.1, r * 1.1, 0.045, 12), IRON, 0, h * y, 0);
}

// ---------- powder keg ----------
export function powderKeg({ lit = false } = {}) {
  const g = new THREE.Group();
  barrelBody(g, WOOD_DEEP, 0.3, 0.72);
  // painted red band and a flame mark on the side
  part(g, cyl(0.327, 0.327, 0.14, 12), 0x9e231b, 0, 0.36, 0);
  const mark = stencil((x, w, h) => {
    x.fillStyle = '#f3e3c3'; x.beginPath();
    x.moveTo(32, 6); x.bezierCurveTo(46, 22, 52, 34, 46, 46); x.bezierCurveTo(42, 56, 22, 56, 18, 46);
    x.bezierCurveTo(14, 36, 22, 28, 26, 22); x.bezierCurveTo(28, 30, 32, 32, 34, 28); x.bezierCurveTo(36, 22, 34, 14, 32, 6); x.fill();
  });
  const decal = part(g, new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshLambertMaterial({ map: mark, transparent: true }), 0, 0.36, 0.33);
  decal.castShadow = false;
  // lid and fuse
  part(g, cyl(0.29, 0.29, 0.03, 12), WOOD_DARK, 0, 0.735, 0);
  const pts = [new THREE.Vector3(0.05, 0.74, 0), new THREE.Vector3(0.08, 0.86, 0.02), new THREE.Vector3(0.16, 0.92, 0.05), new THREE.Vector3(0.24, 0.88, 0.06)];
  part(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.014, 5), 0x1c1a17);
  if (lit) {
    part(g, new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe38a }), 0.24, 0.88, 0.06);
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7, r = 0.05 + (i % 3) * 0.025;
      part(g, box(0.018, 0.018, 0.018), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffb03a : 0xfff2b0 }), 0.24 + Math.cos(a) * r, 0.9 + (i % 4) * 0.02, 0.06 + Math.sin(a) * r, a, a);
    }
  }
  return g;
}

// ---------- player cannon: a big bronze mortar you climb into ----------
export function playerCannon(team = 0x2f6fe0) {
  const g = new THREE.Group();
  // turntable base
  part(g, cyl(0.85, 0.9, 0.16, 12), WOOD_DARK, 0, 0.08, 0);
  part(g, cyl(0.88, 0.88, 0.04, 12), BRASS, 0, 0.16, 0);
  // cradle cheeks
  for (const s of [-1, 1]) {
    part(g, box(0.14, 0.6, 0.9), WOOD, s * 0.48, 0.48, 0);
    part(g, cyl(0.09, 0.09, 0.16, 8), IRON, s * 0.48, 0.62, 0, 0, 0, Math.PI / 2);
  }
  // wide bronze barrel tilted up
  const barrel = new THREE.Group();
  barrel.position.set(0, 0.62, 0); barrel.rotation.x = 0.75;
  part(barrel, cyl(0.36, 0.42, 1.4, 14), BRONZE, 0, 0.35, 0);
  part(barrel, cyl(0.44, 0.44, 0.12, 14), BRONZE, 0, 1.02, 0);
  part(barrel, cyl(0.31, 0.31, 0.02, 14), 0x140d08, 0, 1.085, 0);   // the dark mouth
  part(barrel, cyl(0.43, 0.43, 0.1, 14), team, 0, 0.1, 0);         // team colour band
  part(barrel, cyl(0.39, 0.39, 0.06, 14), BRASS, 0, 0.55, 0);
  part(barrel, new THREE.SphereGeometry(0.4, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), BRONZE, 0, -0.35, 0);
  g.add(barrel);
  // a little ladder at the back to climb in
  const lad = new THREE.Group();
  for (const s of [-1, 1]) part(lad, box(0.05, 0.9, 0.05), WOOD, s * 0.2, 0.45, 0);
  for (let i = 0; i < 4; i++) part(lad, box(0.44, 0.04, 0.05), WOOD, 0, 0.15 + i * 0.22, 0);
  lad.position.set(0, 0.16, -0.78); lad.rotation.x = -0.35;
  g.add(lad);
  // brass cooldown dial on the side
  const dial = stencil((x, w, h) => {
    x.fillStyle = '#f3e3c3'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
    x.fillStyle = '#4f9a3a'; x.beginPath(); x.moveTo(32, 32); x.arc(32, 32, 26, -Math.PI / 2, Math.PI * 1.1); x.fill();
    x.strokeStyle = '#3b2414'; x.lineWidth = 3; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.stroke();
  });
  part(g, cyl(0.15, 0.15, 0.04, 14), BRASS, 0.56, 0.5, 0.18, 0, 0, Math.PI / 2);
  const face = part(g, new THREE.CircleGeometry(0.12, 16), new THREE.MeshLambertMaterial({ map: dial }), 0.585, 0.5, 0.18, 0, Math.PI / 2);
  face.castShadow = false;
  return g;
}

// ---------- guns ----------
// an empty marker at the muzzle so smoke comes out of the right place
function tip(g, x, y, z) { const t = new THREE.Object3D(); t.position.set(x, y, z); t.name = 'tip'; g.add(t); g.userData.tip = t; }
export function musket() {
  const g = new THREE.Group();
  part(g, box(0.07, 0.12, 0.55), 0x6b3f1f, 0, 0, 0.42, 0.06);
  part(g, box(0.06, 0.07, 0.75), 0x6b3f1f, 0, 0.03, -0.2);
  part(g, cyl(0.018, 0.022, 1.25, 8), IRON, 0, 0.07, -0.35, Math.PI / 2);
  part(g, box(0.07, 0.05, 0.12), BRASS, 0.035, 0.05, 0.12);
  part(g, box(0.02, 0.05, 0.03), IRON, 0.03, 0.1, 0.16, 0.5);
  for (const z of [-0.45, -0.75]) part(g, cyl(0.03, 0.03, 0.03, 8), BRASS, 0, 0.05, z, Math.PI / 2);
  part(g, box(0.07, 0.13, 0.03), BRASS, 0, -0.005, 0.7);
  part(g, cyl(0.012, 0.012, 1.0, 5), 0x8a5a2a, 0, -0.01, -0.3, Math.PI / 2);
  tip(g, 0, 0.07, -0.98);
  return g;
}
export function blunderbuss() {
  const g = new THREE.Group();
  part(g, box(0.08, 0.13, 0.42), 0x5a3519, 0, 0, 0.3, 0.1);
  part(g, box(0.07, 0.08, 0.35), 0x5a3519, 0, 0.03, -0.05);
  part(g, cyl(0.03, 0.035, 0.6, 10), BRASS, 0, 0.08, -0.25, Math.PI / 2);
  part(g, cyl(0.1, 0.035, 0.2, 12, true), BRASS, 0, 0.08, -0.62, Math.PI / 2);   // flared bell mouth
  part(g, cyl(0.1, 0.1, 0.02, 12), 0x140d08, 0, 0.08, -0.72, Math.PI / 2);
  part(g, box(0.08, 0.05, 0.1), IRON, 0.04, 0.06, 0.08);
  part(g, box(0.02, 0.05, 0.03), IRON, 0.035, 0.11, 0.12, 0.5);
  part(g, box(0.08, 0.14, 0.03), BRASS, 0, -0.01, 0.5);
  tip(g, 0, 0.08, -0.74);
  return g;
}
export function flintlock() {
  const g = new THREE.Group();
  part(g, box(0.06, 0.2, 0.09), 0x6b3f1f, 0, -0.07, 0.12, -0.5);           // grip
  part(g, new THREE.SphereGeometry(0.055, 8, 6), BRASS, 0, -0.16, 0.18);    // pommel
  part(g, box(0.055, 0.06, 0.32), 0x6b3f1f, 0, 0.03, -0.06);
  part(g, cyl(0.016, 0.02, 0.4, 8), IRON, 0, 0.065, -0.12, Math.PI / 2);
  part(g, box(0.06, 0.045, 0.09), BRASS, 0.03, 0.05, 0.05);
  part(g, box(0.02, 0.05, 0.025), IRON, 0.03, 0.095, 0.08, 0.5);
  part(g, new THREE.TorusGeometry(0.035, 0.008, 4, 10), BRASS, 0, -0.02, 0.03, 0, Math.PI / 2);
  tip(g, 0, 0.065, -0.33);
  return g;
}

// ---------- cutlass ----------
// held like the guns (pointing down -z): a curved blade, brass hand guard, wrapped grip
export function cutlass() {
  const g = new THREE.Group();
  const STEEL = 0xc9ccd2;
  part(g, box(0.035, 0.03, 0.16), 0x3b2412, 0, 0, 0.12);                       // grip
  part(g, new THREE.SphereGeometry(0.03, 6, 5), BRASS, 0, 0, 0.21);             // pommel
  part(g, new THREE.TorusGeometry(0.06, 0.01, 4, 10, Math.PI), BRASS, 0, -0.03, 0.08, 0, Math.PI / 2, Math.PI / 2);   // knuckle guard
  part(g, box(0.1, 0.02, 0.025), BRASS, 0, 0, 0.03);                            // cross guard
  // blade in three straight pieces, each tipped a little more, so it reads as curved
  part(g, box(0.012, 0.055, 0.26), STEEL, 0, 0.005, -0.12);
  part(g, box(0.012, 0.05, 0.22), STEEL, 0, 0.018, -0.36, 0.12);
  part(g, box(0.012, 0.04, 0.16), STEEL, 0, 0.055, -0.545, 0.3);
  tip(g, 0, 0.08, -0.62);
  return g;
}

// ---------- grappling hook launcher and the hook itself ----------
export function hookClaw() {
  const g = new THREE.Group();
  part(g, cyl(0.02, 0.02, 0.22, 6), IRON, 0, 0, 0, Math.PI / 2);
  for (let n = 0; n < 3; n++) {
    const a = n * Math.PI * 2 / 3, arm = new THREE.Group(); arm.rotation.z = a; g.add(arm);
    part(arm, box(0.016, 0.1, 0.016), IRON, 0, 0.05, -0.1, 0.5);
    part(arm, box(0.016, 0.016, 0.06), IRON, 0, 0.095, -0.07);
  }
  return g;
}
export function hookGun() {
  const g = new THREE.Group();
  part(g, box(0.06, 0.18, 0.08), 0x6b3f1f, 0, -0.07, 0.12, -0.4);             // grip
  part(g, box(0.07, 0.07, 0.36), 0x6b3f1f, 0, 0.02, -0.04);                    // body
  part(g, cyl(0.035, 0.035, 0.3, 10), IRON, 0, 0.06, -0.14, Math.PI / 2);      // tube
  part(g, cyl(0.05, 0.05, 0.08, 10), WOOD_DARK, 0, 0.0, 0.08, 0, 0, Math.PI / 2);   // rope drum
  const claw = hookClaw(); claw.position.set(0, 0.06, -0.33); claw.scale.setScalar(0.8); g.add(claw);
  g.userData.claw = claw;
  tip(g, 0, 0.06, -0.4);
  return g;
}

// ---------- weapon rack ----------
export function weaponRack() {
  const g = new THREE.Group();
  part(g, box(1.3, 0.1, 0.4), WOOD_DARK, 0, 0.05, 0);
  for (const s of [-1, 1]) part(g, box(0.1, 1.5, 0.1), WOOD, s * 0.6, 0.8, -0.12);
  part(g, box(1.32, 0.1, 0.12), WOOD, 0, 1.5, -0.12);
  part(g, box(1.2, 0.08, 0.3), WOOD, 0, 0.18, 0.02);
  part(g, box(1.2, 0.06, 0.1), WOOD, 0, 1.15, -0.1);
  // guns standing in it, muzzles up
  const guns = [[-0.36, musket], [-0.12, blunderbuss], [0.12, musket], [0.36, blunderbuss]];
  for (const [x, fn] of guns) {
    const gun = fn();
    gun.rotation.x = -Math.PI / 2 + 0.12;
    const isMusket = fn === musket;
    gun.position.set(x, isMusket ? 0.95 : 0.62, isMusket ? -0.02 : 0.02);
    g.add(gun);
  }
  for (let i = 0; i < 4; i++) part(g, cyl(0.025, 0.025, 0.12, 6), WOOD_DEEP, -0.36 + i * 0.24, 1.15, -0.02, Math.PI / 2);
  return g;
}

// ---------- respawn platform ----------
export function respawnPlatform(team = 0x2f6fe0) {
  const g = new THREE.Group();
  part(g, cyl(0.62, 0.68, 0.14, 8), WOOD_DARK, 0, 0.07, 0, 0, Math.PI / 8);
  part(g, cyl(0.66, 0.66, 0.05, 8), team, 0, 0.12, 0, 0, Math.PI / 8);
  const rose = stencil((x, w, h) => {
    x.fillStyle = '#c79a63'; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(60,32,12,.25)'; for (let i = 0; i < 10; i++) { x.beginPath(); x.moveTo(0, i * 13); x.lineTo(w, i * 13 + 4); x.stroke(); }
    x.translate(w / 2, h / 2);
    for (let i = 0; i < 8; i++) {
      x.rotate(Math.PI / 4);
      x.fillStyle = i % 2 ? '#3b2414' : '#d9a632';
      x.beginPath(); x.moveTo(0, -(i % 2 ? 34 : 54)); x.lineTo(9, 0); x.lineTo(-9, 0); x.fill();
    }
    x.fillStyle = '#d9a632'; x.beginPath(); x.arc(0, 0, 9, 0, 7); x.fill();
  }, 128, 128);
  const top = part(g, new THREE.CircleGeometry(0.55, 8), new THREE.MeshLambertMaterial({ map: rose }), 0, 0.146, 0, -Math.PI / 2, 0, Math.PI / 8);
  top.castShadow = false;
  // four brass corner studs and a soft glow ring
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    part(g, cyl(0.05, 0.05, 0.04, 8), BRASS, Math.cos(a) * 0.5, 0.16, Math.sin(a) * 0.5);
  }
  const glow = part(g, new THREE.RingGeometry(0.62, 0.78, 32), new THREE.MeshBasicMaterial({ color: team, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }), 0, 0.02, 0, -Math.PI / 2);
  glow.castShadow = false;
  return g;
}

// ---------- plank barrel ----------
let plankTex = null;
export function plankBarrel() {
  const g = new THREE.Group();
  barrelBody(g, WOOD, 0.36, 0.85);
  part(g, cyl(0.35, 0.35, 0.02, 12), 0x2a170a, 0, 0.8, 0);
  plankTex = plankTex || plankTexture();
  const pm = new THREE.MeshLambertMaterial({ map: plankTex, color: 0xc79a63 });
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    part(g, box(0.15, 1.0, 0.05), pm, Math.cos(a) * 0.17, 1.0, Math.sin(a) * 0.17, Math.sin(a) * 0.22, a, Math.cos(a) * 0.22);
  }
  return g;
}
