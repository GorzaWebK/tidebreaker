const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(process.argv[2]); await pg.waitForFunction(() => window.__frames > 10, null, { timeout: 120000 });
  await pg.screenshot({ path: process.argv[3] }); console.log(errs.join('\n') || 'ok'); await b.close();
})();
