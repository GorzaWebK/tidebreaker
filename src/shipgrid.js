// The ship is built from blocks on a grid. This file knows how the ship is shaped,
// which blocks are still there, and answers questions like "is there floor here?".
// Ship-local space: x along the ship (bow at +x), y up from the keel, z across
// (+z is the side that faces the enemy, where the cannons are).
import { CELL, NX, NY, NZ, DECK_J, QUARTER_I, FORE_I, CANNON_I } from './config.js';

export const EMPTY = 0, HULL = 1, DECK = 2, RAIL = 3, TRIM = 4, STAIR = 5;
const MAX_HP = { [HULL]: 2, [DECK]: 2, [RAIL]: 1, [TRIM]: 2, [STAIR]: 2 };

export const idx = (i, j, k) => (j * NZ + k) * NX + i;
export const cellCenter = (i, j, k, out) => {
  out.x = (i + 0.5) * CELL - NX * CELL / 2;
  out.y = (j + 0.5) * CELL;
  out.z = (k + 0.5) * CELL - NZ * CELL / 2;
  return out;
};
export const toCell = (x, y, z) => [
  Math.floor((x + NX * CELL / 2) / CELL),
  Math.floor(y / CELL),
  Math.floor((z + NZ * CELL / 2) / CELL),
];
export const inGrid = (i, j, k) => i >= 0 && i < NX && j >= 0 && j < NY && k >= 0 && k < NZ;

// half width of the hull (in blocks) at slice i, layer j
function halfWidth(i, j) {
  const t = (i + 0.5) / NX;                 // 0 = stern, 1 = bow
  let sx;
  if (t < 0.62) sx = 1 - Math.pow((0.62 - t) / 0.62, 3) * 0.28;
  else sx = Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.62) / 0.4, 2)));
  const top = Math.min(j, DECK_J);
  // a V-shaped hull: narrow keel, wide at the deck
  const sy = 0.16 + 0.84 * Math.pow(top / DECK_J, 0.55);
  return (NZ / 2) * sx * sy;
}

// surface layer (the layer of the floor block) for each slice: quarterdeck, main deck, forecastle
export function floorLayer(i) {
  if (i < QUARTER_I) return DECK_J + 2;
  if (i >= FORE_I) return DECK_J + 1;
  return DECK_J;
}

export function isCannonPort(i) {
  return CANNON_I.some(c => i === c || i === c + 1);
}

export class ShipGrid {
  constructor() {
    this.type = new Uint8Array(NX * NY * NZ);     // original layout
    this.hp = new Uint8Array(NX * NY * NZ);       // 0 = gone
    this.cells = [];                              // list of original block indices
    this.build();
    this.total = this.cells.length;
    this.version = 0;                             // bumps whenever a block changes
  }

  build() {
    const T = this.type;
    const inside = (i, j, k) => {
      if (i < 0 || i >= NX) return false;
      const hw = halfWidth(i, j);
      const kc = k + 0.5 - NZ / 2;
      return Math.abs(kc) < hw;
    };
    for (let i = 0; i < NX; i++) {
      const fl = floorLayer(i);
      for (let j = 0; j <= fl; j++) {
        for (let k = 0; k < NZ; k++) {
          if (!inside(i, j, k)) continue;
          let t = EMPTY;
          if (j === fl) t = DECK;
          else if (j > DECK_J) t = DECK;      // the raised decks are solid wood
          else if (j === DECK_J) t = DECK;
          else {
            // shell only: bottom, sides and end caps
            const edge = !inside(i, j, k - 1) || !inside(i, j, k + 1) ||
                         !inside(i - 1, j, k) || !inside(i + 1, j, k) || j === 0 ||
                         !inside(i, j - 1, k);
            if (edge) t = (j === DECK_J - 1) ? TRIM : HULL;
          }
          T[idx(i, j, k)] = t;
        }
      }
      // rails round the edge of each floor, two blocks high
      for (let k = 0; k < NZ; k++) {
        if (!inside(i, fl, k)) continue;
        const edge = !inside(i, fl, k - 1) || !inside(i, fl, k + 1) ||
                     !inside(i - 1, Math.min(fl, DECK_J), k) || !inside(i + 1, Math.min(fl, DECK_J), k);
        if (!edge) continue;
        const port = fl === DECK_J && k >= NZ / 2 && isCannonPort(i);
        for (let r = 1; r <= 2; r++) {
          if (port) continue;             // open gap so the cannon can poke through
          if (fl + r < NY) T[idx(i, fl + r, k)] = RAIL;
        }
      }
    }
    // a step up onto the quarterdeck and onto the forecastle
    for (let k = 5; k < NZ - 5; k++) {
      T[idx(QUARTER_I, DECK_J + 1, k)] = STAIR;
      T[idx(FORE_I - 1, DECK_J + 1, k)] = STAIR;
    }
    // inner faces of the raised decks get no rails where they meet the main deck
    for (let k = 0; k < NZ; k++) {
      for (let r = 1; r <= 2; r++) {
        const a = idx(QUARTER_I - 1, DECK_J + 2 + r, k);
        if (T[a] === RAIL && k > 2 && k < NZ - 3) T[a] = EMPTY;
        const b = idx(FORE_I, DECK_J + 1 + r, k);
        if (T[b] === RAIL && k > 2 && k < NZ - 3) T[b] = EMPTY;
      }
    }
    for (let n = 0; n < T.length; n++) {
      if (T[n] !== EMPTY) { this.cells.push(n); this.hp[n] = MAX_HP[T[n]]; }
    }
  }

  reset() {
    for (const n of this.cells) this.hp[n] = MAX_HP[this.type[n]];
    this.version++;
  }

  solid(i, j, k) {
    if (!inGrid(i, j, k)) return false;
    return this.hp[idx(i, j, k)] > 0;
  }
  solidAt(x, y, z) {
    const [i, j, k] = toCell(x, y, z);
    return this.solid(i, j, k);
  }
  maxHp(n) { return MAX_HP[this.type[n]] || 0; }

  // Damage one block; returns true if it broke.
  damage(n, amount) {
    if (this.hp[n] === 0) return false;
    this.hp[n] = Math.max(0, this.hp[n] - amount);
    this.version++;
    return this.hp[n] === 0;
  }
  restore(n) {
    if (!this.type[n]) return false;
    this.hp[n] = this.maxHp(n);
    this.version++;
    return true;
  }

  // A broken block can be repaired when it touches a block that's still there.
  repairable(n) {
    if (!this.type[n] || this.hp[n] === this.maxHp(n)) return false;
    if (this.hp[n] > 0) return true;
    const i = n % NX, k = Math.floor(n / NX) % NZ, j = Math.floor(n / (NX * NZ));
    return this.solid(i + 1, j, k) || this.solid(i - 1, j, k) || this.solid(i, j + 1, k) ||
           this.solid(i, j - 1, k) || this.solid(i, j, k + 1) || this.solid(i, j, k - 1);
  }

  // Blocks no longer joined to the keel fall off. Returns the indices that came loose.
  looseBlocks() {
    const seen = new Uint8Array(this.hp.length);
    const q = [];
    for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
      const n = idx(i, 0, k);
      if (this.hp[n] > 0) { seen[n] = 1; q.push(n); }
    }
    // also anchor everything at the lowest hull layers so a fully holed bottom doesn't drop the ship
    for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) {
      const n = idx(i, 1, k);
      if (this.hp[n] > 0 && !seen[n]) { seen[n] = 1; q.push(n); }
    }
    const S = NX * NZ;
    while (q.length) {
      const n = q.pop();
      const i = n % NX;
      const nb = [];
      if (i > 0) nb.push(n - 1);
      if (i < NX - 1) nb.push(n + 1);
      const k = Math.floor(n / NX) % NZ;
      if (k > 0) nb.push(n - NX);
      if (k < NZ - 1) nb.push(n + NX);
      if (n >= S) nb.push(n - S);
      if (n + S < this.hp.length) nb.push(n + S);
      for (const m of nb) if (!seen[m] && this.hp[m] > 0) { seen[m] = 1; q.push(m); }
    }
    const loose = [];
    for (const n of this.cells) if (this.hp[n] > 0 && !seen[n]) loose.push(n);
    for (const n of loose) this.hp[n] = 0;
    if (loose.length) this.version++;
    return loose;
  }

  // Floor height (top surface, ship-local y) under column (i,k) at or below layer jMax,
  // or -1 if there is no floor (a hole down to the sea).
  floorTop(i, k, jMax = NY - 1) {
    if (i < 0 || i >= NX || k < 0 || k >= NZ) return -1;
    for (let j = Math.min(jMax, NY - 1); j >= DECK_J - 1; j--) {
      if (this.hp[idx(i, j, k)] > 0) {
        if (!this.solid(i, j + 1, k) && !this.solid(i, j + 2, k) && !this.solid(i, j + 3, k)) return (j + 1) * CELL;
        return -2;  // blocked (wall or rail)
      }
    }
    return -1;
  }

  intactFraction() {
    let c = 0;
    for (const n of this.cells) if (this.hp[n] > 0) c++;
    return c / this.total;
  }
}
