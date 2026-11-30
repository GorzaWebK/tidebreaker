// The sea surface. The same waves drive the water shader and the ships' bobbing,
// so what you see is what the physics uses.
export const WAVES = [
  // direction x, direction z, wavelength, amplitude, speed
  [1.0, 0.3, 26, 0.22, 1.1],
  [-0.4, 1.0, 15, 0.12, 1.5],
  [0.7, -0.7, 9, 0.05, 2.1],
];
export function waveHeight(x, z, t) {
  let h = 0;
  for (const [dx, dz, L, A, S] of WAVES) {
    const len = Math.hypot(dx, dz);
    const k = (Math.PI * 2) / L;
    h += A * Math.sin(k * (x * dx / len + z * dz / len) + t * S);
  }
  return h;
}
// GLSL version (same numbers)
export const WAVE_GLSL = `
float waveH(vec2 p, float t) {
  float h = 0.0;
  ${WAVES.map(([dx, dz, L, A, S]) => {
    const len = Math.hypot(dx, dz);
    return `h += ${A.toFixed(4)} * sin(${(Math.PI * 2 / L).toFixed(5)} * dot(p, vec2(${(dx / len).toFixed(5)}, ${(dz / len).toFixed(5)})) + t * ${S.toFixed(3)});`;
  }).join('\n  ')}
  return h;
}`;
