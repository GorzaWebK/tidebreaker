// Plays bot-only matches and reports how they end, to tune damage and repair.
// node tools/balance.mjs <ships> <runs> [mode] [teams]
import { Match } from '../src/sim.js';
import { BotDirector } from '../src/bot.js';
const ships = +process.argv[2] || 2, runs = +process.argv[3] || 4, mode = process.argv[4] || 'classic', teams = process.argv[5] === 'teams';
const rows = [];
for (let r = 0; r < runs; r++) {
  const m = new Match({ ships, spectate: true, countdown: 0.1, mode, teams });
  const bots = new BotDirector(m); const dt = 1 / 30; let t = 0;
  while (m.state !== 'over' && t < 11 * 60) { bots.update(dt); m.update(dt); t += dt; }
  rows.push({ time: m.time.toFixed(0), why: m.why, winner: m.winner?.name, hp: m.ships.map(s => (s.health * 100).toFixed(0)).join('/') });
}
const byTime = rows.filter(r => r.why === 'time').length;
console.log(`ships ${ships} mode ${mode}${teams ? ' teams' : ''}: ${runs - byTime}/${runs} ended before the clock, avg ${(rows.reduce((a, r) => a + +r.time, 0) / runs).toFixed(0)}s`);
for (const r of rows) console.log('  ', JSON.stringify(r));
