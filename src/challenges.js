// Daily and weekly challenges, and your pirate's level.
// Three daily challenges a day (the same three for everyone on that date) and one harder weekly one.
// Progress adds up over every match you play that day or week; finishing one pays bonus doubloons.

const DAILY = [
  { id: 'ko10', text: 'Get 10 knockouts', goal: 10, stat: 'knockouts' },
  { id: 'patch30', text: 'Patch 30 holes or cracks', goal: 30, stat: 'planks' },
  { id: 'keg1', text: 'Light a keg that goes off', goal: 1, stat: 'kegs' },
  { id: 'nest1', text: "Knock someone out from the crow's nest with the musket", goal: 1, stat: 'nestKOs' },
  { id: 'clean1', text: 'Win without your crew losing a respawn platform', goal: 1, stat: 'cleanWin' },
  { id: 'blocks80', text: 'Smash 80 blocks', goal: 80, stat: 'blocks' },
  { id: 'win1', text: 'Win a game', goal: 1, stat: 'win' },
  { id: 'slash3', text: 'Knock out 3 pirates with the cutlass', goal: 3, stat: 'slashKOs' },
  { id: 'zip3', text: 'Zip across a rope 3 times', goal: 3, stat: 'zips' },
  { id: 'hits40', text: 'Land 40 hits', goal: 40, stat: 'hits' },
];
const WEEKLY = [
  { id: 'wko50', text: 'Get 50 knockouts this week', goal: 50, stat: 'knockouts' },
  { id: 'wwin5', text: 'Win 5 games this week', goal: 5, stat: 'win' },
  { id: 'wnest5', text: "5 crow's nest musket knockouts this week", goal: 5, stat: 'nestKOs' },
  { id: 'wpatch150', text: 'Patch 150 holes or cracks this week', goal: 150, stat: 'planks' },
  { id: 'wkeg5', text: 'Blow up 5 kegs this week', goal: 5, stat: 'kegs' },
];
export const DAILY_PAY = 150, WEEKLY_PAY = 600, LEVEL_PAY = 100;

const pad = n => String(n).padStart(2, '0');
export function dayKey(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function weekKey(d = new Date()) {
  // ISO week: the week with Thursday in it belongs to that Thursday's year
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear(), w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${pad(w)}`;
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
function pick(pool, key, n) {
  const order = pool.map((c, i) => [hash(key + c.id), i]).sort((a, b) => a[0] - b[0]);
  return order.slice(0, n).map(([, i]) => pool[i]);
}
const find = id => DAILY.find(c => c.id === id) || WEEKLY.find(c => c.id === id);

// make sure the account has today's and this week's challenges (a new day or week starts fresh)
export function refresh(a, now = new Date()) {
  const day = dayKey(now), week = weekKey(now);
  a.chal ||= {};
  if (a.chal.day !== day) a.chal = { ...a.chal, day, daily: pick(DAILY, day, 3).map(c => ({ id: c.id, prog: 0, done: false })) };
  if (a.chal.week !== week) a.chal = { ...a.chal, week, weekly: { id: pick(WEEKLY, week, 1)[0].id, prog: 0, done: false } };
  return a.chal;
}
export function list(a) {
  const ch = refresh(a);
  return [...ch.daily.map(c => ({ ...find(c.id), ...c, weekly: false })), { ...find(ch.weekly.id), ...ch.weekly, weekly: true }];
}

// add one match's stats; returns the challenges finished by this match and the doubloons they pay
export function addMatch(a, stats) {
  const ch = refresh(a), done = [];
  for (const c of [...ch.daily, ch.weekly]) {
    if (c.done) continue;
    const def = find(c.id);
    c.prog = Math.min(def.goal, c.prog + (stats[def.stat] || 0));
    if (c.prog >= def.goal) { c.done = true; done.push({ ...def, pay: ch.weekly === c ? WEEKLY_PAY : DAILY_PAY }); }
  }
  return done;
}

// levels: each one takes a bit more than the last (400 xp for level 2, then +100 each time)
export function levelOf(xp = 0) {
  let level = 1, need = 400, left = xp;
  while (left >= need) { left -= need; level++; need = 400 + 100 * (level - 1); }
  return { level, into: left, need };
}
