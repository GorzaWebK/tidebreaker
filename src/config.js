// Tidebreaker tuning. Everything that changes how the game plays lives here.

export const CELL = 0.5;            // size of one ship block in metres
export const NX = 44;               // blocks along the ship (22 m)
export const NZ = 16;               // blocks across the ship (8 m)
export const NY = 11;               // blocks high
export const DECK_J = 6;            // main deck layer (top surface at 3.5 m above the keel)
export const QUARTER_I = 9;         // the raised quarterdeck covers blocks 0..QUARTER_I-1 (the stern)
export const FORE_I = 38;           // the raised forecastle covers blocks FORE_I..NX-1 (the bow)

export const SHIP_BASE_Y = -1.3;    // world height of the keel when the ship is dry
export const SHIP_GAP = 34;         // distance between the two ships' centre lines (m)

export const CANNON_I = [12, 17, 22, 27, 32];  // cannon positions along the enemy-facing side
export const CANNON_SPEED = 34;     // muzzle speed (m/s)
export const GRAVITY_BALL = 12;
export const RELOAD = 4.5;          // seconds between shots for one cannon
export const YAW_LIMIT = 0.7;       // radians either side of straight out
export const PITCH_MIN = -0.14, PITCH_MAX = 0.5;
export const CANNON_HP = 3;
export const CANNON_REBUILD = 4.0;  // seconds of hammering to rebuild a broken cannon

export const BLAST_HARD = 0.8;      // blocks this close to an impact take 2 damage
export const BLAST_SOFT = 1.3;      // blocks this close take 1 damage
export const BLAST_PUSH = 2.6;      // pirates this close get knocked back
export const BLAST_PUSH_SPEED = 10;

export const CREW = 6;              // pirates per team
export const PIRATE_R = 0.3, PIRATE_H = 1.7, EYE = 1.55;
export const WALK = 4.4, JUMP = 5.6, GRAVITY = 18;
export const RESPAWN = 5;
export const REPAIR_TIME = 0.9;     // seconds to put one block back
export const REPAIR_REACH = 3.6;

export const LEAK_RATE = 0.00014;  // water per second for each hole at the waterline
export const PUMP_RATE = 0.004;     // a sound hull slowly pumps itself out
export const SINK_AT = 1;           // water level at which the ship goes down
export const SINK_LOWER = 0.9;      // the ship settles this far (m) as it fills with water
export const MATCH_TIME = 8 * 60;

export const TEAMS = ['blue', 'red'];
export const TEAM_NAME = { blue: 'Blue', red: 'Red' };

export const DIFFICULTY = {
  easy:   { aimErr: 0.09, aimSpeed: 0.9, think: 1.4, targetCrew: 0.15 },
  normal: { aimErr: 0.05, aimSpeed: 1.4, think: 0.8, targetCrew: 0.3 },
  hard:   { aimErr: 0.028, aimSpeed: 2.1, think: 0.4, targetCrew: 0.45 },
};
