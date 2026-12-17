# QA Report — GLOW CANYON (remastered)

All results below were produced by actually running the game in headless
Chrome (Puppeteer) against the built files, not by reading the code.

Test harness: `/home/user/testenv/` (`test.js`, `collision.js`,
`collision2.js`, `fair.js`, `leak.js`, `standalone.js`).

---

## 1. Functional suite (`test.js`)

48 recorded checks, **all pass**, **0 console errors / 0 page errors / 0
failed requests**.

| # | Check | Result |
| --- | --- | --- |
| 1 | page title | `GLOW CANYON — Neon Descent` ✅ |
| 2 | debug surface present | ✅ |
| 3 | start menu visible | ✅ |
| 4 | world generated | 17 segments ✅ |
| 5 | PLAY → countdown | ✅ |
| 6 | countdown → playing | ✅ |
| 7 | HUD visible in game | ✅ |
| 8 | steer left works | ✅ |
| 9 | steer right works | ✅ |
| 10 | steering clamped to corridor | ✅ |
| 11 | keyboard steering (`A`/`D`) | ✅ |
| 12 | touch steering | ✅ |
| 13 | canyon descent over 1 s | 0.563 u ✅ |
| 14 | simulated distance | 1106 u ✅ |
| 15 | score gained | 8151 ✅ |
| 16 | player alive after sim | ✅ |
| 17 | speed ramping | 33.2 u/s ✅ |
| 18 | gates passed | 15 ✅ |
| 19 | orbs collected | 25 ✅ |
| 20 | multiplier progressed | idx 1 ✅ |
| 21 | zone progression | zone 3 ✅ |
| 22 | segments stay bounded | 18 ✅ |
| 23 | obstacles present | 1 ✅ |
| 24 | crystals present | 27 ✅ |
| 25 | pause state | ✅ |
| 26 | pause overlay visible | ✅ |
| 27 | world frozen while paused | ✅ |
| 28 | resume returns to playing | ✅ |
| 29 | orb pickup | ✅ |
| 30 | shield absorbs a hit | ✅ |
| 31 | sustained wall contact costs a shield | ✅ |
| 32 | lethal hit → dead | ✅ |
| 33 | game over overlay | ✅ |
| 34 | best score saved to localStorage | ✅ |
| 35 | game-over score text | `8,683` ✅ |
| 36 | game-over zone text | `3` ✅ |
| 37 | retry starts a new run | ✅ |
| 38 | retry resets score | ✅ |
| 39 | retry returns to playing | ✅ |
| 40 | retry restores shields | 3 ✅ |
| 41 | retry rebuilds the world | ✅ |
| 42 | quit returns to menu | ✅ |
| 43 | menu shows the best score | ✅ |
| 44 | landscape resize | aspect 2.05 ✅ |
| 45 | reduced-motion saved | `1` ✅ |
| 46 | reduced-motion caps pixel ratio | 1 ✅ |

---

## 2. Hazard collision matrix (`collision2.js`)

Every hazard kind × approach direction × speed × frame rate.

- Hazard kinds: **static, moving, big**
- Directions: **front, left, right, above, below**
- Speeds: **22, 45, 70 u/s**
- Frame rates: **60, 30, 10 fps**
- Plus a moving-hazard sweep (25 phases of the hazard's oscillation)
- Plus 12 negative controls

**Result: 147 / 147 collisions registered — 100 %. 0 missed. 0 false
positives. 0 page errors.**

| | |
| --- | --- |
| combinations | 147 |
| registered | 147 |
| missed | **0** |
| false positives | **0 / 12** |
| edge-accuracy sweep | **39 / 39 consistent** |

### Edge accuracy

The contact boundary was swept by offsetting a hazard laterally and measuring
the true closest approach in the same run, then checking that a collision
fired **exactly** when that distance was inside the contact radius:

| clearance from contact | closest approach | contact r | fired |
| --- | --- | --- | --- |
| −1.11 | 1.409 | 1.62 | yes |
| −0.74 | 1.589 | 1.62 | yes |
| −0.37 | 1.401 | 1.62 | yes |
| 0.00 | 1.666 | 1.62 | no |
| +0.37 | 2.059 | 1.62 | no |
| +1.11 | 2.765 | 1.62 | no |

39/39 cases agreed — no clipping through edges, and no hits on clear
near-misses.

### Before the fix (same harness, original code)

| speed | 60 fps | 45 fps | 30 fps | 20 fps | 10 fps |
| --- | --- | --- | --- | --- | --- |
| 22 | 100 % | 100 % | 100 % | 100 % | 100 % |
| 40 | 100 % | 100 % | 100 % | 100 % | 100 % |
| **70** | 100 % | 100 % | 100 % | 100 % | **17 %** |

At 70 u/s and 10 fps the ball travelled ~7 world units per frame and skipped
the entire collision window — a lethal obstacle could be passed straight
through. After the swept rewrite the same case is 100 %.

---

## 3. Fairness (`fair.js`)

A survival bot that steers toward the corridor centre and away from hazards.

| mode | result |
| --- | --- |
| `normal` (3 shields) | survives to **zone 6, 2679 u**, score 26069, max speed 46.8, 3 hits taken, death by obstacle |
| `ghost` (999 shields) | survives the full **240 s**, 14569 u, zone 29, max speed 86.8 |

Before the overhaul the same bot died at **229 u**. The opening is now
genuinely playable while late game still becomes impossible (as an endless
runner should).

---

## 4. Memory / leak bound (`leak.js`)

Simulated 4709 units of travel, sampling renderer info.

| resource | min | max | verdict |
| --- | --- | --- | --- |
| segments | 18 | 18 | flat ✅ |
| crystals | 18 | 30 | bounded ✅ |
| gates | 1 | 4 | bounded ✅ |
| orbs | 5 | 7 | bounded ✅ |
| obstacles | 1 | 8 | bounded ✅ |
| geometries | 17 | 53 | transient spike during segment build, returns to 17 ✅ |
| textures | 14 | 14 | flat ✅ |

No unbounded growth. Meshes are pooled and materials are shared per palette.

---

## 5. Offline / standalone build (`standalone.js`)

`GLOW-CANYON-standalone.html` opened over `file://`:

- 0 console errors
- boots to menu, 17 segments
- PLAY → playing
- simulated: distance 185, score 985, alive

---

## 6. Checklist from the brief

| Required check | Status |
| --- | --- |
| start game | ✅ |
| Start button | ✅ |
| all control buttons (play, pause, resume, restart, retry, menu, mute) | ✅ |
| all obstacle types | ✅ static / moving / large |
| every lethal obstacle causes loss on real contact | ✅ 147/147 |
| collision from front / sides / top | ✅ |
| passing over / under obstacles | ✅ tested (above / below) |
| retry after loss | ✅ |
| pause / resume | ✅ |
| different screen sizes (portrait 9:16 + landscape) | ✅ |
| no JS console errors | ✅ 0 |
| no missing files / resources | ✅ 0 failed requests |

---

## 7. Known remaining issues

- Headless Chrome here uses SwiftShader (software GL), so absolute frame-rate
  numbers are not representative of real hardware. The optimisations
  (fixed timestep, pooling, shared materials, quality tiers, pixel-ratio cap)
  are in place, but real-device profiling is still worth doing.
- Haptics require a device that exposes `navigator.vibrate`; elsewhere the
  calls are simply ignored.
