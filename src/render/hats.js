// The hats pirates wear, built from the same chunky low-poly pieces as the pirates.
// Each one sits on top of a pirate head (head top at y = 0).
import * as THREE from 'three';

const M = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
function add(g, geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, M(color));
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true;
  g.add(m); return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg);

export const HATS = {
  none: () => {},   // bare head (used by the shop's outfit previews)
  tricorn: g => {
    add(g, cyl(0.34, 0.36, 0.12, 3), 0x26201c, 0, 0.06, 0, 0, Math.PI / 6);
    add(g, cyl(0.355, 0.37, 0.03, 3), 0xc99a3c, 0, 0.115, 0, 0, Math.PI / 6);
    add(g, cyl(0.16, 0.2, 0.18, 6), 0x26201c, 0, 0.17, 0);
  },
  bandana: g => {
    add(g, box(0.36, 0.13, 0.34), 0x2f6fe0, 0, 0.0, 0);
    add(g, box(0.3, 0.06, 0.28), 0x2f6fe0, 0, 0.09, 0);
    add(g, box(0.1, 0.16, 0.06), 0x2f6fe0, 0, -0.06, -0.19, 0.4);
    for (const [x, y, z] of [[-0.1, 0.02, 0.172], [0.08, -0.03, 0.172], [0.12, 0.04, 0.172], [-0.181, 0.01, 0.05], [0.181, -0.02, -0.06]])
      add(g, box(0.04, 0.04, 0.01), 0xffffff, x, y, z, 0, Math.abs(x) > 0.17 ? Math.PI / 2 : 0);
  },
  bicorne: g => {
    add(g, new THREE.CylinderGeometry(0.31, 0.31, 0.11, 12, 1, false, -Math.PI / 2, Math.PI), 0x1d2433, 0, -0.06, 0, -Math.PI / 2);
    add(g, cyl(0.05, 0.05, 0.03, 10), 0xc99a3c, 0, 0.11, 0.065, Math.PI / 2);
    add(g, new THREE.ConeGeometry(0.06, 0.4, 4), 0xc4362c, 0.09, 0.27, 0, 0, 0, -0.9);
  },
  captain: g => {
    add(g, cyl(0.22, 0.2, 0.1, 10), 0x1d2433, 0, 0.05, 0);
    add(g, cyl(0.26, 0.24, 0.1, 10), 0xf4f0e6, 0, 0.15, 0);
    add(g, box(0.3, 0.03, 0.14), 0x111318, 0, 0.0, 0.22, -0.25);
    add(g, box(0.07, 0.07, 0.02), 0xc99a3c, 0, 0.08, 0.215, 0, 0, Math.PI / 4);
  },
  straw: g => {
    add(g, cyl(0.4, 0.42, 0.03, 12), 0xe2c178, 0, 0.0, 0);
    add(g, cyl(0.17, 0.2, 0.18, 10), 0xe8ca86, 0, 0.1, 0);
    add(g, cyl(0.205, 0.205, 0.05, 10), 0xc4362c, 0, 0.04, 0);
  },
  beanie: g => {
    add(g, box(0.36, 0.1, 0.34), 0xa83a3a, 0, 0.01, 0);
    add(g, box(0.32, 0.12, 0.3), 0x8a2b2b, 0, 0.11, 0);
    add(g, box(0.22, 0.05, 0.2), 0x8a2b2b, 0, 0.19, 0);
  },
  tophat: g => {
    add(g, cyl(0.3, 0.3, 0.03, 12), 0x26201c, 0, 0.0, 0);
    add(g, cyl(0.17, 0.17, 0.36, 10), 0x26201c, 0, 0.19, 0);
    add(g, cyl(0.175, 0.175, 0.06, 10), 0x8f4fd8, 0, 0.05, 0);
  },
  admiral: g => {
    add(g, new THREE.CylinderGeometry(0.33, 0.33, 0.11, 12, 1, false, -Math.PI / 2, Math.PI), 0xf4f0e6, 0, -0.06, 0, -Math.PI / 2);
    add(g, new THREE.TorusGeometry(0.315, 0.02, 4, 12, Math.PI), 0xc99a3c, 0, -0.06, 0.06);
    add(g, new THREE.ConeGeometry(0.06, 0.45, 4), 0x2fae4e, -0.05, 0.3, 0, 0, 0, 0.35);
    add(g, new THREE.ConeGeometry(0.06, 0.4, 4), 0xe6b422, 0.09, 0.27, 0, 0, 0, -0.6);
  },
};

export function makeHat(id) {
  const g = new THREE.Group();
  (HATS[id] || HATS.tricorn)(g);
  return g;
}
