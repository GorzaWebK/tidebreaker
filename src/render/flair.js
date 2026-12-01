// Shop flair: trails (coloured puffs behind you when you fly from the player cannon or ride a zipline)
// and emotes (a short move your pirate does when you press B). Personal only: nothing here changes play.

// each trail is a few colours the puffs pick from
export const TRAIL_COLORS = {
  spray: [0xffffff, 0xd8f2ff, 0xa9dcf5],
  embers: [0xff7a1a, 0xffb23a, 0xd8381c],
  gold: [0xffd24a, 0xffe896, 0xc99a1e],
  rainbow: [0xff4a4a, 0xffa33a, 0xffe64a, 0x5ad65a, 0x4aa8ff, 0xa66bff],
  ghost: [0x7dffb0, 0xb6ffd6, 0x4fd68a],
  ink: [0x3a1f5c, 0x5b2f8a, 0x1a0f2a],
};

export const EMOTE_TIME = 2.2;
export const EMOTE_WORDS = { wave: 'waves', salute: 'salutes', jig: 'dances a hornpipe', laugh: 'laughs', point: 'points and jeers', bow: 'takes a bow' };

// pose a pirate model (from buildPirate) for an emote, t seconds in
export function poseEmote(v, kind, t) {
  const s = Math.sin, k = Math.min(1, t * 5);   // ease into the pose
  v.body.position.y = 0; v.body.rotation.x = 0; v.body.rotation.z = 0;
  v.legL.rotation.x = 0; v.legR.rotation.x = 0; v.armL.rotation.x = 0; v.armR.rotation.x = 0;
  v.armL.rotation.z = 0; v.armR.rotation.z = 0;
  if (kind === 'wave') { v.armR.rotation.x = -2.8 * k; v.armR.rotation.z = s(t * 12) * 0.5; }
  else if (kind === 'salute') { v.armR.rotation.x = -2.5 * k; v.armR.rotation.z = 0.9 * k; v.body.rotation.x = -0.05; }
  else if (kind === 'jig') {
    const b = Math.abs(s(t * 9));
    v.body.position.y = b * 0.12; v.legL.rotation.x = s(t * 9) * 0.9; v.legR.rotation.x = -s(t * 9) * 0.9;
    v.armL.rotation.x = -1.6; v.armR.rotation.x = -1.6; v.armL.rotation.z = -0.6 + s(t * 9) * 0.3; v.armR.rotation.z = 0.6 - s(t * 9) * 0.3;
  }
  else if (kind === 'laugh') { v.body.rotation.x = -0.25 * k + s(t * 18) * 0.05; v.armL.rotation.x = -0.6; v.armR.rotation.x = -0.6; v.body.position.y = Math.abs(s(t * 18)) * 0.04; }
  else if (kind === 'point') { v.armR.rotation.x = -1.6 * k; v.armL.rotation.x = -0.4 + s(t * 14) * 0.25; v.body.rotation.z = s(t * 7) * 0.06; }
  else if (kind === 'bow') { const b = Math.min(1, t * 2.5) * (t > 1.6 ? Math.max(0, 1 - (t - 1.6) * 3) : 1); v.body.rotation.x = 0.7 * b; v.armR.rotation.x = -0.9 * b; v.armL.rotation.x = 0.6 * b; }
}
