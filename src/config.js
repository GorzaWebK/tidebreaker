// Tidebreaker tuning. Everything that changes how the game plays lives here.

export const CELL = 0.5;            // size of one ship block in metres
export const NY = 12;               // blocks high
export const DECK_J = 6;            // main deck layer: hold floor top 0.5 m, deck top 3.5 m
export const SHIP_BASE_Y = 0.0;     // the flat bottom sits right on the water

// ---- match sizes: ships in a ring, side-on to the middle ----
// nx/nz: ship size in blocks. Smaller ships when there are more of them.
export const LAYOUTS = {
  // dmg / reload / blast: bigger games hit harder, reload faster and blast wider, so they still end
  2: { crew: 6, cannons: 4, nx: 44, nz: 16, radius: 17, dmg: 6.5, reload: 7 },
  4: { crew: 3, cannons: 2, nx: 34, nz: 14, radius: 21, dmg: 10, reload: 5.5, blast: 2.6 },
  6: { crew: 2, cannons: 2, nx: 30, nz: 12, radius: 24, dmg: 11, reload: 4.5, blast: 3.1 },
};

// Mega ships mode: bigger ships with more cannons and crew (2 or 4 ships only)
export const MEGA = {
  2: { crew: 8, cannons: 6, nx: 64, nz: 22, radius: 21, dmg: 6.5, reload: 7 },
  4: { crew: 4, cannons: 4, nx: 50, nz: 20, radius: 27, dmg: 10, reload: 5.5, blast: 2.6 },
};
// game modes. classic: last ship afloat. deathmatch: first crew to the knockout target; ships can't sink and
// respawn platforms can't be smashed. mega: classic with mega ships
export const MODES = ['classic', 'deathmatch', 'mega'];
export const MODE_NAMES = { classic: 'Classic', deathmatch: 'Deathmatch', mega: 'Mega ships' };
export const DM_TARGET = { 2: 35, 4: 22, 6: 18 };     // knockouts a crew needs (a fleet needs half as many again)
export function layoutFor(ships, mode) { return (mode === 'mega' && MEGA[ships]) || LAYOUTS[ships]; }

export const SHIP_COLORS = ['#2f6fe0', '#d8382f', '#2fae4e', '#e6b422', '#8f4fd8', '#ee7a1c'];
export const SHIP_COLORS_CB = ['#2f6fe0', '#f08a1c', '#f2f2f2', '#e6b422', '#8f4fd8', '#1fb5c7'];
export const SHIP_NAMES = ['Blue', 'Red', 'Green', 'Gold', 'Purple', 'Orange'];
// team games (4 or 6 ships): the ring is split in half, neighbours sail together
export const TEAM_NAMES = ['Sea Dogs', 'Storm Crows'];

// ---- cannons ----
export const CANNON_SPEED = 34;
export const GRAVITY_BALL = 12;
export const YAW_LIMIT = 1.2;
export const PITCH_MIN = -0.14, PITCH_MAX = 0.6;
export const BLAST_SOFT = 2.1;      // blocks this close to a cannonball hit take damage (bigger games set their own)
export const BLAST_PUSH = 2.8;      // pirates this close get knocked back
export const BLAST_PUSH_SPEED = 10;
export const GEAR_BLAST = 1.1;      // gear this close to a cannonball impact is hit

export const GEAR_HP = { cannon: 10, pcannon: 20, barrel: 8, rack: 8, platform: 8, mast: 10 };
export const GEAR_HIT = 6;          // gear damage from a direct cannonball hit
// cannon ammo, picked with keys 1-3 while on a cannon
//  round: the usual ball. chain: weak on the hull, but shreds masts and gear. shock: no damage to the ship, flings pirates away
export const AMMO = ['round', 'chain', 'shock'];
export const AMMO_INFO = {
  round: { name: 'Round shot', blockMul: 1, gearMul: 1 },
  chain: { name: 'Chain shot', blockMul: 0.35, gearMul: 2, mastReach: 2.6 },
  shock: { name: 'Shock shot', blockMul: 0, gearMul: 0, push: 5.5, pushSpeed: 17, hurt: 30 },
};

// ---- player cannon ----
export const LAUNCH_SPEED = 25;
export const LAUNCH_COOLDOWN = 20;
export const PC_YAW_LIMIT = 1.3, PC_PITCH_MIN = 0.2, PC_PITCH_MAX = 1.05;

// ---- powder keg ----
export const KEG_FUSE = 7;
export const KEG_DEFUSE = 1;
export const KEG_RADIUS = 3.4;      // blocks this close are blown away
export const KEG_KO_RADIUS = 4.2;   // pirates this close are knocked out
export const KEG_PUSH_RADIUS = 7;

// ---- pirates ----
export const PIRATE_R = 0.3, PIRATE_H = 1.7, EYE = 1.55;
export const WALK = 4.4, JUMP = 5.6, GRAVITY = 18;
// quick chat: ready-made lines only (no typing), so it's safe for everyone
export const CHAT = ['Keg incoming!', 'Need planks!', 'Help!', 'On my way!', 'Boarders on deck!', 'Man the cannons!', 'Nice shot!', 'Thanks!'];
export const WARMUP = 20;                               // seconds of free-for-all fun before a match (nothing counts)
// weather: mostly sunny; now and then fog or rain rolls in for a spell, then clears.
// Night falls if a match goes past NIGHT_AT seconds.
export const WEATHER_FIRST = 70, WEATHER_GAP = [80, 150], WEATHER_LAST = [30, 50], WEATHER_FADE = 7;
export const NIGHT_AT = 480, NIGHT_FADE = 30;           // night falls at 8 minutes, fading in over 30 seconds
export const SPRINT = 1.5, CROUCH_SPEED = 0.5;          // hold Shift to run, C to crouch
export const CROUCH_H = 1.15, CROUCH_EYE = 1.0;          // a crouching pirate's height and eye level
export const RESPAWN = 3;
export const REACH = 1.9;           // how close you need to be to use things

// ---- guns ----
// spread is how wide shots go from the hip; aimSpread is with right-click held; zoom is the field of view when aiming
export const GUNS = {
  musket:      { name: 'Musket',      pellets: 1, spread: 0.03,  aimSpread: 0.002, range: 110, damage: 75, reload: 3.0, zoom: 22, scope: true, blockChance: 1, blockDmg: 3 },   // 2 shots break a hull block
  blunderbuss: { name: 'Blunderbuss', pellets: 7, spread: 0.10,  aimSpread: 0.075, range: 18,  damage: 18, reload: 2.4, zoom: 62, blockChance: 1, blockDmg: 1 },   // 7 pellets: one blast up close breaks a hull block
  flintlock:   { name: 'Flintlock',   pellets: 1, spread: 0.025, aimSpread: 0.01,  range: 40,  damage: 40, reload: 1.6, zoom: 55, blockChance: 1, blockDmg: 2 },   // 3 shots break a hull block
  // not guns, but they sit in the same slots
  cutlass:     { name: 'Cutlass',     melee: true, range: 2.3, damage: 55, reload: 0.55 },     // two slashes knock someone out
  hook:        { name: 'Grappling hook', hook: true, range: 55, reload: 0.8 },
};
// keys 1-4 pick these
export const SLOTS = ['primary', 'secondary', 'cutlass', 'hook'];
export const HOOKS_PER_GAME = 2, ZIP_SPEED = 11, ROPE_CUT_RANGE = 2.4;
// throwable bomb: one per life, G to throw. It sticks where it lands and goes off after its fuse
export const BOMB = { perLife: 1, speed: 13, lift: 3, fuse: 2.2, koRadius: 1.8, pushRadius: 4, blockRadius: 1.7, blockDmg: 6, gearDmg: 5 };

// ---- planks ----
export const PLANK = { len: 1.6, thick: 0.12, wide: 0.5 };
export const PLANK_CARRY = 4, PLANK_GRAB = 2, PLANK_REACH = 3.6;
export const REPAIR_AT = 0.6;       // a block at or below this much health (cracked) can be fixed with one plank
export const REPAIR_TO = 0.8;       // ...which brings it back to this much of its health, not all of it
export const BARREL_STOCK = 10, BARREL_REFILL = 8;   // planks a barrel holds, and seconds to get one back
export const PLANK_WORTH = 3;       // a plank counts as this many blocks of ship health
export const MAX_PLANKS = 160;      // per ship

// ---- winning ----
export const OUT_AT = 0.10;         // a ship at 10% health or less is out
export const SINK_TO = 0.35;        // after nightfall that line creeps up to this by the time limit: battered ships start to sink
export const MATCH_TIME = 10 * 60;

export const DIFFICULTY = {
  // gunErr: how far off a bot's gun aim is (radians, a fresh miss each shot); settle: seconds a bot lines up
  // before its first shot at someone new; pause: extra wait between shots; lag: how slowly its aim follows a
  // moving target (seconds behind)
  easy:   { aimErr: 0.12, aimSpeed: 0.7, think: 1.6, gunErr: 0.15, react: 1.4, raid: 0.3, settle: 1.2, pause: 1.0, lag: 0.45 },
  normal: { aimErr: 0.045, aimSpeed: 1.4, think: 0.8, gunErr: 0.085, react: 0.6, raid: 0.7, settle: 0.8, pause: 0.6, lag: 0.3 },
  hard:   { aimErr: 0.025, aimSpeed: 2.1, think: 0.4, gunErr: 0.05, react: 0.35, raid: 1, settle: 0.5, pause: 0.3, lag: 0.18 },
};

// ---- doubloons ----
export const REWARDS = { played: 20, win: 100, knockout: 10, blockPer: 8, plank: 2, keg: 25 };
