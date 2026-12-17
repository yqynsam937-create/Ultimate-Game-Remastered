/* ============================================================
   GLOW CANYON — camera rig, bloom post-processing, screen shake
   ============================================================ */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

class CameraRig {
    constructor(camera, cfg) {
      this.cam = camera;
      this.cfg = cfg;
      this.shake = 0;
      this.shakeDecay = 3.2;
      this.pos = new THREE.Vector3(0, cfg.camHeight, cfg.camBack);
      this.look = new THREE.Vector3(0, cfg.ballY, -10);
      this.targetPos = new THREE.Vector3();
      this.targetLook = new THREE.Vector3();
      this.fovBase = 62;
      this.fovKick = 0;
    }

    addShake(amount) { this.shake = Math.min(1.4, this.shake + amount); }
    kickFov(v) { this.fovKick = Math.max(this.fovKick, v); }

    update(dt, ballPos, pathX, speed, dead, yOff = 0) {
      const c = this.cfg;
      this.targetPos.set(
        pathX * 0.55 + ballPos.x * 0.45,
        c.camHeight + yOff,
        ballPos.z + c.camBack
      );
      this.targetLook.set(
        pathX * 0.7 + ballPos.x * 0.3,
        c.ballY + yOff,
        ballPos.z - c.camLookAhead
      );
      const kp = 1 - Math.pow(1 - c.camLerp, dt * 60);
      const kl = 1 - Math.pow(1 - c.lookLerp, dt * 60);
      this.pos.lerp(this.targetPos, kp);
      this.look.lerp(this.targetLook, kl);

      // shake
      let sx = 0, sy = 0, sz = 0;
      if (this.shake > 0.001) {
        const t = performance.now() * 0.001;
        const s = this.shake * this.shake;
        sx = Math.sin(t * 47.3) * 0.45 * s;
        sy = Math.cos(t * 39.7) * 0.35 * s;
        sz = Math.sin(t * 53.1) * 0.3 * s;
        this.shake = Math.max(0, this.shake - dt * this.shakeDecay);
      }
      this.cam.position.set(this.pos.x + sx, this.pos.y + sy, this.pos.z + sz);
      this.cam.lookAt(this.look.x + sx * 0.4, this.look.y + sy * 0.4, this.look.z);

      // FOV widens with speed
      const targetFov = this.fovBase + Math.min(16, speed * 0.22) + this.fovKick;
      this.cam.fov += (targetFov - this.cam.fov) * Math.min(1, 5 * dt);
      this.cam.updateProjectionMatrix();
      this.fovKick = Math.max(0, this.fovKick - dt * 30);

      if (dead) {
        // pull back + up a touch on death
        this.cam.position.z += dt * 2;
        this.cam.position.y += dt * 1.2;
      }
    }
  }

  // ---- Bloom pipeline -----------------------------------------------------
  function createBloom(renderer, scene, camera, quality) {
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const composer = new EffectComposer(renderer, rt);
    const scenePass = new RenderPass(scene, camera);
    composer.addPass(scenePass);

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(size.x, size.y),
      quality.bloomStrength,   // strength
      quality.bloomRadius,     // radius
      quality.bloomThreshold   // threshold
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    return {
      composer, bloom,
      setSize(w, h) { composer.setSize(w, h); bloom.setSize(w, h); },
      render(dt) { composer.render(dt); }
    };
  }

export { CameraRig, createBloom };
