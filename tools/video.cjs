const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: process.argv[3], size: { width: 1280, height: 720 } } });
  const pg = await ctx.newPage();
  await pg.goto(process.argv[2]); await pg.waitForFunction(() => window.__frames > 10, null, { timeout: 120000 });
  await pg.waitForTimeout(Number(process.argv[4] || 6000));
  await ctx.close(); await b.close();
})();
