const puppeteer = require('puppeteer');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ headless: true,
    args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--allow-file-access-from-files',
      '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 420, height: 860, isMobile: true, hasTouch: true });
  const logs = [];
  page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', e => logs.push(`[PAGEERROR] ${e.message}`));
  page.on('requestfailed', r => logs.push(`[REQFAIL] ${r.url()}`));

  const url = 'file://' + require('path').join(__dirname, '..', 'GLOW-CANYON-standalone.html');
  await page.goto(url, { waitUntil: 'load', timeout: 30000 });
  await sleep(2000);
  console.log('LOGS after load:', logs.length); logs.slice(0,15).forEach(l => console.log(' ', l));
  const boot = await page.evaluate(() => ({
    gc: !!window.GCGame, state: window.GC && window.GC.state,
    menu: document.getElementById('menu').classList.contains('active'),
    segs: window.GCGame ? window.GCGame.getWorld().segments.length : -1,
    canvas: (() => { const c = document.getElementById('game-canvas'); return c.width + 'x' + c.height; })(),
  }));
  console.log('boot:', JSON.stringify(boot));
  await page.click('#btn-play');
  for (let i = 0; i < 90; i++) { if (await page.evaluate(() => window.GC.state) === 'playing') break; await sleep(300); }
  console.log('state after play:', await page.evaluate(() => window.GC.state));
  const sim = await page.evaluate(() => {
    const G = window.GCGame; G.player.invuln = 1e9; G.player.shields = 99;
    G.sim(8, 1/60, true);
    return { dist: Math.round(window.GC.distance), score: Math.floor(window.GC.score), alive: G.player.alive };
  });
  console.log('sim:', JSON.stringify(sim));
  await page.screenshot({ path: require('path').join(__dirname, 'shots', 'standalone.png') });
  console.log('LOGS:', logs.length); logs.slice(0,10).forEach(l => console.log(' ', l));
  await browser.close();
})();
