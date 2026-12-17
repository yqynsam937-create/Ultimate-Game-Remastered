/* ============================================================
   GLOW CANYON — configuration, difficulty curve, palettes
   ============================================================ */
import * as THREE from 'three';

const CONFIG = {
    // --- player / camera ---
    ballRadius: 0.42,
    ballY: 2.6,               // ball height above floor
    camBack: 7.4,
    camHeight: 5.0,
    camLookAhead: 12,
    camLerp: 0.10,            // position smoothing
    lookLerp: 0.14,

    // --- forward motion ---
    baseSpeed: 22,
    maxSpeed: 58,
    speedRamp: 0.0055,        // speed += ramp * distance
    zoneSpeedBonus: 2.4,      // +speed at each new zone
    downTiltMax: 0.22,        // visual forward tilt of the ball (radians)

    // --- lateral steering ---
    steerSpeed: 16,           // units/sec
    steerReturn: 9,           // drift back to center
    steerDamp: 14,            // higher = snappier
    laneHalfWidth: 6.0,       // half width of play field at start

    // --- tunnel ---
    baseHalfWidth: 6.0,
    minHalfWidth: 3.1,
    widthShrinkPerZone: 0.42,
    segmentLength: 8,         // world units per generated chunk
    visibleSegments: 16,
    thetaSegs: 20,

    // --- generation ---
    zoneLength: 520,          // world units per zone
    gateEvery: 78,            // units between "gates" (score + multiplier)
    orbEvery: 22,
    rampEvery: 190,

    // --- scoring ---
    scorePerUnit: 1.0,
    gateBonus: 120,
    orbBonus: 25,
    nearMissBonus: 60,
    orbPickupRadius: 1.15,    // swept pickup radius (excludes the ball radius)
    nearMissBand: 1.0,        // how close a non-hitting pass must be to count
    multipliers: [1, 4, 8, 16, 32, 64, 128, 256, 512],

    // --- misc ---
    shieldHits: 3,
    invulnTime: 1.3,          // seconds of grace after a bump
  };

  // Difficulty as a function of distance travelled (world units).
  // Writes into a shared result object — this is called several times per
  // simulation step, so it must not allocate.
  const _diff = {
    t: 0, speed: 0, halfWidth: 0, freq: 0, amp: 0,
    obstacleDensity: 0, movingObstacles: false, doubleGates: false, narrowZones: false
  };
  function difficultyAt(dist) {
    const t = Math.min(1, Math.max(0, dist / 9000));   // 0..1 over ~9000 units
    _diff.t = t;
    _diff.speed = CONFIG.baseSpeed + (CONFIG.maxSpeed - CONFIG.baseSpeed) * Math.pow(t, 0.85);
    _diff.halfWidth = Math.max(CONFIG.minHalfWidth, CONFIG.baseHalfWidth - dist * 0.00042);
    _diff.freq = 0.012 + t * 0.030;                    // path curvature frequency
    _diff.amp = 1.2 + t * 3.8;                         // path curvature amplitude
    // gentle opening: almost no obstacles in the first few hundred units
    _diff.obstacleDensity = 0.05 + t * 0.95;
    _diff.movingObstacles = t > 0.18;
    _diff.doubleGates = t > 0.32;
    _diff.narrowZones = t > 0.12;
    return _diff;
  }

  // Zone palettes — palette lerps between these as zones progress.
  const PALETTES = [
    { // Zone 1 — ember canyon (red/copper/orange)
      wallA: 0x4a1c14, wallB: 0x8a3420, wallC: 0xd07a38,
      floor: 0x38140c, rock: 0x5a2418,
      accent: 0xff6a2b, accent2: 0xffb03a,
      fog: 0x1a0705, sky: 0x120403,
      dust: 0xffa25a
    },
    { // Zone 2 — magma copper
      wallA: 0x3a1220, wallB: 0x7a2038, wallC: 0xe05830,
      floor: 0x2a0c14, rock: 0x4a1624,
      accent: 0xff3d6e, accent2: 0xff8a3a,
      fog: 0x160509, sky: 0x0e0308,
      dust: 0xff7aa2
    },
    { // Zone 3 — violet rift
      wallA: 0x241248, wallB: 0x4a2088, wallC: 0xa050e0,
      floor: 0x1a0a30, rock: 0x301454,
      accent: 0xb45cff, accent2: 0xff5cd0,
      fog: 0x0e0620, sky: 0x08030f,
      dust: 0xc99aff
    },
    { // Zone 4 — emerald deep
      wallA: 0x0a2c1c, wallB: 0x146840, wallC: 0x30b868,
      floor: 0x062012, rock: 0x0e3c24,
      accent: 0x3aff9a, accent2: 0x2ee6ff,
      fog: 0x04120b, sky: 0x020a06,
      dust: 0x8affc9
    },
    { // Zone 5 — cobalt abyss
      wallA: 0x0a1c44, wallB: 0x16408c, wallC: 0x3078e0,
      floor: 0x081230, rock: 0x102254,
      accent: 0x3a9aff, accent2: 0x2ee6ff,
      fog: 0x040a1a, sky: 0x02060f,
      dust: 0x8ac9ff
    },
    { // Zone 6 — white-hot core
      wallA: 0x382028, wallB: 0x7a3848, wallC: 0xffa06a,
      floor: 0x241216, rock: 0x4a242c,
      accent: 0xffd34d, accent2: 0xff5a7a,
      fog: 0x180c10, sky: 0x0e070a,
      dust: 0xffe6a2
    }
  ];

  function paletteAt(zone) {
    const n = PALETTES.length;
    const z = Math.max(0, zone - 1);
    const i = Math.min(n - 2, Math.floor(z));
    const f = Math.min(1, z - i);
    return { a: PALETTES[i], b: PALETTES[i + 1], f };
  }

export { CONFIG, difficultyAt, paletteAt, PALETTES };
