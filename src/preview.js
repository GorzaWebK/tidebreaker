import * as THREE from 'three';
import { Match } from './sim.js';
import { BotDirector } from './bot.js';
import { createScene } from './render/scene.js';
import { ShipView, TEAM_COLOR } from './render/shipview.js';
import { PiratesView } from './render/piratesview.js';
const P = new URLSearchParams(location.search);
const m = new Match({ spectate: true });
const bots = new BotDirector(m);
const S = createScene('high');
document.body.appendChild(S.renderer.domElement);
const views = [new ShipView(S.scene, m.ships.blue, TEAM_COLOR), new ShipView(S.scene, m.ships.red, TEAM_COLOR)];
const pv = new PiratesView(S.scene, m, TEAM_COLOR);
const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshLambertMaterial({ color: 0x222222 }), 64);
S.scene.add(balls);
const deb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshLambertMaterial({ color: 0x8a5a33 }), 400);
S.scene.add(deb);
const sim = Number(P.get('t') || 0);
for (let f = 0; f < sim * 60; f++) { bots.update(1 / 60); m.update(1 / 60); }
const cam = P.get('cam') || 'wide';
const mtx = new THREE.Matrix4();
function frame() {
  if (!P.has('freeze')) { bots.update(1 / 60); m.update(1 / 60); }
  const t = m.t;
  views.forEach(v => v.update(t));
  if (cam === 'wide') { S.camera.position.set(-26, 11, -30); S.camera.lookAt(2, 0, 4); }
  else if (cam === 'deck') {
    const s = m.ships.blue; const p = s.toWorld(new THREE.Vector3(-8, 5.6, -1.5)); S.camera.position.copy(p);
    S.camera.lookAt(s.toWorld(new THREE.Vector3(2, 3.5, 12)));
  } else if (cam === 'enemy') { S.camera.position.set(14, 6, -8); S.camera.lookAt(0, 1.5, 17); }
  pv.update(t, -1, S.camera.position);
  m.balls.forEach((b, i) => { mtx.makeTranslation(b.pos.x, b.pos.y, b.pos.z); balls.setMatrixAt(i, mtx); });
  balls.count = m.balls.length; balls.instanceMatrix.needsUpdate = true;
  m.debris.forEach((d, i) => { mtx.makeRotationFromEuler(new THREE.Euler(d.rot.x, d.rot.y, d.rot.z)).setPosition(d.pos); deb.setMatrixAt(i, mtx); });
  deb.count = m.debris.length; deb.instanceMatrix.needsUpdate = true;
  S.update(t, new THREE.Vector3(0, 0, 0));
  S.renderer.render(S.scene, S.camera);
  window.__frames = (window.__frames || 0) + 1;
  requestAnimationFrame(frame);
}
frame();
