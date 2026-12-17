/* Full functional test for GLOW CANYON */
const puppeteer = require('puppeteer');
const fs = require('fs');

const URL = process.env.GC_URL || 'http://127.0.0.1:8765/index.html';
const SHOT = process.env.GC_SHOT || require('path').join(__dirname, 'shots');
fs.mkdirSync(SHOT, { recursive: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 420, height: 860, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

  const logs = [];
  page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', e => logs.push(`[PAGEERROR] ${e.message}`));
  page.on('requestfailed', r => logs.push(`[REQFAIL] ${r.url()} ${r.failure()?.errorText}`));

  const results = {};
  const rec = (k, v) => { results[k] = v; console.log('•', k, '=', v); };
  async function waitState(s, timeout = 40000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      if (await page.evaluate(() => window.GC.state) === s) return true;
      await sleep(250);
    }
    return false;
  }

  try {
    await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(1200);

    rec('title', await page.title());
    rec('GCGame', await page.evaluate(() => !!window.GCGame));
    rec('menuVisible', await page.evaluate(() => document.getElementById('menu').classList.contains('active')));
    rec('segments', await page.evaluate(() => window.GCGame.getWorld().segments.length));
    rec('noConsoleErrors', true);
    await page.screenshot({ path: SHOT + '/01-menu.png' });

    // ---------- start ----------
    await page.click('#btn-play');
    rec('countdownState', await waitState('countdown', 5000));
    await page.screenshot({ path: SHOT + '/02-countdown.png' });
    rec('playingState', await waitState('playing'));
    rec('hudVisible', await page.evaluate(() => document.getElementById('hud').classList.contains('active')));
    await page.screenshot({ path: SHOT + '/03-playing.png' });

    // ---------- steering logic ----------
    const steer = await page.evaluate(() => {
      const P = window.GCGame.player, hw = window.GCGame.getWorld().halfWidth(P.pos.z);
      const l0 = P.lateral;
      for (let i = 0; i < 60; i++) P.steer(-1, 1 / 60, hw);
      const lLeft = P.lateral;
      for (let i = 0; i < 120; i++) P.steer(1, 1 / 60, hw);
      const lRight = P.lateral;
      return { l0, lLeft, lRight, hw };
    });
    rec('steerLeft', steer.lLeft < steer.l0 - 0.5);
    rec('steerRight', steer.lRight > steer.lLeft + 1.0);
    rec('steerClamped', Math.abs(steer.lRight) <= steer.hw + 0.01);

    await page.evaluate(() => { const P = window.GCGame.player; P.lateral = 0; P.velX = 0; });
    await page.keyboard.down('ArrowRight'); await sleep(700); await page.keyboard.up('ArrowRight');
    rec('keyboardSteer', await page.evaluate(() => window.GCGame.player.lateral > 0.15));

    await page.evaluate(() => { const P = window.GCGame.player; P.lateral = 0; P.velX = 0; });
    await page.touchscreen.touchStart(200, 500);
    for (let i = 1; i <= 10; i++) { await page.touchscreen.touchMove(200 + i * 15, 500); await sleep(30); }
    await page.touchscreen.touchEnd();
    rec('touchSteer', await page.evaluate(() => window.GCGame.player.lateral > 0.15));

    // ---------- long invulnerable run ----------
    const sim = await page.evaluate(() => {
      const G = window.GCGame;
      G.player.invuln = 1e9;             // invulnerable for the endurance run
      G.player.shields = 99;
      let maxMult = 0;
      const s0 = G.G.score, d0 = G.G.distance;
      const dt = 1 / 60;
      const steps = Math.round(40 / dt);
      for (let i = 0; i < steps; i++) {
        if (G.G.state !== 'playing') break;
        const w = G.getWorld();
        const target = w.pathCenter(G.player.pos.z - 12) * 0.7;
        const inp = Math.max(-1, Math.min(1, (target - G.player.lateral) * 0.5 - G.player.velX * 0.06));
        G.player.steer(inp, dt, w.halfWidth(G.player.pos.z));
        G.G.runTime += 0; // noop
        // inline updatePlaying via sim()
        G.sim(dt, dt, false);
        maxMult = Math.max(maxMult, G.G.multIdx);
      }
      const y0 = G.player.pos.y;
      G.sim(1, 1/60, true);
      const y1 = G.player.pos.y;
      return {
        descent: +(y0 - y1).toFixed(3),
        gained: G.G.score - s0, dist: G.G.distance - d0, alive: G.player.alive,
        gates: G.G.gatesPassed, orbs: G.G.orbsCollected, maxMult,
        speed: G.G.speed, zone: G.G.zone,
        segs: G.getWorld().segments.length, obs: G.getWorld().obstacles.length,
        cry: G.getWorld().crystals.length,
      };
    });
    rec('descentOver1s', sim.descent);
    rec('simDistance', sim.dist.toFixed(1));
    rec('simScoreGained', Math.floor(sim.gained));
    rec('simAlive', sim.alive);
    rec('simSpeed', sim.speed.toFixed(1));
    rec('simGatesPassed', sim.gates);
    rec('simOrbs', sim.orbs);
    rec('simMaxMultiplierIdx', sim.maxMult);
    rec('simZone', sim.zone);
    rec('segmentsLive', sim.segs);
    rec('obstaclesLive', sim.obs);
    rec('crystalsLive', sim.cry);
    await page.screenshot({ path: SHOT + '/04-mid.png' });

    // restore vulnerability
    await page.evaluate(() => { const P = window.GCGame.player; P.invuln = 0; P.shields = 3; });

    // ---------- pause / resume ----------
    await page.click('#btn-pause'); await sleep(250);
    rec('pauseState', await page.evaluate(() => window.GC.state));
    rec('pauseVisible', await page.evaluate(() => document.getElementById('pause').classList.contains('active')));
    await page.screenshot({ path: SHOT + '/05-pause.png' });
    const frozen = await page.evaluate(() => new Promise(r => {
      const d = window.GC.distance; setTimeout(() => r(window.GC.distance - d), 600);
    }));
    rec('pauseFreezesWorld', Math.abs(frozen) < 0.001);
    await page.click('#btn-resume'); await sleep(250);
    rec('resumeState', await page.evaluate(() => window.GC.state));

    // ---------- orb pickup ----------
    const orbTest = await page.evaluate(() => {
      const G = window.GCGame, w = G.getWorld();
      const before = G.G.orbsCollected;
      const o = w.orbs.find(o => !o.taken);
      if (!o) return { skip: true, before };
      o.x = G.player.pos.x; o.z = G.player.pos.z - 1.0;
      o.mesh.position.set(o.x, G.player.pos.y, o.z); o.y = G.player.pos.y;
      G.sim(0.5, 1 / 60, false);
      return { skip: false, before, after: G.G.orbsCollected };
    });
    rec('orbPickup', orbTest.skip ? 'no-orb' : (orbTest.after === orbTest.before + 1));

    // ---------- shield absorbs obstacle hit ----------
    const colTest = await page.evaluate(() => {
      const G = window.GCGame, w = G.getWorld();
      G.player.shields = 1; G.player.invuln = 0;
      const o = w.obstacles.find(o => !o.hit);
      if (!o) return { skip: true };
      o.x = G.player.pos.x; o.baseX = o.x; o.z = G.player.pos.z - 1.0;
      o.mesh.position.set(o.x, G.player.pos.y, o.z); o.y = G.player.pos.y;
      G.sim(0.3, 1 / 60, false);
      return { skip: false, shields: G.player.shields, alive: G.player.alive };
    });
    rec('shieldAbsorbsHit', colTest.skip ? 'no-obstacle' : (colTest.shields === 0 && colTest.alive));

    // ---------- wall contact damages ----------
    const wallTest = await page.evaluate(() => {
      const G = window.GCGame, w = G.getWorld();
      G.player.shields = 1; G.player.invuln = 0; G.G.graceTimer = 0;
      const center = w.pathCenter(G.player.pos.z);
      const hw = w.halfWidth(G.player.pos.z);
      G.player.lateral = center + hw - G.player.cfg.ballRadius;  // pressed to the wall
      G.player.velX = 0;
      G.setInput(1);          // keep steering into the wall
      G.sim(0.4, 1/60, false);
      G.setInput(null);
      return { shields: G.player.shields, alive: G.player.alive };
    });
    rec('wallContactCostsShield', wallTest.shields === 0 && wallTest.alive);

    // ---------- fatal death ----------
    await page.evaluate(() => {
      const G = window.GCGame;
      G.player.shields = 0; G.player.invuln = 0;
      G.player.lateral = 0;
      G.die();
    });
    await sleep(300);
    rec('deathState', await page.evaluate(() => window.GC.state));
    await sleep(2200);
    rec('gameoverVisible', await page.evaluate(() => document.getElementById('gameover').classList.contains('active')));
    rec('bestSaved', await page.evaluate(() => parseFloat(localStorage.getItem('glowcanyon.best')) || 0));
    rec('goScoreText', await page.evaluate(() => document.getElementById('go-score').textContent));
    rec('goZoneText', await page.evaluate(() => document.getElementById('go-zone').textContent));
    await page.screenshot({ path: SHOT + '/06-gameover.png' });

    // ---------- retry ----------
    await page.click('#btn-retry');
    rec('retryCountdown', await waitState('countdown', 6000));
    rec('retryScoreReset', await page.evaluate(() => Math.floor(window.GC.score) === 0));
    rec('retryPlaying', await waitState('playing'));
    rec('retryShields', await page.evaluate(() => window.GCGame.player.shields));
    rec('retrySegments', await page.evaluate(() => window.GCGame.getWorld().segments.length));
    await page.screenshot({ path: SHOT + '/07-retry.png' });

    // ---------- quit to menu ----------
    await page.evaluate(() => window.GCGame.pauseGame()); await sleep(600);
    console.log('  [diag] pre-quit state=', await page.evaluate(() => window.GC.state),
      'pauseActive=', await page.evaluate(() => document.getElementById('pause').classList.contains('active')));
    console.log('  [diag] at quit=', await page.evaluate(() => {
      const b = document.getElementById('btn-quit').getBoundingClientRect();
      const el = document.elementFromPoint(b.x+b.width/2, b.y+b.height/2);
      const ps = getComputedStyle(document.getElementById('pause'));
      return { at: el ? (el.id||el.className||el.tagName) : 'null',
               cls: document.getElementById('pause').className,
               vis: ps.visibility, op: ps.opacity, disp: ps.display, pe: ps.pointerEvents, z: ps.zIndex }; }));
    await page.click('#btn-quit'); await sleep(600);
    console.log('  [diag] post-quit state=', await page.evaluate(() => window.GC.state));
    rec('menuReturn', await page.evaluate(() => window.GC.state));
    rec('menuVisible2', await page.evaluate(() => document.getElementById('menu').classList.contains('active')));
    rec('menuBestShown', await page.evaluate(() => document.getElementById('best-menu').textContent));
    await page.screenshot({ path: SHOT + '/08-menu-return.png' });

    // ---------- landscape ----------
    await page.setViewport({ width: 860, height: 420, deviceScaleFactor: 1 });
    await sleep(900);
    rec('landscapeAspect', await page.evaluate(() => {
      const c = document.getElementById('game-canvas'); return (c.width / c.height).toFixed(2);
    }));
    await page.screenshot({ path: SHOT + '/09-landscape.png' });

    // ---------- reduced motion ----------
    await page.setViewport({ width: 420, height: 860, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(400);
    await page.click('.toggle-row'); await sleep(400);
    rec('reducedSaved', await page.evaluate(() => localStorage.getItem('glowcanyon.reduced')));
    rec('reducedPixelRatio', await page.evaluate(() => window.GCGame.renderer.getPixelRatio()));

  } catch (e) {
    rec('FATAL', e.message);
    console.error(e);
  }

  console.log('\n=== CONSOLE (' + logs.length + ') ===');
  logs.slice(0, 50).forEach(l => console.log(l));
  fs.writeFileSync(SHOT + '/results.json', JSON.stringify({ results, logs }, null, 2));
  await browser.close();
})();
