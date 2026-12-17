/* ============================================================
   GLOW CANYON — procedural canyon world.
   A winding tube aligned to -Z with organic walls, glowing
   floor rails, energy gates, crystals, orbs and obstacles.
   ============================================================ */
import * as THREE from 'three';
import { CONFIG as CFG, difficultyAt, paletteAt } from './config.js';
import { Player } from './player.js';

const diff = difficultyAt;
const pal = paletteAt;

// --- tiny value noise -----------------------------------------------------
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise1(x) {
  const i = Math.floor(x), f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
}
function fbm(x, oct) {
  let v = 0, a = 1, fr = 1, tot = 0;
  for (let i = 0; i < oct; i++) {
    v += noise1(x * fr) * a;
    tot += a; a *= 0.5; fr *= 2.07;
  }
  return v / tot;
}

const TH = () => CFG.thetaSegs;

class World {
  constructor(scene, quality) {
    this.scene = scene;
    this.quality = quality;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.segments = [];
    this.gates = [];
    this.orbs = [];
    this.obstacles = [];
    this.crystals = [];
    this.rngSeed = Math.random() * 1000;
    this.lastIndex = -1;

    this._mats = this._buildMaterials();
    this._geoms = this._buildGeometries();

    // Per-palette materials, cached. Previously every mesh cloned its
    // material (one extra material + one extra program state change per
    // object) and disposed it on recycle. Sharing by (type,palette) keeps
    // memory flat and cuts draw-state churn.
    this._palMats = {};
    // Mesh pools — recycled instead of destroyed and rebuilt.
    this._pools = { crystal: [], orb: [], obstacle: [], ramp: [], rail: [], gate: [] };
    this._buildSky();
    this._buildDust();
    if (scene && scene.fog) {
      const p0 = pal(1);
      scene.fog.color.setHex(p0.a.fog);
    }
  }

  // ------------------------------------------------------------- materials
  _buildMaterials() {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const neon = (op) => new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: op,
      blending: THREE.AdditiveBlending, depthWrite: false });
    return {
      wall: std({ vertexColors: true, roughness: 0.78, metalness: 0.38, side: THREE.DoubleSide }),
      floor: std({ vertexColors: true, roughness: 0.45, metalness: 0.65, side: THREE.DoubleSide }),
      gate: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      gateCore: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      orb: new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
      obstacle: std({ color: 0x2a0e14, emissive: 0xff2b52, emissiveIntensity: 1.8, roughness: 0.35, metalness: 0.55 }),
      obstacleEdge: new THREE.MeshBasicMaterial({ color: 0xff5a7a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: true }),
      crystal: std({ color: 0x200f14, emissive: 0xff7a3a, emissiveIntensity: 1.5, roughness: 0.25, metalness: 0.2, transparent: true, opacity: 0.95 }),
      // two rail tones so the floor keeps its alternating accent rhythm
      strip: neon(0.9),
      strip2: neon(0.9),
      ramp: neon(0.5),
    };
  }

  // ---- shared, cached materials -------------------------------------
  // Shared, cached material for (type, palette). The source materials are
  // white placeholders; each zone recolours its own instance.
  _palMat(type, p) {
    const key = type + ':' + p.id;
    let m = this._palMats[key];
    if (!m) {
      const src = this._mats[type];
      if (!src) return this._mats.strip;      // never crash on a missing key
      m = src.clone();
      if (m.color) {
        const accent = (type === 'gate' || type === 'strip' || type === 'ramp')
          ? p.a.accent : p.a.accent2;
        m.color.setHex(accent);
      }
      this._palMats[key] = m;
    }
    return m;
  }

  // Obstacle/crystal colours are palette driven; keep a shared instance
  // per palette rather than cloning per mesh.
  _obstacleMat(p, accent) {
    const key = 'obs:' + p.id + ':' + (accent ? 1 : 0);
    let m = this._palMats[key];
    if (!m) {
      m = this._mats.obstacle.clone();
      if (accent) m.emissive.setHex(p.accent2);
      this._palMats[key] = m;
    }
    return m;
  }

  // Object pooling: recycled meshes are reused instead of reallocated, so a
  // long run produces no per-frame mesh garbage (and no geometry/material
  // churn — geometry and material stay shared and cached).
  _poolTake(kind, geom, mat) {
    const pool = this._pools[kind];
    const mesh = pool.pop();
    if (mesh) {
      mesh.geometry = geom;
      mesh.material = mat;
      mesh.visible = true;
      mesh.scale.setScalar(1);
      mesh.position.set(0, 0, 0);
      mesh.rotation.set(0, 0, 0);
      return mesh;
    }
    return new THREE.Mesh(geom, mat);
  }

  _poolPut(kind, mesh) {
    if (!mesh) return;
    mesh.visible = false;
    this._pools[kind].push(mesh);
  }

  _buildGeometries() {
    return {
      gateRing: new THREE.TorusGeometry(1, 0.06, 6, 30),
      gateRing2: new THREE.TorusGeometry(1, 0.3, 6, 30),
      orb: new THREE.OctahedronGeometry(0.34, 0),
      obstacle: new THREE.IcosahedronGeometry(1, 0),
      obstacleEdge: new THREE.IcosahedronGeometry(1.08, 0),
      crystal: new THREE.ConeGeometry(0.5, 1.7, 5),
      strip: new THREE.BoxGeometry(0.14, 0.06, 1),
      ramp: new THREE.BoxGeometry(1, 0.14, 1),
    };
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(700, 20, 14);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x07040c) },
        bot: { value: new THREE.Color(0x2a0d08) },
        glow: { value: new THREE.Color(0xff5a2b) },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 bot; uniform vec3 glow; varying vec3 vP;
        void main(){
          float h = normalize(vP).y * 0.5 + 0.5;
          vec3 c = mix(bot, top, pow(h, 0.55));
          float band = exp(-pow((h-0.40)*5.0, 2.0));
          c += glow * band * 0.35;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`
    });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    this.group.add(m);
    this.sky = m;
  }

  _buildDust() {
    const n = this.quality.dust;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 70;
      pos[i * 3 + 1] = Math.random() * 22 - 3;
      pos[i * 3 + 2] = -Math.random() * 140;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.18, color: 0xffa25a, transparent: true, opacity: 0.55,
      map: Player.glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.group.add(this.dust);
  }

  // --------------------------------------------------------- path functions
  pathCenter(z) {
    const d = diff(Math.max(0, -z));
    const s = this.rngSeed;
    // ramp the winding in from a straight start so the spawn is fair
    const ramp = Math.min(1, Math.max(0, -z / 90));
    const x =
      (Math.sin(z * d.freq + s) * d.amp * 0.55 +
      Math.sin(z * d.freq * 2.3 + s * 1.7) * d.amp * 0.28 +
      (fbm(z * 0.008 + s, 3) - 0.5) * 4.0) * ramp;
    return x;
  }
  halfWidth(z) {
    const d = diff(Math.max(0, -z));
    const s = this.rngSeed;
    const wob = (fbm(z * 0.02 + s * 2.1, 2) - 0.5) * 1.6;
    return Math.max(CFG.minHalfWidth, d.halfWidth + wob);
  }
  // gentle continuous descent — the canyon drops as you fly
  pathY(z) {
    const d = Math.max(0, -z);
    return -Math.min(160, d * 0.017);
  }

  // ------------------------------------------------------------ tube build
  _newSegment(i) {
    const L = CFG.segmentLength;
    const z0 = -i * L;
    const z1 = z0 - L;
    const zm = (z0 + z1) / 2;
    const hw = this.halfWidth(zm);
    const px = this.pathCenter(zm);
    const p = pal(Math.floor(-zm / CFG.zoneLength) + 1);

    const cA = new THREE.Color(p.a.wallA).lerp(new THREE.Color(p.b.wallA), p.f);
    const cB = new THREE.Color(p.a.wallB).lerp(new THREE.Color(p.b.wallB), p.f);
    const cC = new THREE.Color(p.a.wallC).lerp(new THREE.Color(p.b.wallC), p.f);
    const cD = new THREE.Color(p.a.accent).lerp(new THREE.Color(p.b.accent), p.f);
    const cAcc2 = new THREE.Color(p.a.accent2).lerp(new THREE.Color(p.b.accent2), p.f);

    const S = TH();
    const centerY = hw * 0.92;
    const pos = [];
    const col = [];
    const nor = [];
    const idx = [];
    const tmp = new THREE.Color();

    for (let v = 0; v <= 1; v++) {
      const z = v === 0 ? z0 : z1;
      const hwv = v === 0 ? this.halfWidth(z0) : this.halfWidth(z1);
      const cy = hwv * 0.92 + this.pathY(z);
      for (let a = 0; a <= S; a++) {
        const th = (a / S) * Math.PI * 2;
        const ct = Math.cos(th), st = Math.sin(th);
        const floorness = Math.max(0, -ct);          // 1 at the floor
        const topness = Math.max(0, ct);
        const lump = (fbm(th * 1.3 + i * 0.7, 3) - 0.5) * 1.7;
        const pinch = 1 - 0.16 * topness;
        const r = hwv * pinch + lump * (0.35 + floorness) + floorness * 0.9;
        const x = st * r;
        const y = cy + ct * r;
        pos.push(x, y, z);
        nor.push(-st, -ct, 0);                        // inward normal

        // strata banding + warm gradient toward the floor
        const band = 0.5 + 0.5 * Math.sin(th * 3.0 + i * 0.45 + r * 0.6);
        tmp.copy(cA).lerp(cB, Math.pow(floorness, 0.55)).lerp(cC, band * 0.35 * floorness);
        // faint warm veins
        const vein = Math.pow(Math.max(0, Math.sin(th * 5.0 + i * 1.3)), 8) * 0.10 * floorness;
        tmp.lerp(cD, vein);
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    const ring = S + 1;
    for (let v = 0; v < 1; v++) {
      for (let a = 0; a < S; a++) {
        const i0 = v * ring + a, i1 = i0 + 1, i2 = i0 + ring, i3 = i2 + 1;
        idx.push(i0, i2, i1, i1, i2, i3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, this._mats.wall);
    mesh.position.set(px, 0, 0);
    this.group.add(mesh);

    // ---- floor slab ----
    const fgeo = new THREE.PlaneGeometry(hw * 2.4, L + 0.4, 8, 1);
    fgeo.rotateX(-Math.PI / 2);
    const fpos = fgeo.attributes.position;
    const fcol = new Float32Array(fpos.count * 3);
    const cF = new THREE.Color(p.a.floor).lerp(new THREE.Color(p.b.floor), p.f);
    for (let k = 0; k < fpos.count; k++) {
      const u = Math.abs(fpos.getX(k)) / (hw * 1.2);
      tmp.copy(cF).lerp(cD, Math.max(0, 1 - u) * 0.18);
      fcol[k * 3] = tmp.r; fcol[k * 3 + 1] = tmp.g; fcol[k * 3 + 2] = tmp.b;
    }
    fgeo.setAttribute('color', new THREE.Float32BufferAttribute(fcol, 3));
    const floor = new THREE.Mesh(fgeo, this._mats.floor);
    floor.position.set(px, 0.03 + this.pathY(zm), zm);
    this.group.add(floor);

    // ---- glowing floor rails + wall light veins ----
    // One material per palette (shared) and one mesh per strip: 4 draws/seg
    // down from 4 materials + 4 meshes built from scratch each recycle.
    const rails = [];
    const railMats = [
      this._palMat('strip', p),
      this._palMat('strip2', p)
    ];
    // two tones so the floor keeps its alternating accent rhythm
    railMats[0].color.copy(cD);
    railMats[1].color.copy(cAcc2);
    const railDefs = [
      { x: -hw * 0.55, y: 0.10, sx: 1.0, rz: 0 },
      { x:  hw * 0.55, y: 0.10, sx: 1.0, rz: 0 },
      { x: -hw * 0.90, y: hw * 0.52, sx: 1.1, rz: -0.18 },
      { x:  hw * 0.90, y: hw * 0.52, sx: 1.1, rz:  0.18 },
    ];
    for (let k = 0; k < railDefs.length; k++) {
      const d = railDefs[k];
      const rail = this._poolTake('rail', this._geoms.strip, railMats[k % 2]);
      rail.position.set(px + d.x, d.y + this.pathY(zm), zm);
      rail.scale.set(d.sx, 1, L + 0.5);
      rail.rotation.z = d.rz;
      this.group.add(rail);
      rails.push(rail);
    }

    const seg = { i, z0, z1, hw, px, mesh, floor, rails };
    this.segments.push(seg);
    this._populate(seg, p, cD, cAcc2);
    return seg;
  }

  _populate(seg, p, cD, cAcc2) {
    const i = seg.i;
    const L = CFG.segmentLength;
    const zm = (seg.z0 + seg.z1) / 2;
    const dist = -zm;
    const d = diff(dist);
    const hw = seg.hw;
    const px = seg.px;
    const safe = dist < 70;          // no hazards right at the spawn
    const yOff = this.pathY(zm);

    // ---- crystals jutting from the walls ----
    const nCry = this.quality.crystals;
    for (let k = 0; k < nCry; k++) {
      if (Math.random() > 0.7) continue;
      const side = Math.random() < 0.5 ? -1 : 1;
      const th = side > 0 ? Math.PI * 0.30 : Math.PI * 0.70;
      const r = hw * (0.88 + Math.random() * 0.16);
      const c = this._poolTake('crystal', this._geoms.crystal, this._palMat('crystal', p));
      c.position.set(
        px + Math.sin(th) * r,
        hw * 0.55 + Math.random() * hw * 0.9 + yOff,
        zm + (Math.random() - 0.5) * L
      );
      c.rotation.set((Math.random() - 0.5) * 0.7, Math.random() * 6, (Math.random() - 0.5) * 0.7);
      c.scale.setScalar(0.5 + Math.random() * 1.2);
      this.group.add(c);
      this.crystals.push(c);
    }

    // ---- score gates ----
    if (!safe && i > 1 && dist % CFG.gateEvery < L) {
      const R = Math.max(1.5, hw - CFG.ballRadius - 0.6);
      const ring = this._poolTake('gate', this._geoms.gateRing, this._palMat('gate', p));
      const ring2 = this._poolTake('gate', this._geoms.gateRing2, this._palMat('gateCore', p));
      ring.position.set(px, CFG.ballY + yOff, zm);
      ring2.position.copy(ring.position);
      ring.scale.setScalar(R);
      ring2.scale.setScalar(R);
      this.group.add(ring); this.group.add(ring2);
      this.gates.push({ z: zm, x: px, R, ring, ring2, passed: false });

      if (d.doubleGates && Math.random() < 0.4) {
        const r2 = this._poolTake('gate', this._geoms.gateRing, this._palMat('gate', p));
        r2.position.set(px, CFG.ballY + yOff, zm - L * 0.55);
        r2.scale.setScalar(R * 0.78);
        this.group.add(r2);
        this.gates.push({ z: zm - L * 0.55, x: px, R: R * 0.78, ring: r2, ring2: r2, passed: false });
      }
    }

    // ---- collectible orbs ----
    if (!safe && i > 2 && dist % CFG.orbEvery < L && Math.random() < 0.85) {
      const lane = (Math.random() - 0.5) * Math.max(1, hw - 1.4) * 1.2;
      const orb = this._poolTake('orb', this._geoms.orb, this._palMat('orb', p));
      orb.position.set(px + lane, CFG.ballY + (Math.random() - 0.5) * 1.4 + yOff, zm);
      this.group.add(orb);
      this.orbs.push({ z: zm, x: px + lane, y: orb.position.y, mesh: orb, taken: false, spin: Math.random() * 6 });
    }

    // ---- obstacles ----
    // Guarantee at least one passable lane. We measure the corridor in the
    // ball's own terms (halfWidth - ballRadius) so "passable" means passable
    // for the player, not merely that the obstacle fits inside the walls.
    const nObs = !safe && Math.random() < d.obstacleDensity * 0.7
      ? (d.doubleGates && Math.random() < 0.4 ? 2 : 1) : 0;
    if (nObs > 0) {
      const playWidth = Math.max(0.01, hw - CFG.ballRadius);
      const laneCount = 3;
      const laneW = (playWidth * 2) / laneCount;
      const taken = new Array(laneCount).fill(false);
      const order = [0, 1, 2].sort(() => Math.random() - 0.5);
      for (let k = 0; k < nObs; k++) {
        // pick a lane that keeps a neighbour free (never fill two adjacent)
        let lane = order[k];
        if (taken[lane] || (taken[(lane + 1) % laneCount] && taken[(lane + laneCount - 1) % laneCount])) {
          lane = order.findIndex(t => !taken[t]);
          if (lane < 0) break;
        }
        taken[lane] = true;
        const laneX = -playWidth + laneW * (lane + 0.5);
        const laneJitter = (Math.random() - 0.5) * Math.max(0, laneW - 2.2);
        const scale = 0.9 + Math.random() * 1.3;
        const o = this._poolTake('obstacle', this._geoms.obstacle, this._obstacleMat(p, k === 1));
        // the wireframe edge is a shared-geometry child; only re-add on reuse
        if (!o.children.length) {
          const edge = new THREE.Mesh(this._geoms.obstacleEdge, this._mats.obstacleEdge);
          edge.scale.setScalar(1.02);
          o.add(edge);
        }
        o.rotation.set(0, 0, 0);
        const oz = zm - L * (0.3 + Math.random() * 0.4);
        o.position.set(px + laneX + laneJitter, CFG.ballY + this.pathY(oz), oz);
        o.scale.setScalar(scale);
        o.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        this.group.add(o);
        this.obstacles.push({
          z: oz, x: o.position.x, y: o.position.y,
          // previous-frame centre, so a moving hazard's own travel is swept too
          px: o.position.x, py: o.position.y, pz: oz,
          // hitbox matches the visual circumradius (icosahedron radius = 1),
          // previously it was 5% smaller than what the player could see
          r: scale * 1.0,
          mesh: o, hit: false, spent: false, nearCounted: false,
          moveAmp: d.movingObstacles ? (Math.random() - 0.5) * 2.0 : 0,
          moveSpeed: 0.6 + Math.random() * 1.4,
          baseX: o.position.x, phase: Math.random() * 6
        });
      }
    }

    // ---- ramp glow decal ----
    if ((-zm) % CFG.rampEvery < L && Math.random() < 0.5) {
      const ramp = this._poolTake('ramp', this._geoms.ramp, this._palMat('ramp', p));
      ramp.position.set(px, 0.12 + yOff, zm);
      ramp.scale.set(hw * 1.1, 1, 2.4);
      this.group.add(ramp);
      this.decals = this.decals || [];
      this.decals.push(ramp);
    }
  }

  // ---------------------------------------------------------------- update
  update(playerZ, dt, t) {
    const L = CFG.segmentLength;
    const need = Math.floor(-playerZ / L) + CFG.visibleSegments;
    while (this.lastIndex < need) {
      this.lastIndex++;
      if (this.lastIndex >= 0) this._newSegment(this.lastIndex);
    }
    const cutoff = playerZ + L * 2;

    while (this.segments.length && this.segments[0].z0 > cutoff) {
      const s = this.segments.shift();
      this.group.remove(s.mesh); this.group.remove(s.floor);
      s.mesh.geometry.dispose(); s.floor.geometry.dispose();   // unique per segment
      for (const r of s.rails) { this.group.remove(r); this._poolPut('rail', r); }
    }
    const drop = (arr, fn) => {
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i].z > cutoff) { fn(arr[i]); arr.splice(i, 1); }
      }
    };
    drop(this.gates, g => {
      this.group.remove(g.ring); this._poolPut('gate', g.ring);
      if (g.ring2 && g.ring2 !== g.ring) { this.group.remove(g.ring2); this._poolPut('gate', g.ring2); }
    });
    drop(this.orbs, o => { this.group.remove(o.mesh); this._poolPut('orb', o.mesh); });
    drop(this.obstacles, o => { this.group.remove(o.mesh); this._poolPut('obstacle', o.mesh); });
    // position-based objects (crystals / decals) use .position.z
    for (let i = this.crystals.length - 1; i >= 0; i--) {
      const c = this.crystals[i];
      if (c.position.z > cutoff) {
        this.group.remove(c); this._poolPut('crystal', c); this.crystals.splice(i, 1);
      }
    }
    if (this.decals) {
      for (let i = this.decals.length - 1; i >= 0; i--) {
        const d = this.decals[i];
        if (d.position.z > cutoff) {
          this.group.remove(d); this._poolPut('ramp', d); this.decals.splice(i, 1);
        }
      }
    }

    const spin = t;
    for (const g of this.gates) {
      g.ring.rotation.z += dt * 0.9;
      if (g.ring2 !== g.ring) g.ring2.rotation.z -= dt * 0.55;
      const s = g.R * (1 + Math.sin(t * 3 + g.z) * 0.02);
      g.ring.scale.setScalar(s);
    }
    for (const o of this.orbs) {
      if (o.taken) continue;
      o.spin += dt * 2.6;
      o.mesh.rotation.y = o.spin;
      o.mesh.rotation.x = o.spin * 0.6;
      o.mesh.position.y = o.y + Math.sin(t * 2.2 + o.z) * 0.2;
    }
    for (const o of this.obstacles) {
      // remember where the hazard was at the start of this frame
      o.px = o.x; o.py = o.y; o.pz = o.z;
      if (o.moveAmp) {
        o.mesh.position.x = o.baseX + Math.sin(t * o.moveSpeed + o.phase) * o.moveAmp;
        o.x = o.mesh.position.x;
      }
      o.mesh.rotation.x += dt * 0.7;
      o.mesh.rotation.y += dt * 0.9;
    }
    // crystals share one material per palette: pulse it once, not per mesh
    this._crystalPulse = 1.1 + Math.sin(t * 2) * 0.45;
    for (const k in this._palMats) {
      if (k.indexOf('crystal:') === 0) this._palMats[k].emissiveIntensity = this._crystalPulse;
    }
    if (this.dust) {
      this.dust.rotation.y += dt * 0.02;
      this.dust.position.z = playerZ * 0.92;
    }
    if (this.sky) this.sky.position.z = playerZ;
  }

  applyZonePalette(zone, scene) {
    const p = pal(zone);
    const fog = new THREE.Color(p.a.fog).lerp(new THREE.Color(p.b.fog), p.f);
    const skyTop = new THREE.Color(p.a.sky).lerp(new THREE.Color(p.b.sky), p.f);
    const glow = new THREE.Color(p.a.accent).lerp(new THREE.Color(p.b.accent), p.f);
    if (scene && scene.fog) scene.fog.color.copy(fog);
    if (this.sky) {
      this.sky.material.uniforms.top.value.copy(skyTop);
      this.sky.material.uniforms.bot.value.copy(fog.clone().multiplyScalar(1.6));
      this.sky.material.uniforms.glow.value.copy(glow);
    }
    if (this.dust) this.dust.material.color.copy(new THREE.Color(p.a.dust).lerp(new THREE.Color(p.b.dust), p.f));
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }
}

export { World };
