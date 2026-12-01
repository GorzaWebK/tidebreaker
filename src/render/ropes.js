// Ziplines: a sagging rope between two ships, an iron hook where it bit, a coil where it was fired from.
import * as THREE from 'three';
import { hookClaw } from './items.js';

const ROPE = new THREE.MeshLambertMaterial({ color: 0x8a6a3f });
const COIL = new THREE.MeshLambertMaterial({ color: 0x6d5230 });
const SEGS = 14;

export class RopesView {
  constructor(match, root) {
    this.match = match; this.root = new THREE.Group(); root.add(this.root);
    this.views = new Map();
  }
  update(t) {
    const m = this.match, seen = new Set();
    for (const r of m.ropes || []) {
      seen.add(r.id);
      let v = this.views.get(r.id);
      if (!v) { v = this.build(); this.views.set(r.id, v); }
      const A = r.a.ship.toWorld(r.a.local, new THREE.Vector3()), B = r.b.ship.toWorld(r.b.local, new THREE.Vector3());
      // a little sag in the middle, and a gentle sway
      const len = A.distanceTo(B), sag = Math.min(1.2, len * 0.04);
      for (let n = 0; n < SEGS; n++) {
        const u0 = n / SEGS, u1 = (n + 1) / SEGS;
        const p0 = A.clone().lerp(B, u0); p0.y -= Math.sin(u0 * Math.PI) * sag + Math.sin(t * 1.3 + u0 * 3) * 0.03;
        const p1 = A.clone().lerp(B, u1); p1.y -= Math.sin(u1 * Math.PI) * sag + Math.sin(t * 1.3 + u1 * 3) * 0.03;
        const seg = v.segs[n];
        seg.position.copy(p0).lerp(p1, 0.5);
        seg.scale.set(1, p0.distanceTo(p1), 1);
        seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      }
      v.claw.position.copy(A);
      v.claw.lookAt(B);
      v.coil.position.copy(B);
    }
    for (const [id, v] of this.views) if (!seen.has(id)) { this.root.remove(v.g); this.views.delete(id); }
  }
  build() {
    const g = new THREE.Group(), segs = [];
    const geo = new THREE.CylinderGeometry(0.035, 0.035, 1, 5);
    for (let n = 0; n < SEGS; n++) { const s = new THREE.Mesh(geo, ROPE); s.castShadow = true; g.add(s); segs.push(s); }
    const claw = hookClaw(); claw.scale.setScalar(1.6); g.add(claw);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 5, 12), COIL); coil.rotation.x = Math.PI / 2; g.add(coil);
    this.root.add(g);
    return { g, segs, claw, coil };
  }
}
