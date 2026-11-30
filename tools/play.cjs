// Opens the game in a headless browser, runs a scripted session and takes screenshots.
const { chromium } = require('playwright');
(async () => {
  const url = process.argv[2], out = process.argv[3] || 'shots/play', script = process.argv[4] || 'shots';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  const errs = [];
  pg.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
  pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await pg.goto(url);
  await pg.waitForFunction(() => window.__frames > 5, null, { timeout: 120000 });
  const steps = JSON.parse(process.argv[5] || '[]');
  for (const s of steps) {
    if (s.wait) await pg.waitForTimeout(s.wait);
    if (s.eval) { const r = await pg.evaluate(s.eval); if (r !== undefined) console.log('eval:', JSON.stringify(r)); }
    if (s.click) await pg.click(s.click);
    if (s.key) await pg.keyboard.down(s.key);
    if (s.keyup) await pg.keyboard.up(s.keyup);
    if (s.mdown) await pg.mouse.down({ button: s.mdown === 'right' ? 'right' : 'left' });
    if (s.mup) await pg.mouse.up({ button: s.mup === 'right' ? 'right' : 'left' });
    if (s.shot) await pg.screenshot({ path: `${out}-${s.shot}.png` });
  }
  console.log(errs.length ? errs.slice(0, 10).join('\n') : 'no errors');
  await b.close();
})();
