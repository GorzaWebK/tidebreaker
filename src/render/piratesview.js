// Low-poly pirates with a little walk cycle, hats and name tags.
import * as THREE from 'three';

const SKIN = ['#f1c7a0', '#d9a074', '#a86f47', '#7a4a2c', '#f5d4b8'];

function nameTag(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = '600 30px "Barlow Condensed", sans-serif';
  const w = Math.min(250, x.measureText(text).width + 24);
  x.fillStyle = 'rgba(10,20,30,0.55)';
  x.beginPath(); x.roundRect((256 - w) / 2, 10, w, 44, 12); x.fill();
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1);
  s.renderOrder = 10;
  return s;
}

export class PiratesView {
  constructor(scene, match, palette) {
    this.match = match;
    this.views = match.pirates.map(p => {
      const team = palette[p.team];
      const shirt = new THREE.MeshLambertMaterial({ color: team });
      const white = new THREE.MeshLambertMaterial({ color: 0xf3efe6 });
      const trousers = new THREE.MeshLambertMaterial({ color: 0x2f2a3a });
      const skin = new THREE.MeshLambertMaterial({ color: SKIN[p.id % SKIN.length] });
      const dark = new THREE.MeshLambertMaterial({ color: 0x1c1a1f });
      const g = new THREE.Group();
      const body = new THREE.Group();
      g.add(body);
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.75, 0.22), trousers);
      legL.geometry.translate(0, -0.375, 0);
      const legR = legL.clone();
      legL.position.set(-0.13, 0.8, 0); legR.position.set(0.13, 0.8, 0);
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.6, 0.3), (p.id % 2) ? shirt : white);
      torso.position.y = 1.1;
      // stripes on the shirt
      for (let s = 0; s < 3; s++) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.535, 0.07, 0.315), (p.id % 2) ? white : shirt);
        st.position.y = 0.92 + s * 0.17;
        body.add(st);
      }
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.32), dark);
      belt.position.y = 0.83;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.32), skin);
      head.position.y = 1.6;
      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.02), dark);
      eyeL.position.set(-0.08, 1.63, 0.165);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.08;
      body.add(legL, legR, torso, belt, head, eyeL, eyeR);
      if (p.id % 3 === 0) {
        // eye patch
        const patch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.02), dark);
        patch.position.set(0.08, 1.63, 0.17); body.add(patch);
      }
      // hat: a tricorn for captains, bandanas for the crew
      if (p.id % 6 === 0) {
        const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.12, 3), dark);
        hat.position.y = 1.83; hat.rotation.y = Math.PI / 6;
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.18, 6), dark);
        crown.position.y = 1.92;
        body.add(hat, crown);
      } else {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.34), shirt);
        band.position.y = 1.74;
        const knot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.06), shirt);
        knot.position.set(0, 1.68, -0.19); knot.rotation.x = 0.4;
        body.add(band, knot);
      }
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.58, 0.16), skin);
      armL.geometry.translate(0, -0.27, 0);
      const armR = armL.clone();
      armL.position.set(-0.34, 1.36, 0); armR.position.set(0.34, 1.36, 0);
      body.add(armL, armR);
      // hammer for repairs
      const hammer = new THREE.Group();
      const hh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), new THREE.MeshLambertMaterial({ color: 0x7a5232 }));
      const hd = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.1), dark);
      hd.position.y = 0.2;
      hammer.add(hh, hd);
      hammer.position.set(0, -0.55, 0.1); hammer.rotation.x = Math.PI / 2;
      armR.add(hammer);
      body.traverse(o => { if (o.isMesh) o.castShadow = true; });
      const tag = nameTag(p.name, p.team === 'blue' ? '#8fc0ff' : (palette.red.getHexString() === 'f08a1c' ? '#ffc07a' : '#ff9a90'));
      tag.position.y = 2.25;
      g.add(tag);
      scene.add(g);
      return { g, body, legL, legR, armL, armR, hammer, tag };
    });
  }

  update(t, localId, camPos) {
    const m = this.match;
    for (const p of m.pirates) {
      const v = this.views[p.id];
      const show = p.alive && p.id !== localId;
      v.g.visible = show;
      if (!show) continue;
      const s = p.ship;
      const wp = s.toWorld(p.pos);
      v.g.position.copy(wp);
      v.g.quaternion.copy(s.quat);
      v.body.rotation.y = p.yaw;
      const sw = Math.sin(p.walkPhase) * 0.6 * Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 3);
      v.legL.rotation.x = sw; v.legR.rotation.x = -sw;
      v.armL.rotation.x = -sw * 0.8;
      if (p.repairTarget >= 0) {
        v.armR.rotation.x = -1.6 + Math.abs(Math.sin(t * 10)) * 1.2;
        v.hammer.visible = true;
      } else if (p.manning) {
        v.armR.rotation.x = -0.9; v.armL.rotation.x = -0.9; v.hammer.visible = false;
      } else {
        v.armR.rotation.x = sw * 0.8; v.hammer.visible = false;
      }
      const d = camPos.distanceTo(wp);
      v.tag.visible = d < 45;
      const sc = THREE.MathUtils.clamp(d / 14, 0.7, 2.2);
      v.tag.scale.set(1.6 * sc, 0.4 * sc, 1);
    }
  }
}
