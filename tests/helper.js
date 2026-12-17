(() => {
  // Build one hazard of `kind` directly in the ball's path.
  // kind: 'static' | 'moving' | 'big'
  window.__haz = (kind, opts) => {
    const G = window.GCGame, P = G.player;
    G.testStart();                       // rebuilds the world — re-fetch below
    const w = G.getWorld();
    G.setSpeed(opts.speed || 22);
    P.shields = 99; P.invuln = 0; G.G.graceTimer = 0;
    w.obstacles.length = 0;
    const r = opts.r || 1.2;
    const x = opts.x, y = opts.y, z = P.pos.z - (opts.zOff || 24);
    const mesh = new window.THREE.Mesh(
      new window.THREE.IcosahedronGeometry(1, 0),
      new window.THREE.MeshBasicMaterial({ color: 0xff2b52 }));
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(r);
    w.group.add(mesh);
    w.obstacles.push({
      z, x, y, r, mesh, hit: false, spent: false, nearCounted: false,
      moveAmp: kind === 'moving' ? 2.0 : 0, moveSpeed: 1.2,
      baseX: x, phase: 0
    });
    return { z, x, y, r };
  };

  // Run the simulation for `secs` at a fixed `dt`, holding `input`.
  window.__run = (dt, secs, input) => {
    const G = window.GCGame;
    G.setInput(input || 0);
    const steps = Math.max(1, Math.round(secs / dt));
    for (let i = 0; i < steps; i++) {
      if (G.G.state !== 'playing') break;
      G.sim(dt, dt, false);
    }
    return {
      registered: G.player.shields < 99 || G.G.state === 'dead',
      state: G.G.state, shields: G.player.shields,
      dist: Math.round(G.G.distance), speed: G.G.speed
    };
  };

  // Start a fresh run and return the ball + corridor reference data.
  window.__fresh = (speed) => {
    const G = window.GCGame, P = G.player;
    G.testStart();
    const w = G.getWorld();
    G.setSpeed(speed || 22);
    // reset every damage accumulator so one trial cannot poison the next
    P.shields = 99; P.invuln = 0;
    G.G.graceTimer = 0; G.G.wallTouch = 0; G.G.lastDamage = null;
    w.obstacles.length = 0;
    return { bx: P.pos.x, by: P.pos.y, bz: P.pos.z,
             hw: w.halfWidth(P.pos.z), cy: w.pathCenter(P.pos.z) };
  };

  // Place a hazard at an offset from the ball's start position.
  // NOTE: call __fresh() BEFORE __place() — __fresh() rebuilds the world.
  window.__place = (kind, dx, dy, zOff, r) => {
    const G = window.GCGame, P = G.player, w = G.getWorld();
    const rr = r || 1.2;
    const x = P.pos.x + (dx || 0);
    const y = P.pos.y + (dy || 0);
    const z = P.pos.z - (zOff || 24);
    const mesh = new window.THREE.Mesh(
      new window.THREE.IcosahedronGeometry(1, 0),
      new window.THREE.MeshBasicMaterial({ color: 0xff2b52 }));
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(rr);
    w.group.add(mesh);
    w.obstacles.push({ z, x, y, r: rr, mesh, hit: false, spent: false,
      nearCounted: false, moveAmp: kind === 'moving' ? 2.0 : 0,
      moveSpeed: 1.2, baseX: x, phase: 0 });
    return { z, x, y, r: rr };
  };

  // Place a hazard at an absolute x (already relative to the canyon centre at
  // its own depth), so the winding path cannot curve the ball into it.
  window.__placeAbs = (kind, absX, dy, zOff, r) => {
    const G = window.GCGame, P = G.player, w = G.getWorld();
    const rr = r || 1.2;
    const x = absX;
    const y = P.pos.y + (dy || 0);
    const z = P.pos.z - (zOff || 24);
    const mesh = new window.THREE.Mesh(
      new window.THREE.IcosahedronGeometry(1, 0),
      new window.THREE.MeshBasicMaterial({ color: 0xff2b52 }));
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(rr);
    w.group.add(mesh);
    w.obstacles.push({ z, x, y, r: rr, mesh, hit: false, spent: false,
      nearCounted: false, moveAmp: 0, moveSpeed: 0, baseX: x, phase: 0,
      px: x, py: y, pz: z });
    return { z, x, y, r: rr };
  };

  // Put the ball in a specific lane (lateral offset from the canyon centre).
  window.__setLateral = (x) => {
    const G = window.GCGame, P = G.player, w = G.getWorld();
    const c = w.pathCenter(P.pos.z);
    P.lateral = c + x;
    P.pos.x = P.lateral;
    P.velX = 0;
    return P.lateral;
  };

  // True closest-approach probe: place a hazard and run the ball forward,
  // reporting the minimum distance actually achieved.
  window.__closest = (kind, dx, dy, zOff, r) => {
    const G = window.GCGame, P = G.player;
    window.__place(kind, dx, dy, zOff, r);
    const ob = G.getWorld().obstacles[0];
    let minD = 1e9;
    for (let i = 0; i < 120; i++) {
      if (G.G.state !== 'playing') break;
      const ddx = ob.x - P.pos.x, ddy = ob.y - P.pos.y, ddz = ob.z - P.pos.z;
      const d2 = ddx*ddx + ddy*ddy + ddz*ddz;
      if (d2 < minD) minD = d2;
      if (P.pos.z < ob.z - 6) break;
      G.sim(1/60, 1/60, false);
    }
    return { minD: Math.sqrt(minD), rr: ob.r + 0.42 };
  };

  window.__clean = () => {
    const G = window.GCGame, w = G.getWorld();
    for (const o of w.obstacles) {
      w.group.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh.material.dispose();
    }
    w.obstacles.length = 0;
  };
})();
