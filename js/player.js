/* ============================================================
   GLOW CANYON — player ball: movement, trail, particles,
   shields, invulnerability, crash visuals.
   ============================================================ */
import * as THREE from 'three';

const V = () => new THREE.Vector3();

  class Player {
    constructor(scene, cfg, quality) {
      this.cfg = cfg;
      this.scene = scene;
      this.quality = quality;

      this.pos = V();          // x, y, z (y set from baseY each frame)
      this.prev = V();         // position at the previous simulation step (swept collision)
      this.prevLateral = 0;
      this.baseY = cfg.ballY;
      this.velX = 0;
      this.lateral = 0;        // smoothed lateral position
      this.alive = true;
      this.invuln = 0;
      this.shields = cfg.shieldHits;
      this.shieldRegen = 0;
      this.distance = 0;
      this.tilt = 0;           // forward tilt
      this.bank = 0;           // roll from steering
      this.dead = false;
      this.deathT = 0;

      this._buildBall();
      this._buildTrail();
      this._buildParticles();
      this._buildShield();
      this._buildLightRig();
    }

    // ---------------------------------------------------------------- meshes
    _buildBall() {
      const g = new THREE.Group();
      this.ball = g;

      const geo = new THREE.SphereGeometry(this.cfg.ballRadius, 28, 22);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x0a1a22,
        emissive: 0x2ee6ff,
        emissiveIntensity: 2.4,
        roughness: 0.22,
        metalness: 0.35,
      });
      this.core = new THREE.Mesh(geo, mat);
      this.core.castShadow = false;
      g.add(this.core);

      // inner bright shell
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(this.cfg.ballRadius * 0.62, 18, 14),
        new THREE.MeshBasicMaterial({ color: 0xeaffff })
      );
      this.core.add(shell);

      // glow sprite halo
      const haloTex = makeGlowTexture('rgba(46,230,255,1)');
      const haloMat = new THREE.SpriteMaterial({
        map: haloTex, color: 0x7ff0ff, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9
      });
      this.halo = new THREE.Sprite(haloMat);
      this.halo.scale.setScalar(this.cfg.ballRadius * 4.6);
      g.add(this.halo);

      this.scene.add(g);
    }

    _buildTrail() {
      const n = this.quality.trail;
      this.trailN = n;
      const pos = new Float32Array(n * 3);
      const age = new Float32Array(n);      // 0 = newest
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('age', new THREE.BufferAttribute(age, 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          colorA: { value: new THREE.Color(0x2ee6ff) },
          colorB: { value: new THREE.Color(0xff3d8b) },
          opacity: { value: 1.0 },
        },
        vertexShader: `
          attribute float age;
          varying float vAge;
          void main(){
            vAge = age;
            vec4 mv = modelViewMatrix * vec4(position,1.0);
            gl_Position = projectionMatrix * mv;
            float dist = max(0.6, -mv.z);
            gl_PointSize = clamp((1.0-age) * 30.0 * (6.0 / dist), 0.0, 42.0);
          }`,
        fragmentShader: `
          uniform vec3 colorA; uniform vec3 colorB; uniform float opacity;
          varying float vAge;
          void main(){
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv);
            float a = smoothstep(0.5, 0.0, d);
            vec3 col = mix(colorA, colorB, vAge);
            gl_FragColor = vec4(col, a * (1.0 - vAge) * opacity);
            #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
      });
      this.trail = new THREE.Points(geo, mat);
      this.trail.frustumCulled = false;
      this.scene.add(this.trail);
      this._trailIdx = 0;
      for (let i = 0; i < n; i++) { pos[i * 3 + 1] = -9999; }
    }

    _buildParticles() {
      const n = this.quality.particles;
      this.pN = n;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const vel = new Float32Array(n * 3);
      const life = new Float32Array(n);   // remaining
      const maxl = new Float32Array(n);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.34, vertexColors: true, transparent: true, opacity: 0.95,
        map: makeGlowTexture('rgba(255,255,255,1)'),
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
      });
      this.particles = new THREE.Points(geo, mat);
      this.particles.frustumCulled = false;
      this.scene.add(this.particles);
      this.pVel = vel; this.pLife = life; this.pMax = maxl;
      this.pCursor = 0;
      for (let i = 0; i < n; i++) { pos[i * 3 + 1] = -9999; life[i] = 0; }
    }

    _buildShield() {
      const geo = new THREE.IcosahedronGeometry(this.cfg.ballRadius * 1.9, 1);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7ff0ff, wireframe: true, transparent: true, opacity: 0.0,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.shieldMesh = new THREE.Mesh(geo, mat);
      this.ball.add(this.shieldMesh);
    }

    _buildLightRig() {
      this.light = new THREE.PointLight(0x35e0ff, 16, 24, 1.8);
      this.ball.add(this.light);
      this.light.position.set(0, 0.4, 0);

      this.spot = new THREE.SpotLight(0x66f0ff, 12, 32, Math.PI / 7, 0.5, 1.4);
      this.spot.position.set(0, 1.2, -1.0);
      this.ball.add(this.spot);
      this.spot.target.position.set(0, -1, 8);
      this.ball.add(this.spot.target);
    }

    // ---------------------------------------------------------------- api
    reset() {
      this.baseY = this.cfg.ballY;
      this.pos.set(0, this.cfg.ballY, 0);
      this.prev.copy(this.pos);
      this.prevLateral = 0;
      this.velX = 0; this.lateral = 0;
      this.alive = true; this.dead = false; this.invuln = 0;
      this.shields = this.cfg.shieldHits;
      this.distance = 0; this.tilt = 0; this.bank = 0;
      this.shieldRegen = 0;
      this._trailIdx = 0;
      const p = this.trail.geometry.attributes.position.array;
      for (let i = 0; i < this.trailN; i++) p[i * 3 + 1] = -9999;
      const pp = this.particles.geometry.attributes.position.array;
      for (let i = 0; i < this.pN; i++) { pp[i * 3 + 1] = -9999; this.pLife[i] = 0; }
      this.ball.visible = true;
      this.halo.visible = true;
      this.core.visible = true;
    }

    steer(input, dt, halfWidth, center = 0) {
      // input: -1..1
      const target = input * this.cfg.steerSpeed;
      // critically damped approach
      this.velX += (target - this.velX) * Math.min(1, this.cfg.steerDamp * dt);
      if (Math.abs(input) < 0.02) {
        // ease back toward the canyon centre
        this.velX += (center - this.lateral) * this.cfg.steerReturn * dt * 0.5;
      }
      this.lateral += this.velX * dt;
      const lim = halfWidth - this.cfg.ballRadius;
      const lo = center - lim, hi = center + lim;
      if (this.lateral > hi) { this.lateral = hi; this.velX *= -0.25; }
      if (this.lateral < lo) { this.lateral = lo; this.velX *= -0.25; }
      this.pos.x = this.lateral;
      this.bank += ((-this.velX * 0.06) - this.bank) * Math.min(1, 8 * dt);
    }

    update(dt, speed) {
      if (!this.alive) { this._updateDeath(dt); return; }
      this.distance += speed * dt;
      this.pos.z = -this.distance;
      this.pos.y = this.baseY;
      this.pos.x = this.lateral;

      if (this.invuln > 0) this.invuln -= dt;
      if (this.shields < this.cfg.shieldHits) {
        this.shieldRegen += dt;
        if (this.shieldRegen > 6) { this.shields++; this.shieldRegen = 0; }
      }

      // forward tilt grows with speed
      const targetTilt = Math.min(this.cfg.downTiltMax, speed * 0.0032);
      this.tilt += (targetTilt - this.tilt) * Math.min(1, 4 * dt);

      this.ball.position.copy(this.pos);
      this.ball.rotation.x = this.tilt;
      this.ball.rotation.z = this.bank;

      // pulse
      const t = performance.now() * 0.001;
      const pulse = 1 + Math.sin(t * 6) * 0.03;
      this.core.scale.setScalar(pulse);
      this.halo.material.opacity = 0.75 + Math.sin(t * 6) * 0.12;
      this.halo.scale.setScalar(this.cfg.ballRadius * (4.5 + Math.sin(t * 4) * 0.35));
      this.light.intensity = 15 + Math.sin(t * 6) * 2.5;

      // invuln flicker
      const fl = this.invuln > 0 ? (Math.sin(t * 40) * 0.5 + 0.5) : 1;
      this.core.material.emissiveIntensity = 2.4 * (0.6 + 0.4 * fl);
      this.halo.material.opacity *= (0.4 + 0.6 * fl);

      // shield visual
      const sm = this.shieldMesh.material;
      if (this.shields > 0) {
        sm.opacity = Math.min(0.5, sm.opacity + dt * 3);
        this.shieldMesh.rotation.y += dt * 0.8;
        this.shieldMesh.rotation.x += dt * 0.3;
      } else {
        sm.opacity = Math.max(0, sm.opacity - dt * 3);
      }

      this._pushTrail();
      this._emitTrailParticles(dt, speed);
    }

    _pushTrail() {
      const a = this.trail.geometry.attributes.position.array;
      const ages = this.trail.geometry.attributes.age.array;
      // shift ages
      for (let i = 0; i < this.trailN; i++) ages[i] = Math.min(1, ages[i] + 0.02);
      const i = this._trailIdx % this.trailN;
      a[i * 3] = this.pos.x;
      a[i * 3 + 1] = this.pos.y - 0.05;
      a[i * 3 + 2] = this.pos.z + this.cfg.ballRadius * 0.6;
      ages[i] = 0;
      this._trailIdx++;
      this.trail.geometry.attributes.position.needsUpdate = true;
      this.trail.geometry.attributes.age.needsUpdate = true;
    }

    spawnParticle(x, y, z, vx, vy, vz, color, life) {
      const i = this.pCursor % this.pN;
      this.pCursor++;
      const p = this.particles.geometry.attributes.position.array;
      const c = this.particles.geometry.attributes.color.array;
      p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
      this.pVel[i * 3] = vx; this.pVel[i * 3 + 1] = vy; this.pVel[i * 3 + 2] = vz;
      this.pLife[i] = life; this.pMax[i] = life;
      c[i * 3] = ((color >> 16) & 255) / 255;
      c[i * 3 + 1] = ((color >> 8) & 255) / 255;
      c[i * 3 + 2] = (color & 255) / 255;
      this.particles.geometry.attributes.color.needsUpdate = true;
    }

    _emitTrailParticles(dt, speed) {
      const rate = this.quality.trailEmit; // per frame-ish
      const count = Math.random() < rate ? 1 : 0;
      for (let k = 0; k < count; k++) {
        const r = this.cfg.ballRadius;
        this.spawnParticle(
          this.pos.x + (Math.random() - 0.5) * r,
          this.pos.y + (Math.random() - 0.5) * r,
          this.pos.z + r * 0.8 + Math.random() * 1.5,
          (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 1.2 + 0.5,
          speed * 0.35 + Math.random() * 2,
          Math.random() < 0.6 ? 0x35e0ff : 0xff5cb0,
          0.5 + Math.random() * 0.5
        );
      }
    }

    explode() {
      if (!this.alive) return;
      this.alive = false;
      this.dead = true;
      this.deathT = 0;
      this.ball.visible = false;
      // big burst
      const n = Math.min(this.pN, this.quality.explosion);
      for (let i = 0; i < n; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const sp = 4 + Math.random() * 16;
        this.spawnParticle(
          this.pos.x, this.pos.y, this.pos.z,
          Math.sin(ph) * Math.cos(th) * sp,
          Math.cos(ph) * sp,
          Math.sin(ph) * Math.sin(th) * sp,
          [0x2ee6ff, 0xffffff, 0xff3d8b, 0xffb03a][i % 4],
          0.8 + Math.random() * 1.1
        );
      }
    }

    _updateDeath(dt) {
      this.deathT += dt;
      this.halo.visible = false;
      // keep particles sim running
    }

    updateParticles(dt) {
      const p = this.particles.geometry.attributes.position.array;
      for (let i = 0; i < this.pN; i++) {
        if (this.pLife[i] <= 0) continue;
        this.pLife[i] -= dt;
        if (this.pLife[i] <= 0) { p[i * 3 + 1] = -9999; continue; }
        p[i * 3] += this.pVel[i * 3] * dt;
        p[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
        p[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
        this.pVel[i * 3 + 1] += 1.2 * dt; // slight upward drift
      }
      this.particles.geometry.attributes.position.needsUpdate = true;
    }

    dispose() {
      this.scene.remove(this.ball);
      this.scene.remove(this.trail);
      this.scene.remove(this.particles);
    }
  }

  // shared glow texture
  let _glowTex = null;
  function makeGlowTexture(inner) {
    if (_glowTex) return _glowTex;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner);
    g.addColorStop(0.25, 'rgba(180,250,255,0.85)');
    g.addColorStop(0.55, 'rgba(80,200,255,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    _glowTex = new THREE.CanvasTexture(c);
    return _glowTex;
  }
Player.glowTexture = () => makeGlowTexture('rgba(46,230,255,1)');

export { Player };
