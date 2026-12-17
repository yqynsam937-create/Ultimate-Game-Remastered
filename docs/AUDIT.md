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
