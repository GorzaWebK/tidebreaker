// Sky, sun, sea and a few islands on the horizon.
import * as THREE from 'three';
import { WAVE_GLSL } from '../waves.js';

export function createScene(quality) {
  const renderer = new THREE.WebGLRenderer({ antialias: quality !== 'low', powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 2 : quality === 'low' ? 0.6 : 1.25));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = quality !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const SKY_TOP = new THREE.Color('#3a86d4'), SKY_HORIZON = new THREE.Color('#d6ecf5');
  const SEA_FAR = new THREE.Color('#5b9fc0');
  scene.fog = new THREE.Fog(SEA_FAR, 90, 330);
  scene.background = SKY_HORIZON;

  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 900);

  // sky dome with a soft sun
  const sunDir = new THREE.Vector3(-0.45, 0.55, -0.7).normalize();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(800, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: SKY_TOP.clone() }, horizon: { value: SKY_HORIZON.clone() }, sun: { value: sunDir }, sunAmt: { value: 1 }, stars: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sun; uniform float sunAmt; uniform float stars; varying vec3 vDir;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        void main(){
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 c = mix(horizon, top, pow(h, 0.55));
          float s = max(dot(normalize(vDir), sun), 0.0);
          c += vec3(1.0,0.9,0.7) * (pow(s, 900.0) * 3.0 + pow(s, 12.0) * 0.25) * sunAmt;
          // at night: a pale moon opposite the old sun, and stars
          float mo = max(dot(normalize(vDir), normalize(vec3(-sun.x, sun.y, -sun.z))), 0.0);
          c += vec3(0.8, 0.85, 1.0) * (pow(mo, 1400.0) * 2.0 + pow(mo, 30.0) * 0.08) * stars;
          vec3 cell = floor(normalize(vDir) * 260.0);
          c += vec3(step(0.9965, hash(cell)) * stars * h);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  scene.add(sky);

  // a few puffy low-poly clouds
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, fog: false });
  for (let n = 0; n < 16; n++) {
    const g = new THREE.Group();
    const parts = 3 + (n % 3);
    for (let p = 0; p < parts; p++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(8 + Math.random() * 7, 0), cloudMat);
      m.position.set(p * 10 - parts * 5, Math.random() * 4, Math.random() * 6);
      m.scale.y = 0.55;
      g.add(m);
    }
    const a = (n / 16) * Math.PI * 2 + Math.random() * 0.3;
    g.position.set(Math.cos(a) * 380, 70 + Math.random() * 50, Math.sin(a) * 380);
    g.lookAt(0, g.position.y, 0);
    scene.add(g);
  }

  // light
  const hemi = new THREE.HemisphereLight(0xdcefff, 0x2c5a6e, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.copy(sunDir).multiplyScalar(60);
  sun.castShadow = renderer.shadowMap.enabled;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 160;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // the sea
  const seg = quality === 'low' ? 120 : quality === 'high' ? 260 : 190;
  const waterGeo = new THREE.PlaneGeometry(520, 520, seg, seg);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      time: { value: 0 }, sun: { value: sunDir },
      deep: { value: new THREE.Color('#063f63') }, shallow: { value: new THREE.Color('#1a7f99') },
      skyc: { value: new THREE.Color('#8fc4dc') }, sunAmt: { value: 1 },
    }]),
    vertexShader: `
      uniform float time; varying vec3 vWorld; varying float vH;
      #include <fog_pars_vertex>
      ${WAVE_GLSL}
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float h = waveH(wp.xz, time);
        wp.y += h; vH = h; vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 sun; uniform vec3 deep; uniform vec3 shallow; uniform vec3 skyc; uniform float time; uniform float sunAmt;
      varying vec3 vWorld; varying float vH;
      #include <fog_pars_fragment>
      void main(){
        vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        if (n.y < 0.0) n = -n;
        // small ripples on top of the big waves
        vec2 q = vWorld.xz;
        float rip = clamp(1.0 - length(cameraPosition - vWorld) / 45.0, 0.0, 1.0);
        n.x += rip * (0.06 * sin(q.x * 2.3 + time * 2.1) + 0.04 * sin(q.y * 3.1 - time * 1.7 + q.x));
        n.z += rip * (0.06 * sin(q.y * 2.7 - time * 1.9) + 0.04 * sin(q.x * 3.7 + time * 2.4));
        n = normalize(n);
        vec3 v = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        float diff = max(dot(n, sun), 0.0);
        vec3 c = mix(deep, shallow, clamp(vH * 1.2 + 0.4, 0.0, 1.0)) * (0.6 + 0.5 * diff * sunAmt);
        c = mix(c, skyc, fres * 0.6);
        vec3 r = reflect(-sun, n);
        float spec = pow(max(dot(r, v), 0.0), 90.0);
        c += vec3(1.0, 0.95, 0.82) * spec * 1.2 * sunAmt;
        // foam only on the tallest crests
        float foam = smoothstep(0.42, 0.56, vH + 0.07 * sin(q.x * 1.7 + time) * sin(q.y * 1.3 - time));
        c = mix(c, vec3(0.9, 0.96, 1.0) * (0.25 + 0.75 * sunAmt), foam * 0.55);
        // see a little way into the water near you, opaque at a distance and at low angles
        float dist = length(cameraPosition - vWorld);
        float alpha = mix(0.72, 1.0, clamp(fres * 1.6 + foam + dist / 70.0, 0.0, 1.0));
        gl_FragColor = vec4(c, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  waterMat.transparent = true;
  waterMat.depthWrite = true;
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.frustumCulled = false;
  scene.add(water);

  // deep water underneath, so the see-through sea shows blue depths and not sky
  const depths = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: 0x053049 }));
  depths.rotation.x = -Math.PI / 2; depths.position.y = -9;
  scene.add(depths);

  // islands on the horizon so the sea isn't empty
  const rock = new THREE.MeshLambertMaterial({ color: 0x8a7b62, flatShading: true });
  const sand = new THREE.MeshLambertMaterial({ color: 0xe8d39a, flatShading: true });
  const leaf = new THREE.MeshLambertMaterial({ color: 0x3f9a4f, flatShading: true });
  const trunk = new THREE.MeshLambertMaterial({ color: 0x7a5232, flatShading: true });
  const isl = [[-120, -95, 1.2], [140, -70, 0.9], [-90, 130, 1.0], [110, 120, 1.4], [0, -190, 1.6], [-200, 10, 1.1], [210, 20, 0.8]];
  for (const [x, z, s] of isl) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(14, 18, 3, 9), sand);
    base.position.y = -0.6;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(11, 13, 7), rock);
    hill.position.set(2, 5, -1);
    g.add(base, hill);
    for (let t = 0; t < 4; t++) {
      const palm = new THREE.Group();
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 7, 5), trunk);
      tr.position.y = 3.5; tr.rotation.z = 0.15;
      const top = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.6, 6), leaf);
      top.position.set(0.5, 7.2, 0);
      palm.add(tr, top);
      const a = t * 1.7 + x;
      palm.position.set(Math.cos(a) * 9, 0.8, Math.sin(a) * 9);
      g.add(palm);
    }
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    g.rotation.y = x * 0.1;
    scene.add(g);
  }

  // ---------- weather and night ----------
  const skyU = sky.material.uniforms;
  const LOOKS = {
    clear: { top: '#3a86d4', horizon: '#d6ecf5', fog: '#5b9fc0', near: 90, far: 330, sun: 1, hemi: 1, deep: '#063f63', shallow: '#1a7f99', skyc: '#8fc4dc', cloud: '#ffffff' },
    fog:   { top: '#9aa8b0', horizon: '#c3ccd0', fog: '#b4bec3', near: 4, far: 48, sun: 0.4, hemi: 0.9, deep: '#24465a', shallow: '#3d6e80', skyc: '#b4bec3', cloud: '#c9d0d3' },
    rain:  { top: '#4f5d6b', horizon: '#8a96a0', fog: '#76838d', near: 20, far: 130, sun: 0.4, hemi: 0.75, deep: '#0c3449', shallow: '#22596b', skyc: '#76838d', cloud: '#6b747b' },
    night: { top: '#03081a', horizon: '#14203a', fog: '#0b1424', near: 35, far: 190, sun: 0.12, hemi: 0.22, deep: '#02121f', shallow: '#082a3a', skyc: '#14203a', cloud: '#1c2436' },
  };
  for (const L of Object.values(LOOKS)) for (const k in L) if (typeof L[k] === 'string') L[k] = new THREE.Color(L[k]);
  const mixLook = (a, b, t) => { const o = {}; for (const k in a) o[k] = typeof a[k] === 'number' ? a[k] + (b[k] - a[k]) * t : a[k].clone().lerp(b[k], t); return o; };
  let brightness = 1;
  // rain: streaks that fall around the camera
  const DROPS = quality === 'low' ? 500 : 1400;
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(DROPS * 6);
  for (let n = 0; n < DROPS; n++) { const x = (Math.random() - 0.5) * 50, y = Math.random() * 30, z = (Math.random() - 0.5) * 50; rainPos.set([x, y, z, x + 0.05, y - 0.7, z], n * 6); }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xaab8c4, transparent: true, opacity: 0, fog: false }));
  rain.frustumCulled = false; rain.visible = false; scene.add(rain);
  let atmos = { night: 0 };
  function setAtmosphere(weather, night, t, focus, dt) {
    const a = weather ? weather.amount : 0, kind = weather ? weather.kind : 'clear';
    let L = kind === 'clear' ? LOOKS.clear : mixLook(LOOKS.clear, LOOKS[kind], a);
    if (night > 0) L = mixLook(L, LOOKS.night, night * (kind === 'fog' ? 0.8 : 1));
    skyU.top.value.copy(L.top); skyU.horizon.value.copy(L.horizon);
    skyU.sunAmt.value = L.sun * (1 - night); skyU.stars.value = night * (1 - a * 0.9);
    scene.fog.color.copy(L.fog); scene.fog.near = L.near; scene.fog.far = L.far;
    scene.background = L.horizon;
    sun.intensity = 2.4 * L.sun; sun.color.setHex(0xfff1d6).lerp(new THREE.Color(0x9fb5ff), night);
    hemi.intensity = 1.25 * (0.85 + 0.15 * brightness) * L.hemi;
    waterMat.uniforms.sunAmt.value = L.sun * (1 - night * 0.85);
    waterMat.uniforms.deep.value.copy(L.deep); waterMat.uniforms.shallow.value.copy(L.shallow); waterMat.uniforms.skyc.value.copy(L.skyc);
    cloudMat.color.copy(L.cloud);
    const r = kind === 'rain' ? a : 0;
    rain.visible = r > 0.02; rain.material.opacity = 0.55 * r;
    if (rain.visible) {
      rain.position.set(focus.x, 0, focus.z);
      const p = rainGeo.attributes.position.array, fall = 22 * (dt || 0.016);
      for (let n = 0; n < DROPS; n++) { let y = p[n * 6 + 1] - fall; if (y < -1) y += 31; p[n * 6 + 1] = y; p[n * 6 + 4] = y - 0.7; }
      rainGeo.attributes.position.needsUpdate = true;
    }
    atmos = { night, rain: r, fog: kind === 'fog' ? a : 0 };
  }

  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  // graphics level and brightness, changeable mid-game
  const pixelRatio = q => Math.min(window.devicePixelRatio, q === 'high' ? 2 : q === 'low' ? 0.6 : 1.25);
  function setQuality(q) {
    renderer.setPixelRatio(pixelRatio(q));
    renderer.setSize(window.innerWidth, window.innerHeight);
    const shadows = q !== 'low';
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows; sun.castShadow = shadows;
      scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
    }
  }
  // 1 = the old look; the default is a little softer on the eyes
  function setBrightness(b) {
    brightness = b;
    renderer.toneMappingExposure = 1.05 * b;
    hemi.intensity = 1.25 * (0.85 + 0.15 * b);
  }

  return {
    renderer, scene, camera, sun, water, setQuality, setBrightness, setAtmosphere, get atmos() { return atmos; },
    update(t, focus) {
      waterMat.uniforms.time.value = t;
      sun.position.copy(focus).addScaledVector(sunDir, 60);
      sun.target.position.copy(focus);
    },
  };
}
