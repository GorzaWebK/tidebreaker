// Small painted textures made in code, so the game makes no outside requests.
import * as THREE from 'three';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// Light grey planks with seams, grain and nails. Block colours tint it.
export function plankTexture() {
  const [c, x] = canvas(64, 64);
  const r = rnd(7);
  x.fillStyle = '#e6e6e6'; x.fillRect(0, 0, 64, 64);
  // two planks per block face
  for (let p = 0; p < 2; p++) {
    const y0 = p * 32;
    x.fillStyle = p ? '#dcdcdc' : '#ececec';
    x.fillRect(0, y0, 64, 32);
    for (let g = 0; g < 9; g++) {
      x.strokeStyle = `rgba(90,90,90,${0.08 + r() * 0.12})`;
      x.lineWidth = 1;
      x.beginPath();
      const gy = y0 + 3 + r() * 26;
      x.moveTo(0, gy);
      for (let gx = 0; gx <= 64; gx += 8) x.lineTo(gx, gy + Math.sin(gx * 0.2 + g) * 1.2);
      x.stroke();
    }
    // a knot
    if (r() < 0.7) { x.fillStyle = 'rgba(80,80,80,0.25)'; x.beginPath(); x.ellipse(10 + r() * 44, y0 + 16, 3.5, 2, 0, 0, 7); x.fill(); }
    // seam
    x.fillStyle = 'rgba(40,40,40,0.55)'; x.fillRect(0, y0, 64, 2);
    // nails
    x.fillStyle = 'rgba(30,30,30,0.6)';
    x.fillRect(4, y0 + 7, 2, 2); x.fillRect(4, y0 + 23, 2, 2);
    x.fillRect(58, y0 + 7, 2, 2); x.fillRect(58, y0 + 23, 2, 2);
  }
  x.fillStyle = 'rgba(40,40,40,0.35)'; x.fillRect(0, 0, 2, 64); x.fillRect(62, 0, 2, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Canvas for sails: off-white cloth with stitched panels.
export function sailTexture() {
  const [c, x] = canvas(128, 128);
  x.fillStyle = '#f4ecda'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 6; i++) {
    x.fillStyle = i % 2 ? 'rgba(160,140,100,0.08)' : 'rgba(255,255,255,0.08)';
    x.fillRect(i * 21.3, 0, 21.3, 128);
    x.strokeStyle = 'rgba(120,100,70,0.35)'; x.setLineDash([3, 3]);
    x.beginPath(); x.moveTo(i * 21.3, 0); x.lineTo(i * 21.3, 128); x.stroke();
  }
  x.setLineDash([]);
  x.strokeStyle = 'rgba(110,90,60,0.5)'; x.lineWidth = 4; x.strokeRect(2, 2, 124, 124);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A flag with a simple skull-free emblem (crossed anchors) in white on the team colour.
export function flagTexture(color) {
  const [c, x] = canvas(128, 80);
  x.fillStyle = '#' + color.getHexString(); x.fillRect(0, 0, 128, 80);
  x.strokeStyle = '#ffffff'; x.lineWidth = 6; x.lineCap = 'round';
  for (const s of [-1, 1]) {
    x.save(); x.translate(64, 40); x.rotate(s * 0.6);
    x.beginPath(); x.moveTo(0, -24); x.lineTo(0, 22); x.stroke();
    x.beginPath(); x.arc(0, 10, 14, 0.2, Math.PI - 0.2); x.stroke();
    x.beginPath(); x.moveTo(-8, -16); x.lineTo(8, -16); x.stroke();
    x.restore();
  }
  x.fillStyle = '#ffffff'; x.beginPath(); x.arc(64, 40, 6, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Cracks for damaged blocks: red channel = light cracks, green = heavy cracks.
export function crackTexture() {
  const [c, x] = canvas(64, 64);
  x.fillStyle = '#000'; x.fillRect(0, 0, 64, 64);
  const crack = (color, n, seed, width) => {
    const r = rnd(seed);
    x.strokeStyle = color; x.lineWidth = width; x.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      let px = 8 + r() * 48, py = 8 + r() * 48;
      x.beginPath(); x.moveTo(px, py);
      const a0 = r() * Math.PI * 2;
      for (let s = 0; s < 5; s++) {
        const a = a0 + (r() - 0.5) * 1.6;
        px += Math.cos(a) * (5 + r() * 7); py += Math.sin(a) * (5 + r() * 7);
        x.lineTo(px, py);
        if (r() < 0.35) { x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 12, py + (r() - 0.5) * 12); x.moveTo(px, py); }
      }
      x.stroke();
    }
  };
  x.globalCompositeOperation = 'lighter';
  crack('#ff0000', 3, 11, 2);
  crack('#00ff00', 7, 23, 2.6);
  crack('#ff0000', 0, 1, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
