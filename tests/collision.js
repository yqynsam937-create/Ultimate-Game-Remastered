/* Collision stress test — proves tunneling / hitbox defects empirically.
   For each (speed, dt) pair we place a hazard directly in the ball's path and
   measure how often the collision actually registers. */
const puppeteer = require('puppeteer');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const SPEEDS = [22, 40, 70];
const DTS = [1 / 60, 1 / 45, 1 / 30, 1 / 20, 1 / 10];

(async () => {
  const browser = await puppeteer.launch({ headless: true,
    args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage',
      '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 420, height: 860, isMobile: true, hasTouch: true });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle0' });
  await sleep(800);

  // one time-saving helper injected into the page
  await page.evaluate(() => {
    window.__trial = (speed, dt, kind) => {
      const G = window.GCGame, P = G.player;
      G.testStart();                 // rebuilds the world -> must re-fetch
      const w = G.getWorld();
      G.setSpeed(speed);
      P.shields = 99; P.invuln = 0; G.G.graceTimer = 0;
      // clear existing hazards
      w.obstacles.length = 0;
      // place a hazard dead ahead, in the ball's lane
      const z = P.pos.z - 24;
      const y = P.baseY;
      const x = P.pos.x;
      const mesh = new window.THREE.Mesh(
        new window.THREE.IcosahedronGeometry(1, 0),
        new window.THREE.MeshBasicMaterial({ color: 0xff2b52 }));
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(1.2);
      w.group.add(mesh);
      w.obstacles.push({ z, x, y, r: 1.2 * 0.95, mesh, hit: false,
        moveAmp: 0, moveSpeed: 0, baseX: x, phase: 0 });
      const steps = Math.round(2.5 / dt);
      for (let i = 0; i < steps; i++) {
        if (G.G.state !== 'playing') break;
        G.setInput(0);
        G.sim(dt, dt, false);
      }
      const registered = (P.shields < 99) || (G.G.state === 'dead');
      // cleanup mesh
      w.group.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose();
      return { registered, state: G.G.state, shields: P.shields,
               dist: Math.round(G.G.distance) };
    };
  });

  console.log('speed  dt      trials  registered  hit-rate');
  const table = {};
  for (const s of SPEEDS) {
    for (const dt of DTS) {
      let hits = 0, n = 6;
      for (let k = 0; k < n; k++) {
        const r = await page.evaluate(([sp, d]) => window.__trial(sp, d), [s, dt]);
        if (r.registered) hits++;
      }
      table[`${s}@${Math.round(1 / dt)}fps`] = `${hits}/${n}`;
      console.log(`${String(s).padEnd(6)} ${String(Math.round(1 / dt) + 'fps').padEnd(8)} ${n}       ${hits}           ${Math.round(100 * hits / n)}%`);
    }
  }
  console.log('\npage errors:', errs.length, errs.slice(0, 5));
  require('fs').writeFileSync(require('path').join(__dirname, 'collision-result.json'), JSON.stringify(table, null, 2));
  await browser.close();
})();
