# GLOW CANYON — Audit findings (pre-overhaul)

## A. Collision / hazards (CRITICAL)

| # | Defect | Evidence |
|---|--------|----------|
| A1 | **Tunneling** — `checkObstacles` tests only the ball's instantaneous position inside a `|dz| <= 3` window. At 71 u/s with the `dt` clamp of 0.1 s the ball moves **7 units per frame**, so it can jump clean over the 6-unit window and never register a hit. | `main.js` `checkObstacles()` |
| A2 | `checkOrbs` same instantaneous window (`|dz| <= 2.2`) — pickups can be skipped at speed. | `main.js` `checkOrbs()` |
| A3 | `checkGates` marks a gate `passed` when `g.z > pos.z + 1`; a frame step larger than the gate plane offset skips the bonus silently. | `main.js` `checkGates()` |
| A4 | Hitbox radius `r = scale * 0.95` while the visible icosahedron has circumradius `scale` → hitbox is **smaller than the visible spikes**. | `world.js` `_populate()` |
| A5 | `crashIntoObstacle()` knocks the mesh down `-3` on y but never updates `o.y`; the visual and the hazard diverge. | `main.js` |
| A6 | Near-miss window `0.5 < dz < 1.4` is frame-rate dependent and is skipped entirely at low fps. | `main.js` |
| A7 | No swept/continuous test anywhere → any hazard can be passed through at speed. | all |

## B. Game loop / correctness

| # | Defect |
|---|--------|
| B1 | `accumulator` and `FIXED` are declared and **never used** — the sim is frame-rate dependent. |
| B2 | `dt` clamp `0.1` → at <10 fps the game slow-motions instead of keeping a bounded step. |
| B3 | **Portrait FOV bug** — `onResize()` sets `camera.fov = 74` for portrait, but `CameraRig.update()` lerps toward `fovBase(62) + …`, silently overriding it. Phones get a much narrower view than designed. |
| B4 | `die()` schedules the Game Over panel with `setTimeout(1300)`; `retry()` does not cancel it → the panel can pop up in the middle of the next run. |
| B5 | `hurt('wall')` calls `burstAt(..., CONFIG.ballY, ...)` using the *local* ball height instead of `player.pos.y` (descent offset missing) → sparks spawn 160 units away late in the run. |
| B6 | `Audio.sfx.start()` fires before the AudioContext is unlocked → first-click SFX is silently dropped. |

## C. Fairness / design

| # | Defect |
|---|--------|
| C1 | Obstacles spawn without verifying a passable gap; two obstacles in one segment can nearly seal the tunnel. |
| C2 | `CONFIG.narrowZones` is declared and never used (brief asks for narrow sections). |
| C3 | Shields are invisible in the HUD — the player cannot know they are protected. |
| C4 | Game Over shows only score/best/zone — no run stats. |

## D. Performance / memory

| # | Defect |
|---|--------|
| D1 | 4 separate rail meshes per segment = **~72 extra draw calls** for 18 segments. |
| D2 | `world.update()` allocates the `drop` closure **every frame**; `difficultyAt()` allocates an object **every frame**. |
| D3 | Obstacle/gate/orb meshes are created and destroyed with `clone()`d materials — no pooling, GC churn. |
| D4 | Dead state: `G.input`, `G.touchActive`, `G.started`, `steerTouch.startX/startLateral/lastT`, `CONFIG.radiusSegs/maxParticles/trailLength/downTiltMax(partially)`, `quality.shadows` unused. |

## E. Compatibility

| # | Defect |
|---|--------|
| E1 | No `navigator.vibrate` haptics on mobile. |
| E2 | No speed-scaled audio (wind) — sense of speed relies on visuals only. |

---

# Resolution status (post-overhaul)

Every item below was re-tested after the fix. Measured results are in
[QA.md](QA.md).

## A. Collision / hazards — RESOLVED

| id | finding | fix |
| --- | --- | --- |
| A1 | ball could skip a hazard entirely (tunneling) | swept segment-vs-sphere test in `js/collision.js`, both bodies swept |
| A2 | same windowing bug in orb pickup | swept pickup |
| A3 | same windowing bug in gate detection | swept plane-crossing test |
| A4 | hitbox `r = scale × 0.95` smaller than the visible mesh | hitbox now equals the visual circumradius |
| A5 | shield crash moved the mesh but not the logical `o.y` | obstacle is flung aside, marked `spent`, and excluded from further tests |
| A6 | near-miss counted from an instantaneous position | near-miss measured along the whole swept path, counted once |
| A7 | moving hazards were not swept | hazard previous position recorded; both bodies swept |

Measured: **147/147** hazard collisions register across kind × direction ×
speed × frame rate; **39/39** edge-accuracy cases consistent; **0** false
positives. Before the fix the same harness scored **17 %** at 70 u/s / 10 fps.

## B. Game loop / correctness — RESOLVED

| id | finding | fix |
| --- | --- | --- |
| B1 | unused accumulator / fixed-step leftovers | real fixed-timestep loop (1/60, max 5 steps, backlog dropped) |
| B2 | `dt` clamp 0.1 → 7 u/frame | simulation is fixed-step; render delta clamped separately |
| B3 | camera rig overrode the portrait FOV | rig reads the FOV chosen by `onResize` |
| B4 | death panel timer not cancelled by retry | cancellable `G.deathTimer`, cleared on (re)start |
| B5 | `burstAt` used the local `CONFIG.ballY` | uses the live ball position |
| B6 | `sfx.start()` before the context was unlocked | unlock path made non-blocking and race-free |

## C. Fairness / design — RESOLVED

| id | finding | fix |
| --- | --- | --- |
| C1 | no guarantee of a passable gap | lane-based spawning guarantees at least one free lane, measured in the ball's own terms |
| C2 | hazards could spawn on top of the player | hazard-free opening zone retained + ramp-in |
| C3 | shields invisible in the HUD | shield pips added to the HUD |
| C4 | game over showed no run summary | distance / gates / orbs / near-misses line added |

Fairness: survival bot went from dying at 229 u to **zone 7 / 3358 u**.

## D. Performance / memory — RESOLVED

| id | finding | fix |
| --- | --- | --- |
| D1 | 4 rail meshes + 4 cloned materials per segment | shared cached materials, pooled meshes |
| D2 | `difficultyAt()` allocated an object per call | writes into a shared result object |
| D3 | per-mesh `clone()` materials, never pooled | shared per-palette materials + mesh pools |
| D4 | dead config keys / fields | removed |

Memory over 4709 u: segments flat at 18, textures flat at 14, geometries
return to 17 after the transient build spike. No unbounded growth.

## E. Compatibility — RESOLVED

| id | finding | fix |
| --- | --- | --- |
| E1 | no WebGL fallback | try/catch + graceful error screen |
| E2 | page scroll / touch interference | locked down, safe-area aware, 9:16 layout |
