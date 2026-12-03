// Two tabs in one browser: one hosts, one joins (BroadcastChannel transport, ?net=local).
// node tools/online-test.cjs [url] [outPrefix]
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:5199/';
const out = process.argv[3] || 'shots/online';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  const open = async (name) => { const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(name + ': ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(name + ' console: ' + m.text()); }); await pg.goto(base + '?net=local&test', { timeout: 120000, waitUntil: 'domcontentloaded' }); await sleep(2500); return pg; };
  const host = await open('host');
  await host.evaluate(() => __tb.hostOnline({ ships: 2, difficulty: 'normal', pub: false }, false));
  await sleep(1500);
  const code = await host.evaluate(() => __tb.net && __tb.net.code);
  console.log('code', code);
  const guest = await open('guest');
  await guest.evaluate(c => __tb.joinOnline(c), code);
  await sleep(2500);
  console.log('host lobby players', await host.evaluate(() => __tb.net.players.map(p => p.name + '@' + p.ship).join(', ')));
  console.log('guest sees', await guest.evaluate(() => __tb.net.lobby && __tb.net.lobby.players.map(p => p.name + '@' + p.ship).join(', ')));
  await guest.evaluate(() => { document.querySelector('.lship[data-ship="1"]').click(); });
  await sleep(800);
  await host.screenshot({ path: out + '-lobby.png' });
  await host.evaluate(() => __tb.hostStartMatch());
  await sleep(9000);
  const info = async (pg) => pg.evaluate(() => { const g = __tb.game; if (!g) return 'no game'; const m = g.match; const me = g.local; return { state: m.state, t: m.t.toFixed(1), me: me && { id: me.id, ship: me.ship.id, pos: me.pos.toArray().map(v => +v.toFixed(2)), alive: me.alive }, humans: m.pirates.filter(p => !p.isBot).map(p => p.name + '#' + p.id) }; });
  console.log('host', JSON.stringify(await info(host)));
  console.log('guest', JSON.stringify(await info(guest)));
  // guest walks forward for 1.5 s
  await guest.evaluate(() => { __tb.game.match.countdown = 0; });
  await guest.keyboard.down('KeyW'); await sleep(1500); await guest.keyboard.up('KeyW');
  await sleep(800);
  const gid = await guest.evaluate(() => __tb.game.local.id);
  console.log('guest own pos', await guest.evaluate(() => __tb.game.local.pos.toArray().map(v => +v.toFixed(2))));
  console.log('host sees guest at', await host.evaluate(id => __tb.game.match.pirates[id].pos.toArray().map(v => +v.toFixed(2)), gid));
  const hid = await host.evaluate(() => __tb.game.local.id);
  console.log('host own pos', await host.evaluate(() => __tb.game.local.pos.toArray().map(v => +v.toFixed(2))));
  console.log('guest sees host at', await guest.evaluate(id => __tb.game.match.pirates[id].pos.toArray().map(v => +v.toFixed(2)), hid));
  console.log('ships hp host/guest', await host.evaluate(() => __tb.game.match.ships.map(s => s.grid.hpSum()).join('/')), await guest.evaluate(() => __tb.game.match.ships.map(s => s.grid.hpSum()).join('/')));
  await host.evaluate(() => { const m = __tb.game.match; if (m.state === 'warmup') m.endWarmup(); m.countdown = 0; });
  await sleep(1500);
  // guest fires its gun
  const shots0 = await host.evaluate(id => __tb.game.match.pirates[id].stats.shots, gid);
  await guest.mouse.move(640, 360); await guest.mouse.down(); await sleep(400); await guest.mouse.up();
  await sleep(1500);
  console.log('host counts guest shots', shots0, '->', await host.evaluate(id => __tb.game.match.pirates[id].stats.shots, gid));
  console.log('guest sees own reload', await guest.evaluate(() => { const p = __tb.game.local; return Object.entries(p.reload).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ') || 'none'; }));
  // guest walks up to a cannon, mans it and fires
  // the host refuses teleports from guests, so move the guest from the host's side (a tp bump makes the guest snap there)
  await host.evaluate(id => { const m = __tb.game.match, p = m.pirates[id], c = p.home.cannons.find(x => !x.manner && !x.broken) || p.home.cannons[0]; p.ship = p.home; p.pos.set(c.pos.x, c.pos.y + 0.01, c.pos.z - 1.1); p.vel.set(0, 0, 0); p.tp++; }, gid);
  await sleep(1200);
  await guest.keyboard.down('KeyE'); await sleep(150); await guest.keyboard.up('KeyE');
  await sleep(1500);
  console.log('host: guest manning', await host.evaluate(id => !!__tb.game.match.pirates[id].manning, gid), ' guest thinks', await guest.evaluate(() => !!__tb.game.local.manning));
  await guest.mouse.down(); await sleep(300); await guest.mouse.up();
  await sleep(1500);
  console.log('cannon reload on host after guest fired', await host.evaluate(id => { const p = __tb.game.match.pirates[id]; return p.manning ? p.manning.reload.toFixed(1) : 'not manning'; }, gid));
  await guest.screenshot({ path: out + '-guestcannon.png' });
  // a third player drops into the running game
  const late = await open('late');
  await late.evaluate(c => __tb.joinOnline(c), code);
  await sleep(9000);
  console.log('late', JSON.stringify(await info(late)));
  console.log('host humans now', await host.evaluate(() => __tb.game.match.pirates.filter(p => !p.isBot).map(p => p.name + '#' + p.id + (p.remote ? 'R' : '')).join(', ')));
  await sleep(20000);
  console.log('after 20s ships hp host/guest', await host.evaluate(() => __tb.game.match.ships.map(s => s.grid.hpSum()).join('/')), await guest.evaluate(() => __tb.game.match.ships.map(s => s.grid.hpSum()).join('/')));
  console.log('balls host/guest', await host.evaluate(() => __tb.game.match.balls.length), await guest.evaluate(() => __tb.game.match.balls.length));
  await guest.screenshot({ path: out + '-guest.png' });
  await host.screenshot({ path: out + '-host.png' });
  await late.screenshot({ path: out + '-late.png' });
  console.log(errs.length ? errs.slice(0, 10).join('\n') : 'no errors');
  await browser.close();
})();
