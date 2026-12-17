/* ============================================================
   GLOW CANYON — main game orchestration
   ============================================================ */
import * as THREE from 'three';
import { CONFIG, difficultyAt } from './config.js';
import { GCAudio as Audio } from './audio.js';
import { GCUI as UI } from './ui.js';
import { Player } from './player.js';
import { World } from './world.js';
import { CameraRig, createBloom } from './effects.js';
import { sweptSphere, crossedPlane, segmentPointDistanceSq, wallContact } from './collision.js';

// scratch objects — never allocated inside the simulation loop
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

  // ------------------------------------------------------------ storage
  const LS_BEST = 'glowcanyon.best';
  const LS_REDUCED = 'glowcanyon.reduced';
  const store = {
    get best() { try { return parseFloat(localStorage.getItem(LS_BEST)) || 0; } catch (e) { return 0; } },
    set best(v) { try { localStorage.setItem(LS_BEST, String(v)); } catch (e) {} },
    get reduced() { try { return localStorage.getItem(LS_REDUCED) === '1'; } catch (e) { return false; } },
    set reduced(v) { try { localStorage.setItem(LS_REDUCED, v ? '1' : '0'); } catch (e) {} },
  };

  // ------------------------------------------------------------ quality
  function detectQuality() {
    const reduced = store.reduced;
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 520;
    let q = 'high';
    if (reduced) q = 'low';
    else if (isMobile || cores <= 4 || mem <= 3) q = 'medium';
    if (isMobile && (cores <= 4 || mem <= 2)) q = 'low';
    if (smallScreen && isMobile) q = 'medium';

    const levels = {
      high: {
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        bloomStrength: 0.92, bloomRadius: 0.72, bloomThreshold: 0.68,
        trail: 90, trailEmit: 0.9, particles: 900, explosion: 260,
        dust: 700, crystals: 3, shadows: false, antialias: true, segmentTheta: 20,
      },
      medium: {
        pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
        bloomStrength: 0.95, bloomRadius: 0.7, bloomThreshold: 0.65,
        trail: 60, trailEmit: 0.6, particles: 420, explosion: 140,
        dust: 320, crystals: 2, shadows: false, antialias: true, segmentTheta: 16,
      },
      low: {
        pixelRatio: 1,
        bloomStrength: 0.85, bloomRadius: 0.6, bloomThreshold: 0.7,
        trail: 34, trailEmit: 0.35, particles: 200, explosion: 80,
        dust: 140, crystals: 1, shadows: false, antialias: false, segmentTheta: 12,
      }
    };
    return { name: q, ...levels[q] };
  }

  // ------------------------------------------------------------ renderer
  const canvas = document.getElementById('game-canvas');
  const quality = detectQuality();
  CONFIG.thetaSegs = quality.segmentTheta;

  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: quality.antialias, powerPreference: 'high-performance',
      stencil: false,
    });
  } catch (e) {
    showWebglError();
  }

  if (renderer) {
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  window.GCScene = scene;
  window.THREE = THREE;          // debugging / test hook
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 400);
  window.GCCamera = camera;

  // fog
  scene.fog = new THREE.FogExp2(0x140604, 0.016);

  // lights — warm canyon wash + cool ball rim
  const hemi = new THREE.HemisphereLight(0xff7a45, 0x3a140c, 0.55);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffa06a, 1.15);
  dir.position.set(8, 20, 6);
  scene.add(dir);
  const dir2 = new THREE.DirectionalLight(0xff4a20, 0.5);
  dir2.position.set(-10, 6, -14);
  scene.add(dir2);
  // warm "headlamp" that travels with the player and lights the walls
  const wallLight = new THREE.PointLight(0xff5a24, 28, 48, 1.7);
  scene.add(wallLight);
  const fill = new THREE.PointLight(0x2ee6ff, 5, 34, 1.6);
  scene.add(fill);

  // ------------------------------------------------------------ objects
  let world = new World(scene, quality);
  const player = new Player(scene, CONFIG, quality);
  const rig = new CameraRig(camera, CONFIG);
  let bloom = null;
  let bloomEnabled = true;
  try {
    bloom = createBloom(renderer, scene, camera, quality);
  } catch (e) {
    console.warn('Bloom unavailable: ' + (e && e.message ? e.message : String(e)));
    bloom = null;
  }

  // ------------------------------------------------------------ state
  const G = {
    state: 'menu',           // menu | countdown | playing | paused | dead
    speed: CONFIG.baseSpeed,
    score: 0,
    best: store.best,
    multIdx: 0,
    zone: 1,
    distance: 0,
    runTime: 0,
    gatesPassed: 0,
    orbsCollected: 0,
    nearMisses: 0,
    multTimer: 0,
    multProgress: 0,
    graceTimer: 0,
    wallTouch: 0,
    lastDamage: null,
    countdownT: 0,
    deathT: 0,
    lastGap: null,
    muted: Audio.isMuted(),
    haptics: true,
    started: false,
  };

  const MULTS = CONFIG.multipliers;

  // ------------------------------------------------------------ input
  const keys = { left: false, right: false };
  const steerTouch = { active: false, id: null, startX: 0, startLateral: 0, lastX: 0, lastT: 0 };

  function bindInput() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') { keys.left = true; e.preventDefault(); }
      if (k === 'arrowright' || k === 'd') { keys.right = true; e.preventDefault(); }
      if (k === ' ' || k === 'p') {
        if (G.state === 'playing') pauseGame();
        else if (G.state === 'paused') resumeGame();
        e.preventDefault();
      }
      if (k === 'enter') {
        if (G.state === 'menu') startGame();
        else if (G.state === 'dead' && G.deathT > 0.8) retry();
      }
      if (k === 'm') toggleMute();
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') keys.left = false;
      if (k === 'arrowright' || k === 'd') keys.right = false;
    });

    // touch / pointer steering — drag anywhere
    const app = document.getElementById('app');
    const onDown = (e) => {
      if (G.state !== 'playing') return;
      if (steerTouch.active) return;
      steerTouch.active = true;
      steerTouch.id = e.pointerId ?? 'mouse';
      steerTouch.startX = e.clientX;
      steerTouch.lastX = e.clientX;
      steerTouch.lastT = performance.now();
      steerTouch.startLateral = player.lateral;
      UI.steerHint(false);
    };
    const onMove = (e) => {
      if (!steerTouch.active) return;
      if (e.pointerId !== undefined && e.pointerId !== steerTouch.id) return;
      const dx = e.clientX - steerTouch.lastX;
      steerTouch.lastX = e.clientX;
      const w = Math.max(window.innerWidth, 200);
      player.lateral += (dx / w) * 14;
      player.velX += (dx / w) * 30;
    };
    const onUp = (e) => {
      if (e.pointerId !== undefined && e.pointerId !== steerTouch.id) return;
      steerTouch.active = false;
    };
    app.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    // prevent scroll/zoom gestures
    document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  let inputOverride = null;      // test hook
  function readInput(dt) {
    if (inputOverride !== null) return inputOverride;
    if (steerTouch.active) return 0; // touch handled directly
    let v = 0;
    if (keys.left) v -= 1;
    if (keys.right) v += 1;
    return v;
  }

  // ------------------------------------------------------------ UI wiring
  function bindUI() {
    const play = document.getElementById('btn-play');
    const pause = document.getElementById('btn-pause');
    const resume = document.getElementById('btn-resume');
    const restartP = document.getElementById('btn-restart-pause');
    const quit = document.getElementById('btn-quit');
    const retryBtn = document.getElementById('btn-retry');
    const menu = document.getElementById('btn-menu');
    const mute = document.getElementById('btn-mute');
    const reduced = document.getElementById('opt-reduced');

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced && localStorage.getItem(LS_REDUCED) === null) {
      try { localStorage.setItem(LS_REDUCED, '1'); } catch (e) {}
    }
    reduced.checked = store.reduced;
    reduced.addEventListener('change', () => {
      store.reduced = reduced.checked;
      // apply live: adjust pixel ratio + bloom strength
      applyQualityLive();
    });

    play.addEventListener('click', () => { Audio.sfx.ui(); startGame(); });
    pause.addEventListener('click', () => { Audio.sfx.ui(); pauseGame(); });
    resume.addEventListener('click', () => { Audio.sfx.ui(); resumeGame(); });
    restartP.addEventListener('click', () => { Audio.sfx.ui(); retry(); });
    quit.addEventListener('click', () => { Audio.sfx.ui(); toMenu(); });
    retryBtn.addEventListener('click', () => { Audio.sfx.ui(); retry(); });
    menu.addEventListener('click', () => { Audio.sfx.ui(); toMenu(); });
    mute.addEventListener('click', () => toggleMute());

    UI.setMuted(G.muted);
    UI.setScore(0, G.best);
    UI.setLevel(1);
    UI.setMultiplier(1);
  }

  function toggleMute() {
    G.muted = !G.muted;
    Audio.setMuted(G.muted);
    UI.setMuted(G.muted);
  }

  function applyQualityLive() {
    // toggle reduced: drop pixel ratio and bloom for battery saving
    const reduced = store.reduced;
    const pr = reduced ? 1 : quality.pixelRatio;
    renderer.setPixelRatio(pr);
    onResize();
    if (bloom) bloom.bloom.strength = reduced ? 0.6 : quality.bloomStrength;
  }

  // ------------------------------------------------------------ flow
  function startGame() {
    Audio.unlock();              // non-blocking: audio must never gate the game
    Audio.sfx.start();
    Audio.music.setTempo(96);
    Audio.music.setIntensity(0.35);
    G.state = 'countdown';
    G.countdownT = 0;
    G.countStep = 4;
    resetRun();
    UI.show('countdown');
    UI.countdownStep(3);
  }

  function resetRun() {
    G.speed = CONFIG.baseSpeed;
    G.score = 0;
    G.multIdx = 0;
    G.zone = 1;
    G.distance = 0;
    G.runTime = 0;
    G.gatesPassed = 0;
    G.orbsCollected = 0;
    G.nearMisses = 0;
    G.multTimer = 0;
    G.multProgress = 0;
    G.graceTimer = 0;
    G.lastGap = null;
    G.deathT = 0;
    G.wallTouch = 0;
    G.lastDamage = null;
    if (G.deathTimer) { clearTimeout(G.deathTimer); G.deathTimer = null; }

    // rebuild world fresh for a new run (new seed)
    world.dispose();
    world = new World(scene, quality);

    player.reset();
    // spawn on the canyon centre so the opening is always fair
    const startX = world.pathCenter(0);
    player.lateral = startX;
    player.pos.x = startX;
    player.ball.position.x = startX;
    rig.pos.set(startX, CONFIG.camHeight, CONFIG.camBack);
    rig.look.set(0, CONFIG.ballY, -10);
    UI.setScore(0, G.best);
    UI.setLevel(1);
    UI.setMultiplier(1);
    UI.setProgress(0);
    UI.steerHint(isTouchDevice());
  }

  function pauseGame() {
    if (G.state !== 'playing') return;
    G.state = 'paused';
    Audio.music.stop();
    UI.pauseScore(G.score);
    UI.show('pause');
  }
  function resumeGame() {
    if (G.state !== 'paused') return;
    G.state = 'playing';
    Audio.music.start();
    UI.show('hud');
  }
  function toMenu() {
    G.state = 'menu';
    Audio.music.stop();
    UI.show('menu');
    UI.setScore(G.score, G.best);
  }

  function retry() {
    Audio.sfx.start();
    G.state = 'countdown';
    G.countdownT = 0;
    G.countStep = 4;
    resetRun();
    UI.show('countdown');
    UI.countdownStep(3);
  }

  function isTouchDevice() {
    return ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  }

  // ------------------------------------------------------------ scoring
  // Distance trickle is never multiplied; only pickups/bonuses are.
  function addScore(base) { G.score += base; }
  function addBonus(base) { G.score += base * MULTS[G.multIdx]; }

  // Multiplier climbs on gates: each level needs progressively more gates.
  function bumpMultiplier() {
    if (G.multIdx >= MULTS.length - 1) { G.multTimer = 0; return; }
    G.multProgress = (G.multProgress || 0) + 1;
    const need = G.multIdx + 1;              // 1,2,3,4... gates per level
    if (G.multProgress >= need) {
      G.multProgress = 0;
      G.multIdx++;
      G.multTimer = 0;
      UI.setMultiplier(MULTS[G.multIdx]);
      if (MULTS[G.multIdx] >= 8) {
        UI.popCombo('x' + MULTS[G.multIdx]);
        Audio.sfx.levelUp();
      } else {
        Audio.sfx.pickup();
      }
    }
  }
  function resetMultiplier() {
    G.multProgress = 0;
    if (G.multIdx > 0) {
      G.multIdx = 0;
      UI.setMultiplier(1);
    }
  }

  // ------------------------------------------------------------ gameplay
  function updatePlaying(dt) {
    G.runTime += dt;
    const d = difficultyAt(G.distance);
    // zone bonus is capped so late game stays challenging but playable
    G.speed = G.speedOverride != null
      ? G.speedOverride
      : d.speed + Math.min(12, G.zone - 1) * CONFIG.zoneSpeedBonus;
    G.distance = player.distance;

    // zone
    const z = Math.floor(G.distance / CONFIG.zoneLength) + 1;
    if (z !== G.zone) {
      G.zone = z;
      UI.setLevel(z);
      UI.banner('ZONE ' + z);
      Audio.sfx.levelUp();
      rig.kickFov(6);
      world.applyZonePalette(z, scene);
    }
    UI.setProgress((G.distance % CONFIG.zoneLength) / CONFIG.zoneLength);

    // music follows intensity
    Audio.music.setIntensity(Math.min(1, 0.35 + d.t * 0.65 + (G.speed / CONFIG.maxSpeed) * 0.2));
    Audio.music.setTempo(96 + d.t * 46);

    // input + move — remember where we were so hazards can be swept
    player.prev.copy(player.pos);
    player.prevLateral = player.lateral;
    player.baseY = CONFIG.ballY + world.pathY(player.pos.z);
    const inp = readInput(dt);
    player.steer(inp, dt, world.halfWidth(player.pos.z), world.pathCenter(player.pos.z));
    player.update(dt, G.speed);
    player.updateParticles(dt);

    if (G.graceTimer > 0) G.graceTimer -= dt;

    // multiplier decay
    if (G.multIdx > 0) {
      G.multTimer += dt;
      if (G.multTimer > 5.0) {
        G.multTimer = 0;
        if (G.multIdx > 0) { G.multIdx--; UI.setMultiplier(MULTS[G.multIdx]); }
      }
    }

    // distance score (continuous)
    addScore(CONFIG.scorePerUnit * G.speed * dt);

    // world
    world.update(player.pos.z, dt, G.runTime);

    // fill light follows player
    fill.position.set(player.pos.x, player.pos.y + 3, player.pos.z - 4);
    wallLight.position.set(player.pos.x, player.pos.y + 6, player.pos.z - 16);

    // interactions
    checkGates(dt);
    checkOrbs(dt);
    checkObstacles(dt);
    checkWalls(dt);

    // camera
    const pathX = world.pathCenter(player.pos.z);
    rig.update(dt, player.pos, pathX, G.speed, false, world.pathY(player.pos.z));

    // HUD
    UI.setScore(G.score, G.best);
  }

  function checkGates(dt) {
    for (const g of world.gates) {
      if (g.passed) continue;
      // swept plane crossing — works no matter how far the ball moved
      if (!crossedPlane(player.prev.z, player.pos.z, g.z)) continue;
      g.passed = true;
      const dx = Math.abs(player.pos.x - g.x);
      if (dx < g.R) {
        G.gatesPassed++;
        addBonus(CONFIG.gateBonus);
        bumpMultiplier();
        UI.popCombo('+' + (CONFIG.gateBonus * MULTS[G.multIdx]));
        Audio.sfx.pickup();
        vibrate(12);
        burstAt(g.x, player.pos.y, g.z, 24, 0x2ee6ff);
      }
    }
  }

  function checkOrbs(dt) {
    const R = CONFIG.orbPickupRadius + CONFIG.ballRadius;
    for (const o of world.orbs) {
      if (o.taken) continue;
      // swept: a fast ball must not skip a pickup it flew straight through
      _v1.set(o.x, o.mesh.position.y, o.z);
      if (!sweptSphere(player.prev, player.pos, _v1, R, _v2)) continue;
      o.taken = true;
      G.orbsCollected++;
      addBonus(CONFIG.orbBonus);
      G.graceTimer = Math.max(G.graceTimer, 0.6); // small safety window
      UI.popCombo('+' + (CONFIG.orbBonus * MULTS[G.multIdx]));
      Audio.sfx.pickup();
      vibrate(8);
      burstAt(o.x, o.mesh.position.y, o.z, 12, 0x7ff0ff);
      // shield up occasionally
      if (G.orbsCollected % 12 === 0 && player.shields < CONFIG.shieldHits) {
        player.shields++;
        Audio.sfx.shield();
        UI.banner('SHIELD +1');
        UI.setShields(player.shields, CONFIG.shieldHits);
      }
    }
  }

  function checkObstacles(dt) {
    for (const o of world.obstacles) {
      if (o.hit || o.spent) continue;
      const rr = o.r + CONFIG.ballRadius;
      // broad-phase reject on the swept z-range before the exact test
      const zLo = player.prev.z < player.pos.z ? player.prev.z : player.pos.z;
      const zHi = player.prev.z < player.pos.z ? player.pos.z : player.prev.z;
      if (o.z < zLo - rr || o.z > zHi + rr) continue;
      // Sweep BOTH bodies: the hazard may itself have moved this frame, so
      // test the ball's swept segment against the hazard's swept centre. The
      // 4 candidate sweeps cover ball-vs-hazard motion in every combination.
      _v1.set(o.x, o.y, o.z);
      let contact = sweptSphere(player.prev, player.pos, _v1, rr, _v2);
      if (!contact && (o.moveAmp || o.px !== o.x)) {
        _v2.set(o.px, o.py, o.pz);
        // ball's motion against the hazard's old and new positions
        contact = sweptSphere(player.prev, player.pos, _v2, rr, _v1) ||
                  sweptSphere(_v2, _v1, player.prev, rr, _v1) ||
                  sweptSphere(_v2, _v1, player.pos, rr, _v1);
      }
      if (contact) {
        o.hit = true;
        crashIntoObstacle(o);
        return;
      }
      // near miss — measured along the whole swept path, counted once
      if (!o.nearCounted) {
        const d2 = segmentPointDistanceSq(player.prev, player.pos, _v1);
        const near = rr + CONFIG.nearMissBand;
        if (d2 > rr * rr && d2 < near * near) {
          o.nearCounted = true;
          G.nearMisses++;
          addBonus(CONFIG.nearMissBonus);
          UI.popCombo('NEAR +' + CONFIG.nearMissBonus);
          Audio.sfx.nearMiss();
        }
      }
    }
  }

  function checkWalls(dt) {
    const centre = world.pathCenter(player.pos.z);
    const hw = world.halfWidth(player.pos.z);
    if (wallContact(player.prevLateral, player.lateral, centre, hw, CONFIG.ballRadius)) {
      // touching the wall — needs sustained contact so a single frame can't bite
      G.wallTouch += dt;
      if (G.graceTimer <= 0 && player.invuln <= 0 && G.wallTouch > 0.1) {
        hurt('wall');
      } else {
        // scrape sparks + a nudge away from the surface
        const offset = player.lateral - centre;
        if (Math.random() < 0.5) {
          const sx = offset > 0 ? 1 : -1;
          burstAt(player.pos.x + sx * CONFIG.ballRadius, player.pos.y, player.pos.z, 3, 0xff8a3a);
          rig.addShake(0.1);
        }
        player.velX -= Math.sign(offset) * 6 * dt;
      }
    } else if (G.wallTouch > 0) {
      G.wallTouch = 0;
    }
  }

  function hurt(source) {
    if (player.invuln > 0 || !player.alive) return;
    G.lastDamage = source;
    if (player.shields > 0) {
      player.shields--;
      player.invuln = CONFIG.invulnTime;
      G.graceTimer = 0.8;
      rig.addShake(0.5);
      UI.flash(0.35, 260);
      Audio.sfx.bump();
      resetMultiplier();
      UI.banner('SHIELD DOWN');
      UI.setShields(player.shields, CONFIG.shieldHits);
      burstAt(player.pos.x, player.pos.y, player.pos.z, 22, 0x7ff0ff);
      vibrate(40);
      return;
    }
    // fatal
    die(source);
  }

  function crashIntoObstacle(o) {
    if (player.invuln > 0) return;
    if (player.shields > 0) {
      player.shields--;
      player.invuln = CONFIG.invulnTime;
      G.graceTimer = 0.8;
      o.hit = true;
      rig.addShake(0.7);
      rig.kickFov(5);
      UI.flash(0.5, 320);
      Audio.sfx.bump();
      resetMultiplier();
      UI.banner('SHIELD DOWN');
      UI.setShields(player.shields, CONFIG.shieldHits);
      burstAt(o.x, o.y, o.z, 30, 0xff5a7a);
      vibrate(40);
      // fling the obstacle aside and mark it spent so it can never hit again
      o.spent = true;
      o.mesh.position.y -= 2.5;
      o.mesh.rotation.x += 1.2;
      return;
    }
    die('obstacle');
  }

  function die(source) {
    if (!player.alive) return;
    G.lastDamage = source;
    G.state = 'dead';
    G.deathT = 0;
    player.explode();
    rig.addShake(1.3);
    rig.kickFov(10);
    UI.flash(0.9, 700);
    Audio.sfx.crash();
    Audio.music.stop();

    const score = Math.floor(G.score);
    const newBest = score > G.best;
    if (newBest) { G.best = score; store.best = score; }
    G.lastGap = world.halfWidth(player.pos.z).toFixed(1);

    // cancellable: retrying quickly must not pop Game Over into the new run
    if (G.deathTimer) clearTimeout(G.deathTimer);
    G.deathTimer = setTimeout(() => {
      G.deathTimer = null;
      UI.gameOver({
        score, best: G.best, zone: G.zone,
        gap: G.lastGap, newBest,
        gates: G.gatesPassed, orbs: G.orbsCollected,
        nearMisses: G.nearMisses, distance: Math.floor(G.distance)
      });
    }, 1300);
  }

  // haptics — short, cheap, and only where a real device supports it
  function vibrate(ms) {
    if (G.haptics && typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(ms); } catch (e) {}
    }
  }

  function burstAt(x, y, z, count, color) {    for (let i = 0; i < count; i++) {
      player.spawnParticle(
        x + (Math.random() - 0.5) * 0.4,
        y + (Math.random() - 0.5) * 0.4,
        z + (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 6,
        color, 0.5 + Math.random() * 0.6
      );
    }
  }

  // ------------------------------------------------------------ countdown
  function updateCountdown(dt) {
    G.countdownT += dt;
    const steps = [3, 2, 1, 0];
    const idx = Math.min(3, Math.floor(G.countdownT / 0.8));
    if (idx !== G.countStep) {
      G.countStep = idx;
      UI.countdownStep(steps[idx]);
      if (steps[idx] === 0) Audio.sfx.start();
      else Audio.sfx.ui();
    }
    // idle camera drift
    player.baseY = CONFIG.ballY + world.pathY(player.pos.z);
    fill.position.set(player.pos.x, player.pos.y + 3, player.pos.z - 4);
    wallLight.position.set(player.pos.x, player.pos.y + 6, player.pos.z - 16);
    rig.update(dt, player.pos, world.pathCenter(player.pos.z), CONFIG.baseSpeed * 0.4, false, world.pathY(player.pos.z));
    world.update(player.pos.z, dt, G.runTime);
    player.updateParticles(dt);
    if (G.countdownT >= 3.2) {
      G.state = 'playing';
      UI.show('hud');
      Audio.music.start();
      Audio.music.setTempo(96);
    }
  }

  // ------------------------------------------------------------ death
  function updateDead(dt) {
    G.deathT += dt;
    player.updateParticles(dt);
    rig.update(dt, player.pos, world.pathCenter(player.pos.z), G.speed * 0.2, true, world.pathY(player.pos.z));
    world.update(player.pos.z, dt, G.runTime);
  }

  // ------------------------------------------------------------ loop
  // Fixed-timestep simulation: physics and collisions advance in equal
  // slices regardless of display refresh rate, so hazard tests behave
  // identically at 30, 60 or 144 fps and can never be skipped.
  const clock = new THREE.Clock();
  const FIXED = 1 / 60;      // simulation slice
  const MAX_STEPS = 5;       // bound work after a long stall (no death spiral)
  let accumulator = 0;

  function stepSim(dt) {
    switch (G.state) {
      case 'playing':   updatePlaying(dt);   break;
      case 'countdown': updateCountdown(dt); break;
      case 'dead':      updateDead(dt);      break;
      case 'menu':      idleMenu(dt);        break
    }
  }

  function animate() {
    requestAnimationFrame(animate);
    let dt = clock.getDelta();
    if (dt > 0.25) dt = 0.25;              // ignore tab-switch sized gaps

    if (G.state !== 'paused') {
      accumulator += dt;
      let steps = 0;
      while (accumulator >= FIXED && steps < MAX_STEPS) {
        stepSim(FIXED);
        accumulator -= FIXED;
        steps++;
      }
      if (steps === MAX_STEPS) accumulator = 0;  // drop the backlog
      UI.setScore(G.score, G.best);
    }

    // render
    if (bloom && bloomEnabled) bloom.render(dt);
    else renderer.render(scene, camera);
  }

  let menuT = 0;
  function idleMenu(dt) {
    menuT += dt;
    player.update(dt, 0);
    player.updateParticles(dt);
    world.update(player.pos.z, dt, menuT);
    const px = world.pathCenter(player.pos.z);
    player.baseY = CONFIG.ballY + world.pathY(player.pos.z);
    rig.update(dt, player.pos, px, 8, false, world.pathY(player.pos.z));
    fill.position.set(player.pos.x, player.pos.y + 3, player.pos.z - 4);
    wallLight.position.set(player.pos.x, player.pos.y + 6, player.pos.z - 16);
  }

  // ------------------------------------------------------------ resize
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    // widen FOV on portrait screens so the canyon stays visible
    camera.fov = camera.aspect < 0.85 ? 74 : (camera.aspect < 1.2 ? 68 : 62);
    camera.updateProjectionMatrix();
    if (rig) rig.fovBase = camera.fov;   // keep portrait/desktop FOV intentional
    renderer.setSize(w, h);
    if (bloom) bloom.setSize(w, h);
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 200));

  // ------------------------------------------------------------ pause on hide
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && G.state === 'playing') pauseGame();
  });

  // ------------------------------------------------------------ boot
  bindInput();
  bindUI();
  onResize();
  UI.show('menu');
  animate();

  // expose for debugging
  window.GC = G;
  window.GCGame = {
    G, startGame, retry, pauseGame, resumeGame, toMenu, player,
    getWorld: () => world, renderer, scene, camera, rig,
    setBloom(v) { bloomEnabled = !!v; },
    setInput(v) { inputOverride = v; },
    setSpeed(v) { G.speedOverride = v; },
    testStart() {
      resetRun();
      G.state = 'playing';
      UI.show('hud');
      Audio.music.stop();
    },
    die: () => die('debug'),
    sim: (secs, dt = 1 / 60, autoSteer = true) => {
      const n = Math.max(1, Math.round(secs / dt));
      for (let i = 0; i < n; i++) {
        if (G.state !== 'playing') break;
        if (autoSteer) {
          // steer toward the canyon centre (perfect player) to survive
          const w = world;
          const target = w.pathCenter(player.pos.z - 10) * 0.6;
          const inp = Math.max(-1, Math.min(1, (target - player.lateral) * 0.4 - player.velX * 0.05));
          player.steer(inp, dt, w.halfWidth(player.pos.z), w.pathCenter(player.pos.z));
        }
        updatePlaying(dt);
      }
    },
    info: () => ({
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
      geoms: renderer.info.memory.geometries,
      tex: renderer.info.memory.textures,
      segs: world.segments.length, gates: world.gates.length,
      orbs: world.orbs.length, obs: world.obstacles.length,
      cry: world.crystals.length,
    }),
  };
  } // end if (renderer)

function showWebglError() {
  const menu = document.getElementById('menu');
  menu.innerHTML =
    '<div class="panel"><h2 class="panel-title danger">WEBGL UNAVAILABLE</h2>' +
    '<p style="color:var(--dim);font-size:13px;text-align:center;max-width:30ch">' +
    'This game needs WebGL. Please enable hardware acceleration or try another browser.</p></div>';
  menu.classList.add('active');
}
