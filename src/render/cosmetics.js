// Everything a pirate can wear apart from hats: outfits, beards, eyepatches, a shoulder pet,
// and gun skins. All built from the same chunky boxes as the pirates themselves.
// Outfits always keep a good patch of the ship's colour so you can tell crews apart.
import * as THREE from 'three';

const mats = {};
const M = c => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
function add(g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, typeof mat === 'number' ? M(mat) : mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true;
  g.add(m); return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const GOLD = 0xd6a73e, WHITE = 0xf3efe6, DARK = 0x1c1a1f;

// ---------------------------------------------------------------- outfits
// Each builds the torso (y 0.8 to 1.4, 0.52 wide) into `body` and says what colour the
// sleeves are. `team` is the ship colour material, `alt` is true on every other pirate.
export const OUTFITS = {
  stripes(body, team, alt) {
    add(body, box(0.52, 0.6, 0.3), alt ? team : WHITE, 0, 1.1, 0);
    for (let s = 0; s < 3; s++) add(body, box(0.535, 0.07, 0.315), alt ? WHITE : team, 0, 0.92 + s * 0.17, 0);
    add(body, box(0.54, 0.08, 0.32), DARK, 0, 0.83, 0);
    return null;   // bare arms
  },
  coat(body, team) {
    add(body, box(0.52, 0.6, 0.3), 0x1f2433, 0, 1.1, 0);
    add(body, box(0.5, 0.36, 0.06), 0x1f2433, 0, 0.66, -0.13);                 // coat tails
    add(body, box(0.13, 0.62, 0.02), WHITE, 0, 1.1, 0.152);                     // shirt front
    const sash = add(body, box(0.1, 0.78, 0.32), team, 0, 1.08, 0.006, 0, 0, 0.72); sash.scale.z = 1.02;
    for (let b = 0; b < 3; b++) add(body, box(0.035, 0.035, 0.02), GOLD, 0.1, 1.28 - b * 0.13, 0.16);
    add(body, box(0.54, 0.07, 0.32), 0x4a2a14, 0, 0.83, 0);
    return 0x1f2433;
  },
  vest(body, team) {
    add(body, box(0.52, 0.6, 0.3), WHITE, 0, 1.1, 0);
    for (const s of [-1, 1]) add(body, box(0.17, 0.58, 0.32), 0x6b4224, s * 0.17, 1.1, 0);
    add(body, box(0.54, 0.12, 0.32), team, 0, 1.36, 0);                         // neckerchief
    add(body, box(0.08, 0.14, 0.02), team, 0.05, 1.25, 0.165, 0, 0, 0.3);
    add(body, box(0.54, 0.08, 0.32), DARK, 0, 0.83, 0);
    add(body, box(0.08, 0.07, 0.02), GOLD, 0, 0.83, 0.165);
    return WHITE;
  },
  sailor(body, team) {
    add(body, box(0.52, 0.6, 0.3), WHITE, 0, 1.1, 0);
    add(body, box(0.5, 0.26, 0.04), team, 0, 1.27, -0.16);                      // big square collar at the back
    for (const s of [-1, 1]) add(body, box(0.1, 0.24, 0.02), team, s * 0.1, 1.27, 0.155, 0, 0, s * 0.45);
    add(body, box(0.12, 0.08, 0.03), 0xc4362c, 0, 1.18, 0.17);                  // knot
    add(body, box(0.54, 0.08, 0.32), 0x2a2f45, 0, 0.83, 0);
    return WHITE;
  },
  rags(body, team) {
    const torso = add(body, box(0.52, 0.6, 0.3), team, 0, 1.1, 0);
    torso.material = torso.material.clone(); torso.material.color.multiplyScalar(0.75);
    add(body, box(0.13, 0.12, 0.02), 0x8a6a3c, -0.12, 1.2, 0.155, 0, 0, 0.2);    // patches
    add(body, box(0.1, 0.1, 0.02), 0x5b6b3a, 0.13, 0.98, 0.155, 0, 0, -0.3);
    add(body, box(0.02, 0.12, 0.01), 0x2a1a10, -0.12, 1.2, 0.167, 0, 0, 1.2);   // stitches
    for (let n = 0; n < 5; n++) add(body, box(0.1, 0.08, 0.31), team, -0.2 + n * 0.1, 0.8 - (n % 2) * 0.04, 0);
    add(body, box(0.54, 0.05, 0.32), 0x6b4224, 0, 0.88, 0);                     // rope belt
    return null;
  },
  royal(body, team) {
    add(body, box(0.52, 0.6, 0.3), team, 0, 1.1, 0);
    for (const s of [-1, 1]) {
      add(body, box(0.04, 0.58, 0.02), GOLD, s * 0.07, 1.1, 0.152);             // trim
      add(body, box(0.18, 0.05, 0.22), GOLD, s * 0.3, 1.39, 0);                 // epaulettes
      for (let f = 0; f < 3; f++) add(body, box(0.03, 0.07, 0.03), GOLD, s * (0.24 + f * 0.05), 1.34, 0.08);
    }
    add(body, box(0.1, 0.58, 0.02), WHITE, 0, 1.1, 0.15);
    add(body, box(0.54, 0.08, 0.32), WHITE, 0, 0.83, 0);
    add(body, box(0.1, 0.09, 0.02), GOLD, 0, 0.83, 0.165);
    return 'team';
  },
};

// ---------------------------------------------------------------- beards and eyepatches
// Built onto the head group: the head is a 0.34 box centred at y 1.6, face at z +0.16.
export const BEARDS = {
  none() {},
  stubble(g, skin) { const m = add(g, box(0.3, 0.12, 0.02), skin, 0, 1.49, 0.163); m.material = m.material.clone(); m.material.color.multiplyScalar(0.62); },
  mustache(g) {
    add(g, box(0.16, 0.04, 0.03), 0x2a1a12, 0, 1.53, 0.17);
    for (const s of [-1, 1]) add(g, box(0.07, 0.035, 0.03), 0x2a1a12, s * 0.105, 1.51, 0.17, 0, 0, s * 0.6);
  },
  goatee(g) {
    add(g, box(0.12, 0.035, 0.03), 0x2a1a12, 0, 1.53, 0.17);
    add(g, box(0.08, 0.12, 0.06), 0x2a1a12, 0, 1.42, 0.15);
  },
  bushy(g) {
    add(g, box(0.36, 0.14, 0.06), 0x231710, 0, 1.47, 0.15);
    add(g, box(0.3, 0.12, 0.12), 0x231710, 0, 1.38, 0.12);
    for (const s of [-1, 1]) add(g, box(0.04, 0.2, 0.2), 0x231710, s * 0.17, 1.52, 0.04);
  },
  red(g) {
    add(g, box(0.36, 0.14, 0.06), 0xb5521f, 0, 1.47, 0.15);
    add(g, box(0.26, 0.14, 0.1), 0xb5521f, 0, 1.36, 0.13);
    add(g, box(0.07, 0.16, 0.07), 0xb5521f, -0.06, 1.24, 0.13, 0, 0, 0.1);      // braids
    add(g, box(0.07, 0.16, 0.07), 0xb5521f, 0.06, 1.24, 0.13, 0, 0, -0.1);
    for (const s of [-1, 1]) add(g, box(0.075, 0.03, 0.075), GOLD, s * 0.065, 1.17, 0.13);
  },
  salt(g) {
    add(g, box(0.36, 0.14, 0.06), 0xe8e4da, 0, 1.47, 0.15);
    add(g, box(0.3, 0.26, 0.1), 0xe8e4da, 0, 1.3, 0.12);
    add(g, box(0.2, 0.05, 0.035), 0xe8e4da, 0, 1.53, 0.175);
  },
};
export const PATCHES = {
  none() {},
  patch(g) {
    add(g, box(0.1, 0.09, 0.02), DARK, 0.08, 1.63, 0.172);
    add(g, box(0.36, 0.025, 0.34), DARK, 0, 1.66, 0, 0, 0, -0.25);
  },
  gold(g) {
    add(g, box(0.1, 0.09, 0.02), 0x5a1a1a, 0.08, 1.63, 0.172);
    add(g, box(0.06, 0.05, 0.01), GOLD, 0.08, 1.63, 0.183);
    add(g, box(0.36, 0.025, 0.34), GOLD, 0, 1.66, 0, 0, 0, -0.25);
  },
  monocle(g) {
    add(g, new THREE.TorusGeometry(0.045, 0.01, 4, 10), GOLD, 0.08, 1.63, 0.18);
    add(g, box(0.01, 0.2, 0.01), GOLD, 0.115, 1.52, 0.17, 0, 0, 0.3);
  },
};

// ---------------------------------------------------------------- shoulder pets
// Built to sit on the left shoulder; userData.anim(t) makes them fidget.
function bird(body, wing, beak, tail) {
  const g = new THREE.Group();
  add(g, box(0.13, 0.17, 0.13), body, 0, 0.09, 0);
  const head = add(g, box(0.11, 0.1, 0.11), body, 0, 0.21, 0.02);
  add(g, box(0.04, 0.05, 0.06), beak, 0, 0.2, 0.09);
  for (const s of [-1, 1]) add(g, box(0.02, 0.025, 0.025), DARK, s * 0.056, 0.23, 0.04);
  const wings = [-1, 1].map(s => { const w = add(g, box(0.03, 0.14, 0.11), wing, s * 0.075, 0.1, -0.01); return w; });
  add(g, box(0.06, 0.18, 0.03), tail, 0, 0.0, -0.08, -0.5);
  for (const s of [-1, 1]) add(g, box(0.02, 0.03, 0.05), 0x3a3a3a, s * 0.03, -0.005, 0.02);
  g.userData.anim = (t) => {
    head.rotation.y = Math.sin(t * 1.3) * 0.5;
    const flap = Math.max(0, Math.sin(t * 0.7)) > 0.97 ? Math.sin(t * 40) * 0.6 : 0;
    wings[0].rotation.z = flap; wings[1].rotation.z = -flap;
    g.position.y = g.userData.y0 + Math.abs(Math.sin(t * 2.2)) * 0.01;
  };
  return g;
}
function monkey(fur, face) {
  const g = new THREE.Group();
  add(g, box(0.14, 0.16, 0.12), fur, 0, 0.08, -0.02);
  const head = new THREE.Group(); head.position.set(0, 0.22, 0); g.add(head);
  add(head, box(0.14, 0.12, 0.12), fur, 0, 0, 0);
  add(head, box(0.1, 0.07, 0.02), face, 0, -0.01, 0.065);
  for (const s of [-1, 1]) { add(head, box(0.04, 0.05, 0.03), face, s * 0.085, 0.01, 0); add(head, box(0.02, 0.02, 0.01), DARK, s * 0.025, 0.01, 0.075); }
  for (const s of [-1, 1]) add(g, box(0.04, 0.14, 0.04), fur, s * 0.09, 0.06, 0.04, -0.6);
  const tail = add(g, box(0.03, 0.3, 0.03), fur, 0.05, -0.08, -0.12, 0.6, 0, 0.3);
  g.userData.anim = (t) => {
    head.rotation.y = Math.sin(t * 0.9) * 0.6; head.rotation.z = Math.sin(t * 1.7) * 0.15;
    tail.rotation.z = 0.3 + Math.sin(t * 2.3) * 0.3;
    g.position.y = g.userData.y0;
  };
  return g;
}
export const PETS = {
  none: () => null,
  parrot: () => bird(0x2fa84f, 0x1d7a3a, 0xe8b13a, 0xc4362c),
  macaw: () => bird(0xd2302a, 0x2f6fe0, 0xe8e0c8, 0xe8b13a),
  bluebird: () => bird(0x2f8fe0, 0x1d5fb0, 0x2a2a2a, 0xe8c03a),
  monkey: () => monkey(0x6b4224, 0xd9a074),
  goldmonkey: () => monkey(0xd99a3a, 0xf1d2a8),
};
export function makePet(id) {
  const g = (PETS[id] || PETS.none)();
  if (!g) return null;
  g.userData.y0 = 0;
  return g;
}

// ---------------------------------------------------------------- gun skins
// Swaps the colours of a gun model: wood, iron and brass each have their own colour.
const GUN_WOOD = [0x6b3f1f, 0x5a3519, 0x8a5a2a], GUN_IRON = 0x2b2d31, GUN_BRASS = 0xa8823a;
export const SKINS = {
  classic: null,
  ebony: { wood: 0x2a1c14, iron: 0x3a3c42, brass: 0xc9c9cf },
  gold: { wood: 0x3a1f10, iron: 0xd4a838, brass: 0xf0c75a },
  bone: { wood: 0xe8dcc0, iron: 0x5a5a5a, brass: 0x8a7a5a },
  seaglass: { wood: 0x2f7f78, iron: 0x1f3a3a, brass: 0xcfe6de },
  ruby: { wood: 0x8e1f22, iron: 0x2b2d31, brass: 0xe8b84a },
  kraken: { wood: 0x3b2550, iron: 0x18141f, brass: 0x7fd3c0 },
};
const skinMats = {};
export function applyGunSkin(gun, id) {
  const sk = SKINS[id];
  gun.traverse(o => {
    if (!o.isMesh) return;
    if (!o.userData.baseMat) o.userData.baseMat = o.material;
    const base = o.userData.baseMat;
    if (!sk) { o.material = base; return; }
    const hex = base.color.getHex();
    let to = null;
    if (GUN_WOOD.includes(hex)) to = hex === 0x8a5a2a ? new THREE.Color(sk.wood).multiplyScalar(1.25).getHex() : sk.wood;
    else if (hex === GUN_IRON) to = sk.iron;
    else if (hex === GUN_BRASS) to = sk.brass;
    if (to == null) { o.material = base; return; }
    const key = id + ':' + to;
    o.material = skinMats[key] || (skinMats[key] = new THREE.MeshLambertMaterial({ color: to, flatShading: true }));
  });
}
