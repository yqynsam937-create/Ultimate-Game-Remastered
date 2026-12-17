# GLOW CANYON — test harness

Headless Chrome (Puppeteer) QA for the game. Everything here runs the real
built files in a real browser; nothing is mocked.

## Setup

```bash
cd tests
npm install          # installs puppeteer (downloads a Chromium build)
```

Start the game on a local server from the repository root:

```bash
cd .. && python3 -m http.server 8080
```

## Run

| command | what it proves |
| --- | --- |
| `node test.js` | full functional suite (menu, controls, pause, retry, scoring, resize, reduced motion) + console/page errors |
| `node collision2.js` | hazard collision matrix, edge-accuracy sweep, false-positive controls |
| `node collision.js` | speed × frame-rate tunneling regression |
| `node fair.js normal` | survival bot — is the opening actually fair? |
| `node fair.js ghost` | with unlimited shields — does the run go the distance? |
| `node leak.js` | renderer memory bounds over a long run |
| `node standalone.js` | the single-file build boots over `file://` |

Set `GC_URL` to point at any deployment, e.g.:

```bash
GC_URL=https://<owner>.github.io/Ultimate-Game-Remastered/ node test.js
```

Results are written next to each script (`collision-matrix.json`,
`collision-result.json`, `shots/`).
