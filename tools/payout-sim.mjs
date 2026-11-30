// How many doubloons does a match pay? Plays bot matches and works out each pirate's payout
// with the same formula as the results screen. node tools/payout-sim.mjs [matchesPerSize]
import { Match } from '../src/sim.js';
import { BotDirector } from '../src/bot.js';
import * as C from '../src/config.js';
const N = +(process.argv[2] || 4);
const all = [];
for (const ships of [2, 4, 6]) {
  const pays = [], mins = [];
  for (let k = 0; k < N; k++) {
    const m = new Match({ ships, spectate: true, countdown: 0.1 });
    const bots = new BotDirector(m);
    let steps = 0;
    while (m.state !== 'over' && steps < 60 * 700) { bots.update(1 / 60); m.update(1 / 60); steps++; }
    mins.push(m.time / 60);
    const R = C.REWARDS;
    for (const p of m.pirates) {
      const st = p.stats, won = m.winner === p.home;
      pays.push(R.played + (won ? R.win : 0) + st.knockouts * R.knockout + Math.floor(st.blocks / R.blockPer) + st.planks * R.plank + st.kegs * R.keg);
    }
  }
  pays.sort((a, b) => a - b);
  const avg = pays.reduce((a, b) => a + b, 0) / pays.length;
  console.log(`${ships} ships: avg ${avg.toFixed(0)}  median ${pays[pays.length >> 1]}  p25 ${pays[pays.length >> 2]}  p75 ${pays[(pays.length * 3) >> 2]}  match ${(mins.reduce((a, b) => a + b) / mins.length).toFixed(1)} min`);
  all.push(...pays);
}
all.sort((a, b) => a - b);
console.log(`all: avg ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(0)} median ${all[all.length >> 1]}`);
