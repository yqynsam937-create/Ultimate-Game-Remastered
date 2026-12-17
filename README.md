# GLOW CANYON — Ultimate Game Remastered

A fast, neon **endless runner** for the browser: a glowing light-ball rolls
endlessly down a procedurally generated 3D canyon. Steer, thread the energy
gates, grab orbs, and survive an ever-narrowing, ever-faster descent.

Built with **Three.js**, plain ES modules, and **zero build step and zero
runtime dependencies** — everything (including Three.js) is vendored in this
repository, so the game runs fully offline and straight from GitHub Pages.

![genre](https://img.shields.io/badge/genre-endless%20runner-2ee6ff) ![engine](https://img.shields.io/badge/engine-Three.js%20r160-ff5a24) ![deps](https://img.shields.io/badge/runtime%20deps-0-7ff0ff)

---

## ▶ Play

**Live (GitHub Pages):** <https://yqynsam937-create.github.io/Ultimate-Game-Remastered/>

No install, no build. Open the URL on a phone or a desktop and press **PLAY**.

---

## ▶ Run it locally

The project is a static site. Any static file server works.

```bash
# from this directory
python3 -m http.server 8080
# then open http://localhost:8080
```

or with Node:

```bash
npx serve .
```

### Opening `index.html` directly (double-click)

Browsers block ES modules over `file://`, so the multi-file version needs a
server. For a double-click / offline build use the bundled single file:

```
GLOW-CANYON-standalone.html
```

It has all CSS, JS and Three.js inlined and works straight from disk.

---

## 🎮 Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Steer left / right | `◀` `▶` or `A` `D` | drag anywhere |
| Pause / resume | `Esc` or `P` | pause button (top right) |
| Mute | mute button | mute button |
| Start / retry | click or `Enter` | tap |

The ball steers on its own momentum — it is not on rails. You can be pushed
into a wall and must recover.

---

## ✨ What's in the game

- **Procedural canyon** — an endless winding tube generated as you play, with
  organic warm walls, glowing floor rails and light veins.
- **Infinite zones** — the palette, corridor width, curvature and speed all
  change every `520` units. Zone 1 is a gentle warm copper canyon; later zones
  are narrower, faster and recolour.
- **Continuous swept collision** — hazards are tested against the ball's whole
  motion *segment* each frame, so nothing can be skipped at high speed or low
  frame rate (see [docs/AUDIT.md](docs/AUDIT.md)).
- **Fair spawns** — every obstacle row guarantees at least one passable lane,
  measured in the ball's own terms, and the opening `70 m` is hazard-free.
- **Scoring** — distance trickle plus bonus pickups, with a progressive
  multiplier (`x1 → x4 → x8 → … → x512`) that grows through gates and resets on
  a hit. Best score is saved locally.
- **Shields** — orbs occasionally grant a shield; a shield absorbs one hit.
- **Effects** — UnrealBloom, additive light trail, particle bursts, camera
  shake, FOV kick, screen flash, light-explosion death, haptics on mobile.
- **Audio** — fully synthesised SFX and a generative ambient score (Web Audio,
  no audio files). Mute persists.
- **Performance** — fixed-timestep simulation, allocation-free hot loop, pooled
  meshes, shared cached materials, automatic quality tiers, reduced-motion
  mode, capped pixel ratio on small screens.

---

## 🛠 Project layout

```
index.html                 entry point (import map → vendored three)
styles.css                 HUD, menus, overlays, responsive 9:16 layout
js/
  main.js                  game state machine, loop, collisions, scoring, input
  collision.js             swept segment-vs-sphere collision (no allocation)
  world.js                 procedural canyon, hazards, pooling, palettes
  player.js                ball, trail, particles, shields, steering
  effects.js               camera rig + bloom composer
  audio.js                 synthesised SFX + generative music
  ui.js                    DOM HUD / menu controller
  config.js                all tuning values, difficulty curve, palettes
vendor/three/              three.js r160 + postprocessing addons (vendored)
GLOW-CANYON-standalone.html  single-file offline build
docs/AUDIT.md              the defect register and what was fixed
```

---

## ⚙ Technologies

- **Three.js r160** — rendering, bloom post-processing (`EffectComposer`,
  `UnrealBloomPass`, `OutputPass`).
- **Vanilla JavaScript ES modules** — no framework, no bundler at runtime.
- **Web Audio API** — all sound is synthesised at runtime.
- **LocalStorage** — best score, mute, and reduced-motion preference.

---

## 🚀 Deployment (GitHub Pages)

This repository deploys automatically with **GitHub Actions**. Every push to
`main` rebuilds nothing (there is nothing to build) and publishes the static
files to Pages.

The workflow lives in [.github/workflows/deploy.yml](.github/workflows/deploy.yml).

### One-time setup

1. In the repo: **Settings → Pages → Build and deployment → Source**:
   choose **GitHub Actions**.
2. Push to `main`. The **Deploy to Pages** workflow runs and publishes.
3. The game is then live at
   `https://yqynsam937-create.github.io/Ultimate-Game-Remastered/`.

The workflow first verifies that every asset the page references actually
exists, so a missing file fails the deploy instead of shipping a broken page.

### Paths

All asset references are **relative** (`./vendor/three/...`, `./js/...`), so
the site works at a project sub-path as well as on a custom domain. No base
path needs configuring.

### Manual deploy (optional)

```bash
npx gh-pages -d .
```

---

## ✅ Testing

A headless Puppeteer harness lives in [`tests/`](tests/) — it runs the real
built files in a real browser and produced the numbers in
[docs/QA.md](docs/QA.md).

```bash
cd tests && npm install
cd .. && python3 -m http.server 8080     # in a second terminal
cd tests && node test.js                 # functional suite
cd tests && node collision2.js           # hazard collision matrix
```

Point it at the live deployment with `GC_URL`:

```bash
GC_URL=https://yqynsam937-create.github.io/Ultimate-Game-Remastered/ node test.js
```

## 🎯 Tuning

Everything gameplay-related lives in `js/config.js` — speeds, corridor width,
difficulty curve, spawn density, score values, multipliers, and the six zone
palettes. Edit and reload; there is no build step.

---

## 📄 License

MIT — see [LICENSE](LICENSE).
