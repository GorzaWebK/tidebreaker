// Plays whole bot-vs-bot matches with no graphics and checks they finish sensibly.
import { Match } from '../src/sim.js';
import { BotDirector } from '../src/bot.js';

const runs = Number(process.argv[2] || 3);
const diff = process.argv[3] || 'normal';
let ok = true;
for (let r = 0; r < runs; r++) {
  const m = new Match({ spectate: true, difficulty: diff });
  const bots = new BotDirector(m);
  const dt = 1 / 60;
  let t = 0, next = 30;
  while (m.state !== 'over' || m.overT < 6) {
    bots.update(dt); m.update(dt); t += dt;
    if (t > next) {
      next += 30;
      const s = k => `${k} water ${(m.ships[k].water * 100).toFixed(0)}% leaks ${m.ships[k].leaks} intact ${(m.ships[k].grid.intactFraction() * 100).toFixed(0)}% alive ${m.pirates.filter(p => p.team === k && p.alive).length}`;
      console.log(`  t=${t.toFixed(0)}s | ${s('blue')} | ${s('red')}`);
    }
    if (t > 9 * 60) break;
  }
  const b = m.teamStats('blue'), rd = m.teamStats('red');
  console.log(`match ${r + 1}: winner ${m.winner} (${m.why}) after ${m.time.toFixed(0)}s | blue shots ${b.shots} hits ${b.hits} KOs ${b.knockouts} repairs ${b.repairs} | red shots ${rd.shots} hits ${rd.hits} KOs ${rd.knockouts} repairs ${rd.repairs}`);
  const roles = m.pirates.map(p => `${p.name}:${p.brain?.role}`).join(', ');
  console.log('  roles', roles);
  if (m.state !== 'over') { console.log('  FAIL: match did not finish'); ok = false; }
  if (b.shots < 10 || rd.shots < 10) { console.log('  FAIL: too few shots'); ok = false; }
}
process.exit(ok ? 0 : 1);
