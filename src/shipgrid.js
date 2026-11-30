// A ship is built from blocks on a grid. This file knows the ship's shape and layout,
// which blocks are still there, and answers questions like "is there floor here?".
// Ship-local space: x along the ship (bow at +x), y up from the flat bottom, z across
// (+z is the side that faces the middle of the ring, where the cannons are).
import { CELL, NY, DECK_J } from './config.js';

export const EMPTY = 0, HULL = 1, DECK = 2, RAIL = 3, TRIM = 4, STAIR = 5, FLOOR = 6;
const MAX_HP = { [HULL]: 6, [DECK]: 5, [RAIL]: 3, [TRIM]: 6, [STAIR]: 8, [FLOOR]: 8 };

// Where everything goes on a ship of a given size.
export function shipSpec(nx, nz, cannons) {
  const quarterI = Math.round(nx * 0.2);
  const foreI = Math.round(nx * 0.84);
  const hatchI0 = Math.round(nx * 0.44);
  const mid = nz / 2;
  const spec = {
    nx, nz, quarterI, foreI,
    hatch: { i0: hatchI0, i1: hatchI0 + DECK_J - 1, k0: mid - 2, k1: mid + 1 },   // inclusive; stairs fill it
    masts: [Math.round(nx * 0.33), Math.round(nx * 0.7)],
    cannonI: [],
    pcannon: { i: nx - 5, k: nz - 4 },
    barrels: [{ i: Math.round(nx * 0.25), k: 2 }, { i: Math.round(nx * 0.66), k: nz - 3 }],
    kegSpot: { i: Math.round(nx * 0.6), k: 2 },
    rack: { i: Math.round(nx * 0.75), k: 2 },
    platforms: [
      { i: Math.max(2, Math.round(quarterI * 0.45)), k: mid },          // quarterdeck
      { i: Math.round(nx * 0.27), k: 4 },                              // main deck
      { i: Math.round(nx * 0.2), k: mid },                             // hold
      { i: foreI + 1, k: Math.round(nz * 0.38) },                      // forecastle
    ],
  };
  // cannons evenly spread along the main deck on the inward side
  const a = quarterI + 2, b = foreI - 4;
  for (let n = 0; n < cannons; n++) {
    let i = Math.round(a + (b - a) * (cannons === 1 ? 0.5 : n / (cannons - 1)));
    spec.cannonI.push(i);
  }
  return spec;
}

export class ShipGrid {
  constructor(spec) {
    this.spec = spec;
    this.nx = spec.nx; this.nz = spec.nz; this.ny = NY;
    const N = this.nx * this.ny * this.nz;
    this.type = new Uint8Array(N);
    this.hp = new Uint8Array(N);
    this.cells = [];
    this.build();
    this.total = 0; this.hpTotal = 0;
    for (const n of this.cells) if (this.counts(n)) { this.total++; this.hpTotal += this.maxHp(n); }
    this.version = 0;
  }

  idx(i, j, k) { return (j * this.nz + k) * this.nx + i; }
  ijk(n) { const nx = this.nx, nz = this.nz; return [n % nx, Math.floor(n / (nx * nz)), Math.floor(n / nx) % nz]; }
  center(i, j, k, out) {
    out.x = (i + 0.5) * CELL - this.nx * CELL / 2;
    out.y = (j + 0.5) * CELL;
    out.z = (k + 0.5) * CELL - this.nz * CELL / 2;
    return out;
  }
  toCell(x, y, z) {
    return [Math.floor((x + this.nx * CELL / 2) / CELL), Math.floor(y / CELL), Math.floor((z + this.nz * CELL / 2) / CELL)];
  }
  inGrid(i, j, k) { return i >= 0 && i < this.nx && j >= 0 && j < this.ny && k >= 0 && k < this.nz; }
  colX(i) { return (i + 0.5) * CELL - this.nx * CELL / 2; }
  colZ(k) { return (k + 0.5) * CELL - this.nz * CELL / 2; }

  // half width of the hull (in blocks) at slice i, layer j: flat bottom, nearly straight sides
  halfWidth(i, j) {
    const t = (i + 0.5) / this.nx;
    let sx;
    if (t < 0.14) sx = 0.82 + 0.18 * (t / 0.14);
    else if (t < 0.62) sx = 1;
    else sx = Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.62) / 0.4, 2)));
    const sy = 0.86 + 0.14 * Math.min(1, j / DECK_J);
    return (this.nz / 2) * sx * sy;
  }
  floorLayer(i) {
    if (i < this.spec.quarterI) return DECK_J + 2;
    if (i >= this.spec.foreI) return DECK_J + 1;
    return DECK_J;
  }
  // the deck opening is one block wider than the stairs on each side, for head room
  inHatch(i, k) { const h = this.spec.hatch; return i >= h.i0 && i <= h.i1 && k >= h.k0 - 1 && k <= h.k1 + 1; }
  isPort(i, k) {
    if (k < this.nz / 2) return false;
    if (this.spec.cannonI.some(c => i === c || i === c + 1)) return true;
    const pc = this.spec.pcannon;
    return Math.abs(i - pc.i) <= 1;
  }

  build() {
    const T = this.type, nx = this.nx, nz = this.nz;
    const inside = (i, j, k) => {
      if (i < 0 || i >= nx || j < 0) return false;
      return Math.abs(k + 0.5 - nz / 2) < this.halfWidth(i, j);
    };
    for (let i = 0; i < nx; i++) {
      const fl = this.floorLayer(i);
      for (let j = 0; j <= fl; j++) {
        for (let k = 0; k < nz; k++) {
          if (!inside(i, j, k)) continue;
          let t = EMPTY;
          if (j === 0) t = FLOOR;
          else if (j === fl || j === DECK_J) t = this.inHatch(i, k) && j === DECK_J ? EMPTY : DECK;
          else {
            const edge = !inside(i, j, k - 1) || !inside(i, j, k + 1) || !inside(i - 1, j, k) || !inside(i + 1, j, k);
            if (edge) t = (j === DECK_J - 1) ? TRIM : HULL;
          }
          if (t) T[this.idx(i, j, k)] = t;
        }
      }
      // rails round each floor edge, two blocks high, with gaps for the guns
      for (let k = 0; k < nz; k++) {
        if (!inside(i, fl, k)) continue;
        const ref = Math.min(fl, DECK_J);
        const edge = !inside(i, fl, k - 1) || !inside(i, fl, k + 1) || !inside(i - 1, ref, k) || !inside(i + 1, ref, k);
        if (!edge) continue;
        if (this.isPort(i, k) && (fl === DECK_J || i === this.spec.pcannon.i || Math.abs(i - this.spec.pcannon.i) <= 1)) continue;
        for (let r = 1; r <= 2; r++) if (fl + r < NY) T[this.idx(i, fl + r, k)] = RAIL;
      }
    }
    // steps up onto the quarterdeck (two blocks) and the forecastle (one block)
    for (let k = Math.round(nz * 0.3); k < Math.round(nz * 0.7); k++) {
      T[this.idx(this.spec.quarterI, DECK_J + 1, k)] = STAIR;
    }
    // stairs down through the hatch into the hold, going towards the bow
    const h = this.spec.hatch;
    for (let s = 0; s < DECK_J - 1; s++) {
      const i = h.i0 + s, top = DECK_J - 1 - s;
      for (let k = h.k0; k <= h.k1; k++) for (let j = 1; j <= top; j++) T[this.idx(i, j, k)] = STAIR;
    }
    for (let n = 0; n < T.length; n++) if (T[n]) { this.cells.push(n); this.hp[n] = MAX_HP[T[n]]; }
  }

  // blocks that count towards ship health (not the bottom floor or the stairs)
  counts(n) { const t = this.type[n]; return t && t !== FLOOR && t !== STAIR; }

  reset() { for (const n of this.cells) this.hp[n] = MAX_HP[this.type[n]]; this.version++; }
  solid(i, j, k) { return this.inGrid(i, j, k) && this.hp[this.idx(i, j, k)] > 0; }
  solidAt(x, y, z) { const [i, j, k] = this.toCell(x, y, z); return this.solid(i, j, k); }
  maxHp(n) { return MAX_HP[this.type[n]] || 0; }

  damage(n, amount) {
    if (this.hp[n] === 0) return false;
    this.hp[n] = Math.max(0, this.hp[n] - amount);
    this.version++;
    return this.hp[n] === 0;
  }

  // Blocks no longer joined to the bottom fall off. Returns the indices that came loose.
  looseBlocks() {
    const seen = new Uint8Array(this.hp.length);
    const q = [];
    const nx = this.nx, nz = this.nz, S = nx * nz;
    for (let n = 0; n < S; n++) if (this.hp[n] > 0) { seen[n] = 1; q.push(n); }
    while (q.length) {
      const n = q.pop();
      const i = n % nx, k = Math.floor(n / nx) % nz;
      const nb = [];
      if (i > 0) nb.push(n - 1);
      if (i < nx - 1) nb.push(n + 1);
      if (k > 0) nb.push(n - nx);
      if (k < nz - 1) nb.push(n + nx);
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

  intactCount() {
    let c = 0;
    for (const n of this.cells) if (this.hp[n] > 0 && this.counts(n)) c++;
    return c;
  }
  // health left in all the blocks that count (cracked blocks count for less)
  hpSum() {
    let c = 0;
    for (const n of this.cells) if (this.counts(n)) c += this.hp[n];
    return c;
  }

  // a node you can stand on: solid block with room for a pirate above
  standable(i, j, k) {
    if (!this.solid(i, j, k)) return false;
    for (let h = 1; h <= 4; h++) if (this.solid(i, j + h, k)) return false;
    return true;
  }
}
