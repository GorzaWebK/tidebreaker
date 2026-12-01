// All sound is made in code with the Web Audio API: booms, cracks, splashes, waves and a shanty.
export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = 0.8; this.musicVol = 0.35; this.muted = false;
    this.listener = { x: 0, y: 0, z: 0, yaw: 0 };
  }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.sfx = this.ctx.createGain(); this.sfx.connect(this.master);
    this.music = this.ctx.createGain(); this.music.connect(this.master);
    this.applyVolume();
    // white noise buffer reused by every noisy sound
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startWaves();
  }
  applyVolume() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : this.vol;
    this.music.gain.value = this.musicVol * 0.5;
  }
  setListener(x, y, z, yaw) { Object.assign(this.listener, { x, y, z, yaw }); }

  // a gain + stereo pan for a sound at a world position
  spatial(pos, base = 1) {
    const c = this.ctx;
    const g = c.createGain();
    let vol = base, pan = 0;
    if (pos) {
      const dx = pos.x - this.listener.x, dz = pos.z - this.listener.z, dy = pos.y - this.listener.y;
      const d = Math.hypot(dx, dy, dz);
      vol = base / (1 + d * d / 220);
      // right is -x at yaw 0 (looking +z)
      const s = Math.sin(this.listener.yaw), co = Math.cos(this.listener.yaw);
      const right = -(dx * co) + dz * s;
      pan = Math.max(-1, Math.min(1, right / (Math.abs(right) + 6)));
    }
    g.gain.value = vol;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    if (p) { p.pan.value = pan; g.connect(p); p.connect(this.sfx); } else g.connect(this.sfx);
    return g;
  }
  noiseSrc() { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopStart = Math.random(); return s; }

  boom(pos) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const out = this.spatial(pos, 1.3);
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.5);
    const og = c.createGain(); og.gain.setValueAtTime(1.2, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.8);
    const n = this.noiseSrc();
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(200, t + 0.9);
    const ng = c.createGain(); ng.gain.setValueAtTime(0.9, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    n.connect(f); f.connect(ng); ng.connect(out); n.start(t); n.stop(t + 1.2);
  }
  crack(pos, big = true) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const out = this.spatial(pos, big ? 1.1 : 0.5);
    for (let k = 0; k < (big ? 4 : 2); k++) {
      const n = this.noiseSrc();
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 1600; f.Q.value = 3;
      const g = c.createGain(); const s = t + k * 0.035 + Math.random() * 0.02;
      g.gain.setValueAtTime(0, t); g.gain.setValueAtTime(0.8, s); g.gain.exponentialRampToValueAtTime(0.001, s + 0.12);
      n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(s + 0.15);
    }
    const o = c.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.25);
    const og = c.createGain(); og.gain.setValueAtTime(0.7, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.35);
  }
  gun(pos, kind) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const out = this.spatial(pos, kind === 'musket' ? 0.9 : kind === 'blunderbuss' ? 1.0 : 0.7);
    const n = this.noiseSrc();
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = kind === 'blunderbuss' ? 900 : 1600; f.Q.value = 0.8;
    const g = c.createGain(); g.gain.setValueAtTime(1.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'blunderbuss' ? 0.45 : 0.25));
    n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + 0.5);
    const o = c.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(kind === 'flintlock' ? 260 : 180, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.12);
    const og = c.createGain(); og.gain.setValueAtTime(0.4, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.2);
  }
  thud(pos) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, out = this.spatial(pos, 0.6);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(80, t + 0.12);
    const g = c.createGain(); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.2);
  }
  hiss(pos, dur = 0.6) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, out = this.spatial(pos, 0.5);
    const n = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3000;
    const g = c.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.linearRampToValueAtTime(0.001, t + dur);
    n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + dur + 0.05);
  }
  bigBoom(pos) { this.boom(pos); this.boom(pos); this.crack(pos, true); }
  // steady rain on the sea and the decks, 0 to 1
  setRain(amount) {
    if (!this.ctx) return;
    if (!this.rainNode) {
      const c = this.ctx, n = this.noiseSrc(), f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 900;
      const g = c.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(this.sfx); n.start();
      this.rainNode = g;
    }
    this.rainNode.gain.setTargetAtTime(amount * 0.16, this.ctx.currentTime, 0.4);
  }
  // a shark snapping its jaws
  chomp(pos) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, out = this.spatial(pos, 0.9);
    for (const dt of [0, 0.12]) {
      const n = this.noiseSrc(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
      const g = c.createGain(); g.gain.setValueAtTime(0.9, t + dt); g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.09);
      n.connect(f); f.connect(g); g.connect(out); n.start(t + dt); n.stop(t + dt + 0.1);
    }
  }
  // iron being hit: a short ringing clang
  clang(pos) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, out = this.spatial(pos, 0.55);
    for (const [f, d] of [[620, 0.35], [1310, 0.22], [2030, 0.12]]) {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f * (0.97 + Math.random() * 0.06);
      const g = c.createGain(); g.gain.setValueAtTime(0.28, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02);
    }
  }
  // a footstep: 'deck' is hollow planking, 'hold' a dull thump down below, 'stairs' a creaky step
  step(pos, kind = 'deck', vol = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, out = this.spatial(pos, 0.35 * vol);
    const o = c.createOscillator(); o.type = 'sine';
    const f0 = kind === 'hold' ? 95 : kind === 'stairs' ? 180 : 140;
    o.frequency.setValueAtTime(f0 * (0.92 + Math.random() * 0.16), t); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.08);
    const g = c.createGain(); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'hold' ? 0.14 : 0.1));
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.16);
    const n = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = kind === 'hold' ? 500 : 1400; f.Q.value = 1.2;
    const g2 = c.createGain(); g2.gain.setValueAtTime(kind === 'hold' ? 0.12 : 0.22, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(f); f.connect(g2); g2.connect(out); n.start(t); n.stop(t + 0.06);
    if (kind === 'stairs' && Math.random() < 0.5) {   // the odd creak
      const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.setValueAtTime(260 + Math.random() * 120, t + 0.03); o2.frequency.linearRampToValueAtTime(200, t + 0.18);
      const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 700;
      const g3 = c.createGain(); g3.gain.setValueAtTime(0.0, t); g3.gain.linearRampToValueAtTime(0.08, t + 0.05); g3.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o2.connect(f2); f2.connect(g3); g3.connect(out); o2.start(t + 0.03); o2.stop(t + 0.22);
    }
  }
  // a blade or rope cutting the air
  whoosh(pos) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, out = this.spatial(pos, 0.5);
    const n = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.18);
    const g = c.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + 0.25);
  }
  // a rope going taut, or snapping when it's cut
  twang(pos, snap = false) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, out = this.spatial(pos, 0.6);
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(snap ? 340 : 160, t); o.frequency.exponentialRampToValueAtTime(snap ? 60 : 120, t + (snap ? 0.25 : 0.4));
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const g = c.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + (snap ? 0.3 : 0.45));
    o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + 0.5);
  }

  splash(pos, big) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const out = this.spatial(pos, big ? 0.8 : 0.3);
    const n = this.noiseSrc();
    const f = c.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(big ? 3000 : 4000, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.7);
    const g = c.createGain(); g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + (big ? 0.9 : 0.4));
    n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + 1);
  }
  knock(pos) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const out = this.spatial(pos, 0.5);
    const o = c.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(420 + Math.random() * 80, t);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.06);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
    const g = c.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + 0.1);
  }
  sparkle(pos) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const out = this.spatial(pos, 0.5);
    [1320, 1760, 2093, 2637].forEach((fr, k) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = fr;
      const g = c.createGain(); const s = t + k * 0.05;
      g.gain.setValueAtTime(0, t); g.gain.setValueAtTime(0.25, s); g.gain.exponentialRampToValueAtTime(0.001, s + 0.35);
      o.connect(g); g.connect(out); o.start(t); o.stop(s + 0.4);
    });
  }
  bell(times = 1) {
    if (!this.ctx) return;
    const c = this.ctx;
    for (let k = 0; k < times; k++) {
      const t = c.currentTime + k * 0.45;
      for (const [m, a] of [[1, 0.5], [2.76, 0.2], [5.4, 0.1]]) {
        const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 660 * m;
        const g = c.createGain(); g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
        o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 1.7);
      }
    }
  }
  // a short wooden 'tock' plus a bright ping: your cannonball landed on someone else's ship
  hitConfirm() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    for (const [f, a, d] of [[1320, 0.12, 0.25], [1980, 0.06, 0.18]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = c.createGain(); g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + d + 0.02);
    }
  }
  click() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 900;
    const g = c.createGain(); g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.06);
  }

  startWaves() {
    const c = this.ctx;
    const n = this.noiseSrc();
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const g = c.createGain(); g.gain.value = 0.12;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.13;
    const lg = c.createGain(); lg.gain.value = 0.07;
    lfo.connect(lg); lg.connect(g.gain);
    n.connect(f); f.connect(g); g.connect(this.sfx);
    n.start(); lfo.start();
  }

  // a jolly little shanty in D minor, made of plucked and squeezebox-ish notes
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    const c = this.ctx;
    const bpm = 112, beat = 60 / bpm;
    const N = { D3: 146.8, A2: 110, F3: 174.6, C3: 130.8, G3: 196, A3: 220, Bb3: 233.1, C4: 261.6, D4: 293.7, E4: 329.6, F4: 349.2, G4: 392, A4: 440 };
    const melody = [
      ['D4', 1], ['D4', 0.5], ['E4', 0.5], ['F4', 1], ['D4', 1], ['A4', 1.5], ['G4', 0.5], ['F4', 1], ['E4', 1],
      ['C4', 1], ['C4', 0.5], ['D4', 0.5], ['E4', 1], ['C4', 1], ['G4', 1.5], ['F4', 0.5], ['E4', 1], ['D4', 1],
      ['D4', 1], ['D4', 0.5], ['E4', 0.5], ['F4', 1], ['G4', 1], ['A4', 1], ['A4', 1], ['G4', 1], ['F4', 1],
      ['E4', 1], ['C4', 1], ['E4', 1], ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 2],
    ];
    const bass = ['D3', 'A2', 'D3', 'A2', 'C3', 'G3', 'C3', 'A2', 'D3', 'A2', 'F3', 'C3', 'A2', 'C3', 'D3', 'D3'];
    let next = c.currentTime + 0.2;
    const loopLen = melody.reduce((a, [, d]) => a + d, 0) * beat;
    const schedule = () => {
      if (!this.musicOn) return;
      while (next < c.currentTime + 1.5) {
        let t = next;
        for (const [note, d] of melody) { this.note(N[note], t, d * beat * 0.92, 'sawtooth', 0.07); t += d * beat; }
        bass.forEach((b, i) => { this.note(N[b] / 2, next + i * 2 * beat, beat * 0.8, 'triangle', 0.16); this.note(N[b], next + i * 2 * beat + beat, beat * 0.5, 'triangle', 0.08); });
        next += loopLen;
      }
      this.musicTimer = setTimeout(schedule, 500);
    };
    schedule();
  }
  stopMusic() { this.musicOn = false; clearTimeout(this.musicTimer); }
  note(freq, t, dur, type, vol) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1600;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.setValueAtTime(vol * 0.8, t + dur * 0.6); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f); f.connect(g); g.connect(this.music);
    o.start(t); o.stop(t + dur + 0.05);
  }
}
