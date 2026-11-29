const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  for (const [cam, t, name] of JSON.parse(process.argv[2])) {
    await pg.goto(`http://localhost:5199/preview.html?cam=${cam}&t=${t}`);
    await pg.waitForFunction(() => window.__frames > 20, null, { timeout: 120000 });
    await pg.screenshot({ path: `shots/${name}.png` });
  }
  console.log(errs.length ? errs.join('\n') : 'no errors');
  await b.close();
})();
