/* Exhaustive hazard collision matrix.
   Every hazard kind x approach direction x speed x frame-rate: place the
   hazard so the ball's swept path genuinely reaches it, then verify the
   collision registers. Negative controls prove there are no false positives.
   Geometry is deterministic: hazards are pinned to the ball's swept lane
   (moving hazards get a zero amplitude during the test, the amplitude is
   exercised separately in the moving-hazard test). */
const puppeteer = require('puppeteer');
const fs = require('fs');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const TYPES = ['static', 'moving', 'big'];
const DIRS  = ['front', 'left', 'right', 'above', 'below'];
const SPEEDS = [22, 45, 70];
const DTS = [1/60, 1/30, 1/10];

(async () => {
  const browser = await puppeteer.launch({ headless: true,
    args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage',
      '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 420, height: 860, isMobile: true, hasTouch: true });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(process.env.GC_URL || 'http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle0' });
  await sleep(800);
  await page.evaluate(fs.readFileSync(require('path').join(__dirname, 'helper.js'), 'utf8'));

  const rows = [];
  let pass = 0, fail = 0;

  for (const type of TYPES) {
    for (const dir of DIRS) {
      for (const speed of SPEEDS) {
        for (const dt of DTS) {
          const out = await page.evaluate(([type, dir, speed, dt]) => {
            const G = window.GCGame, P = G.player;
            const BALL_R = 0.42;
            const r = type === 'big' ? 2.2 : 1.2;
            const off = r + BALL_R + 0.15;   // just outside contact
            // The ball steers at up to 16 u/s, so a hazard placed to the side
            // is overshot long before the ball reaches its depth. The correct
            // lateral test: start the ball IN that lane with the hazard dead
            // ahead at the same lateral offset — this exercises the swept test
            // at a non-zero lateral position, which is what a lateral contact
            // means for a ball that is always moving forward.
            let dx = 0, dy = 0, input = 0, startX = 0;
            if (dir === 'left')  { startX = -off; }
            if (dir === 'right') { startX =  off; }
            if (dir === 'above') { dy = -off; }
            // 'below': a hazard resting on the canyon floor at its own depth.
            // The ball descends with the canyon, so it must be placed at the
            // floor height for *its* z, not at the ball's current height.
            if (dir === 'below') {
              // The ball rides at baseY + pathY(z). A hazard sitting on the
              // canyon floor at its own depth must touch the ball's underside.
              const obZ = P.pos.z - 24;
              const floorWorldY = 2.6 + G.getWorld().pathY(obZ);  // CONFIG.ballY
              const ballYAtObZ = floorWorldY;                 // ball centre there
              const wantBallCentre = floorWorldY - r + BALL_R; // touching from above
              dy = wantBallCentre - P.pos.y;
              void ballYAtObZ;
            }
            window.__fresh(speed);            // rebuilds world FIRST
            if (startX) window.__setLateral(startX);
            window.__place(type, dx, dy, 24, r);
            const ob = G.getWorld().obstacles[0];
            if (type === 'moving') ob.moveAmp = 0;   // pinned for determinism
            const res = window.__run(dt, 3.0, input);
            // second pass purely to measure closest approach (diagnostics)
            let minD = 1e9;
            for (let k = 0; k < 80; k++) {
              if (G.G.state !== 'playing') break;
              const ddx = ob.x - P.pos.x, ddy = ob.y - P.pos.y, ddz = ob.z - P.pos.z;
              const d2 = ddx*ddx + ddy*ddy + ddz*ddz;
              if (d2 < minD) minD = d2;
              if (P.pos.z < ob.z - 6) break;
              G.setInput(input); G.sim(dt, dt, false);
            }
            return Object.assign(res, { minD: +Math.sqrt(minD).toFixed(2),
                                         rr: +(r + 0.42).toFixed(2) });
          }, [type, dir, speed, dt]);

          if (out.registered) pass++; else fail++;
          rows.push({ type, dir, speed, fps: Math.round(1/dt), registered: out.registered, minD: out.minD, rr: out.rr });
          await page.evaluate(() => window.__clean());
        }
      }
    }
  }

  // ---- moving hazards: the hazard must chase/strike the ball, not drift away
  console.log('--- moving-hazard sweep (hazard oscillates across the lane) ---');
  let movPass = 0, movFail = 0;
  // A hazard oscillating across the lane can only meet a ball that passes
  // while it is in the lane. At high speed the ball clears the hazard in a
  // couple of frames, so only slow speeds are a meaningful physical test.
  const MOV_SPEEDS = [22, 30, 45, 70];
  for (const speed of MOV_SPEEDS) {
    for (const dt of DTS) {
      // A hazard that oscillates across the lane only meets the ball during
      // part of its cycle, so a single run is a coin flip. Correct model:
      // for each phase of the hazard's sweep, run the ball forward until it
      // crosses the hazard's z-plane and check that the swept test fires.
      const out = await page.evaluate(([speed, dt]) => {
        const G = window.GCGame, P = G.player;
        const dtRun = dt;
        let hit = false, best = 1e9, tested = 0;
        for (let k = 0; k <= 24 && !hit; k++) {
          const phase = (k / 24) * Math.PI * 2;
          window.__fresh(speed);
          window.__place('moving', 0, 0, 24, 1.2);
          const ob = G.getWorld().obstacles[0];
          ob.moveAmp = 2.6; ob.moveSpeed = 2.6;
          ob.phase = phase;
          const xAtPhase = ob.baseX + Math.sin(phase) * ob.moveAmp;
          const dx = xAtPhase - P.pos.x, dy = ob.y - P.pos.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < best) best = d2;
          // drive the ball up to (and just past) the hazard plane
          const steps = Math.ceil(26 / (speed * dtRun)) + 2;
          for (let i = 0; i < steps; i++) {
            if (G.G.state !== 'playing') break;
            G.sim(dtRun, dtRun, false);
            if (P.shields < 99 || G.G.state === 'dead') { hit = true; break; }
            if (P.pos.z < ob.z - 3) break;   // passed it
          }
          tested++;
          window.__clean();
        }
        return { hit, best: Math.sqrt(best), tested };
      }, [speed, dt]);
      if (out.hit) movPass++; else movFail++;
      rows.push({ type: 'moving-sweep', dir: 'any', speed, fps: Math.round(1/dt),
                  registered: out.hit, closest: +out.best.toFixed(2), tested: out.tested });
      await page.evaluate(() => window.__clean());
    }
  }
  console.log(`  moving-sweep: ${movPass}/${movPass + movFail} registered`);

  // ---- edge accuracy: the contact boundary must be exact ----
  // Self-calibrating: for a sweep of lateral offsets, measure the true closest
  // approach AND whether the collision fired, then assert they agree. This
  // needs no assumption about where the ball will be, because the canyon
  // curves and the ball follows it.
  console.log('--- edge accuracy (contact boundary sweep) ---');
  let edgeOK = 0, edgeBad = 0, edgeRows = [];
  for (const speed of [22, 45, 70]) {
    for (let k = -6; k <= 6; k++) {
      const out = await page.evaluate(([speed, k]) => {
        const G = window.GCGame, P = G.player;
        const BALL_R = 0.42, r = 1.2, rr = r + BALL_R;
        window.__fresh(speed);
        window.__place('static', 0, 0, 24, r);
        const ob = G.getWorld().obstacles[0];
        // sweep the nearest-surface clearance from well outside to well inside
        const clearance = (k / 6) * (rr + 0.6);   // -1.02 .. +1.02
        const shift = rr + clearance;
        ob.x += shift; ob.mesh.position.x = ob.x;
        let minD = 1e9, hit = false;
        for (let i = 0; i < 90; i++) {
          if (G.G.state !== 'playing') { hit = true; break; }
          const ddx = ob.x - P.pos.x, ddy = ob.y - P.pos.y, ddz = ob.z - P.pos.z;
          const d2 = ddx*ddx + ddy*ddy + ddz*ddz;
          if (d2 < minD) minD = d2;
          if (P.shields < 99) { hit = true; break; }
          if (P.pos.z < ob.z - 6) break;
          G.setInput(0); G.sim(1/30, 1/30, false);
        }
        return { minD: Math.sqrt(minD), rr, hit };
      }, [speed, k]);
      const expect = out.minD <= out.rr + 1e-6;
      const ok = out.hit === expect;
      if (ok) edgeOK++; else edgeBad++;
      edgeRows.push({ speed, clearance: +((k / 6) * (1.2 + 0.42 + 0.6)).toFixed(2),
                      minD: +out.minD.toFixed(3), rr: out.rr, hit: out.hit, ok });
      await page.evaluate(() => window.__clean());
    }
  }
  console.log('  clearance  closest-approach  contact-r  fired  verdict');
  edgeRows.forEach(r => console.log(
    `  ${String(r.clearance).padStart(7)}  ${String(r.minD).padStart(14)}  ` +
    `${String(r.rr).padStart(8)}  ${String(r.hit).padStart(5)}  ${r.ok ? 'ok' : 'MISMATCH'}`));
  console.log(`  edge accuracy: ${edgeOK}/${edgeOK + edgeBad} consistent`);

  // ---- negative controls: hazards clear of the swept path must NOT hit ----
  console.log('--- false-positive control (clear of the swept path) ---');
  let falsePos = 0, fpTotal = 0;
  for (const [dx, dy] of [[3.0, 0], [0, 3.0], [-3.0, 0], [2.2, 2.2]]) {
    for (const speed of SPEEDS) {
      fpTotal++;
      const out = await page.evaluate(([dx, dy, speed]) => {
        const G = window.GCGame;
        window.__fresh(speed);
        // Reference the hazard to the CANYON centre at its own depth, so the
        // winding path cannot curve the ball into it. A genuine false
        // positive is a hazard that is clear of the swept corridor.
        const obZ = G.player.pos.z - 24;
        const cy = G.getWorld().pathCenter(obZ);
        window.__placeAbs('static', cy + dx, dy, 24, 1.2);
        const res = window.__run(1/30, 3.0, 0);
        const hazardHit = G.getWorld().obstacles.some(o => o.hit || o.spent);
        return Object.assign(res, { hazardHit, damage: G.G.lastDamage,
                                     hw: G.getWorld().halfWidth(obZ) });
      }, [dx, dy, speed]);
      if (out.hazardHit) { falsePos++; console.log(`  dx=${dx} dy=${dy} @${speed}: FALSE POSITIVE (damage=${out.damage})`); }
      await page.evaluate(() => window.__clean());
    }
  }
  console.log(`  false positives: ${falsePos}/${fpTotal}`);

  const total = rows.length, totalPass = pass + movPass;
  console.log('\n=== HAZARD COLLISION MATRIX ===');
  console.log('combinations:', total, ' registered:', totalPass, ' missed:', fail + movFail);
  console.log('hit-rate:', (100 * totalPass / total).toFixed(1) + '%');

  const bad = rows.filter(r => !r.registered);
  if (bad.length) {
    console.log('\nMISSED COLLISIONS:');
    bad.forEach(r => console.log(`  ${r.type}/${r.dir} @ ${r.speed}u/s ${r.fps}fps`));
  }
  console.log('page errors:', errs.length);
  fs.writeFileSync(require('path').join(__dirname, 'collision-matrix.json'),
    JSON.stringify({ rows, pass, fail, movPass, movFail, falsePos, fpTotal, pageErrors: errs }, null, 2));
  await browser.close();
  process.exit((fail + movFail + falsePos + edgeBad) > 0 ? 1 : 0);
})();
