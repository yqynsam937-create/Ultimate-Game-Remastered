const puppeteer = require('puppeteer');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ headless: true,
    args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage',
      '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 420, height: 860, isMobile: true, hasTouch: true });
  page.on('pageerror', e => console.log('[err]', e.message));
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle0' });
  await sleep(700);
  await page.click('#btn-play');
  for (let i=0;i<90;i++){ if(await page.evaluate(()=>window.GC.state)==='playing') break; await sleep(300); }

  const mode = process.argv[2] || 'normal';
  const out = await page.evaluate((mode) => {
    const G = window.GCGame, P = G.player;
    if (mode === 'ghost') { P.shields = 999; }
    const dt = 1/60;
    const deaths = [];
    let maxZone = 1, maxSpeed = 0;
    const totalSteps = Math.round(240 / dt);
    for (let i = 0; i < totalSteps; i++) {
      if (G.G.state !== 'playing') { deaths.push(Math.round(G.G.distance)); break; }
      const w = G.getWorld();
      const hw = w.halfWidth(P.pos.z);
      const center = w.pathCenter(P.pos.z);
      const look = Math.min(30, Math.max(8, G.G.speed * 0.55));
      const target = w.pathCenter(P.pos.z - look);
      // repulsive obstacle avoidance
      let avoid = 0, nearest = 999;
      for (const o of w.obstacles) {
        const dz = o.z - P.pos.z;
        if (dz > -2 && dz < 32) {
          const dx = o.x - P.pos.x;
          const rr = o.r + 1.1;
          if (dz < nearest) nearest = dz;
          if (Math.abs(dx) < rr + 1.6) {
            const urg = 1 - (dz + 2) / 34;
            avoid += (dx > 0 ? -1 : 1) * urg * (1 - Math.abs(dx) / (rr + 1.6));
          }
        }
      }
      const inp = Math.max(-1, Math.min(1,
        (target - P.lateral) * 0.42 - P.velX * 0.045 + avoid * 1.5));
      P.steer(inp, dt, hw, center);
      G.sim(dt, dt, false);
      maxZone = Math.max(maxZone, G.G.zone);
      maxSpeed = Math.max(maxSpeed, G.G.speed);
    }
    return { mode, state: G.G.state, dist: Math.round(G.G.distance), score: Math.floor(G.G.score),
             zone: maxZone, maxSpeed: +maxSpeed.toFixed(1), shields: P.shields, hits: (mode==='ghost'?999-P.shields:3-P.shields), lastDamage: G.G.lastDamage,
             gates: G.G.gatesPassed, orbs: G.G.orbsCollected, deaths };
  }, mode);
  console.log('240s run:', JSON.stringify(out));
  await browser.close();
})();
