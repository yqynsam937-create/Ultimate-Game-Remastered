const puppeteer = require('puppeteer');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ headless: true,
    args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage',
      '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  await p.setViewport({ width: 420, height: 860, isMobile: true, hasTouch: true });
  p.on('pageerror', e => console.log('[err]', e.message));
  await p.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle0' });
  await sleep(700);
  await p.click('#btn-play');
  for (let i=0;i<90;i++){ if(await p.evaluate(()=>window.GC.state)==='playing') break; await sleep(300); }
  const samples = [];
  for (let k = 0; k < 6; k++) {
    await p.evaluate(() => { const G=window.GCGame; G.player.invuln=1e9; G.player.shields=999; G.sim(20, 1/60, true); });
    samples.push(await p.evaluate(() => {
      const w = window.GCGame.getWorld(), i = window.GCGame.info();
      return { dist: Math.round(window.GC.distance), segs: w.segments.length, cry: w.crystals.length,
               gates: w.gates.length, orbs: w.orbs.length, obs: w.obstacles.length,
               geoms: i.geoms, tex: i.tex };
    }));
  }
  console.log(JSON.stringify(samples, null, 1));
  await b.close();
})();
