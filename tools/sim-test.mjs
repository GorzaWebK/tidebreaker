// Plays whole bot-only matches with no graphics and checks they finish sensibly.
import { Match } from '../src/sim.js';
import { BotDirector } from '../src/bot.js';

const ships = Number(process.argv[2] || 2), runs = Number(process.argv[3] || 1), diff = process.argv[4] || 'normal';
let ok = true;
for (let r = 0; r < runs; r++) {
  const m = new Match({ ships, spectate: true, difficulty: diff, countdown: 0.1 });
  const bots = new BotDirector(m);
  const dt = 1 / 60;
  let t = 0, next = 60;
  const ev = {};
  const t0 = Date.now();
  while (m.state !== 'over' && t < 11 * 60) {
    bots.update(dt); m.update(dt); t += dt;
    for (const e of m.events) ev[e.type] = (ev[e.type] || 0) + 1;
    if (t > next) {
      next += 60;
      console.log(`  t=${t.toFixed(0)}s ` + m.ships.map(s => `${s.name} ${(s.health * 100).toFixed(0)}%${s.out ? ' OUT' : ''} crew ${m.pirates.filter(p => p.home === s && !p.out).length} plat ${s.intactPlatforms().length} planks ${s.planks.length}`).join(' | '));
    }
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`match ${r + 1} (${ships} ships): winner ${m.winner ? m.winner.name : 'none'} (${m.why}) after ${m.time.toFixed(0)}s [${secs}s real]`);
  for (const s of m.ships) { const c = m.crewStats(s); console.log(`  ${s.name}: health ${(s.health * 100).toFixed(0)}% KOs ${c.knockouts} shots ${c.shots} hits ${c.hits} planks ${c.planks} kegs ${c.kegs}`); }
  console.log('  events', JSON.stringify(ev));
  console.log('  roles', m.pirates.filter(p => p.brain).map(p => p.brain.role).join(','));
  if (m.state !== 'over') { console.log('  FAIL: match did not finish'); ok = false; }
}
process.exit(ok ? 0 : 1);
