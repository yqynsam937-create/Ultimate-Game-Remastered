/* ============================================================
   GLOW CANYON — procedural WebAudio engine
   No external assets: SFX + ambient electronic music are
   synthesized in real time with the Web Audio API.
   ============================================================ */
const A = {
    ctx: null,
    master: null,
    musicGain: null,
    sfxGain: null,
    muted: false,
    ready: false,
    _musicTimer: null,
    _noiseBuf: null,
    _padNodes: [],
  };

  // ---- storage -------------------------------------------------------------
  const KEY = 'glowcanyon.audio';
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (typeof s.muted === 'boolean') A.muted = s.muted;
  } catch (e) { /* ignore */ }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ muted: A.muted })); } catch (e) {}
  }

  // ---- init ----------------------------------------------------------------
  let initPromise = null;
  function ensure() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      A.ctx = new AC();
      A.master = A.ctx.createGain();
      A.master.gain.value = A.muted ? 0 : 0.9;
      A.master.connect(A.ctx.destination);

      A.musicGain = A.ctx.createGain();
      A.musicGain.gain.value = 0.5;
      A.musicGain.connect(A.master);

      A.sfxGain = A.ctx.createGain();
      A.sfxGain.gain.value = 0.85;
      A.sfxGain.connect(A.master);

      // gentle master compressor so nothing clips harshly
      const comp = A.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 22;
      comp.ratio.value = 8;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      A.master.disconnect();
      A.master.connect(comp);
      comp.connect(A.ctx.destination);

      A._noiseBuf = makeNoiseBuffer();
      A.ready = true;
      return true;
    })();
    return initPromise;
  }

  function makeNoiseBuffer() {
    const len = A.ctx.sampleRate * 1.2;
    const buf = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  async function resume() {
    const ok = await ensure();
    if (ok && A.ctx.state === 'suspended') {
      // never let a blocked/slow AudioContext freeze the game
      const timeout = new Promise(r => setTimeout(r, 400));
      try { await Promise.race([A.ctx.resume(), timeout]); } catch (e) {}
    }
    return ok;
  }

  // ---- helpers -------------------------------------------------------------
  function env(g, t0, pts) {
    // pts: [ [dt, value], ... ]
    g.gain.cancelScheduledValues(t0);
    g.gain.setValueAtTime(0.0001, t0);
    let last = 0.0001;
    for (const [dt, v] of pts) {
      const val = Math.max(v, 0.0001);
      if (val > last) g.gain.linearRampToValueAtTime(val, t0 + dt);
      else g.gain.exponentialRampToValueAtTime(val, t0 + dt);
      last = val;
    }
  }

  function osc(type, freq, t0, dur, gainPts, dest, detune) {
    const o = A.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (detune) o.detune.value = detune;
    const g = A.ctx.createGain();
    env(g, t0, gainPts);
    o.connect(g);
    g.connect(dest || A.sfxGain);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
    return o;
  }

  function noise(t0, dur, gainPts, filterType, freq, q, dest) {
    const src = A.ctx.createBufferSource();
    src.buffer = A._noiseBuf;
    src.loop = true;
    const f = A.ctx.createBiquadFilter();
    f.type = filterType || 'bandpass';
    f.frequency.setValueAtTime(freq || 1200, t0);
    f.Q.value = q || 1;
    const g = A.ctx.createGain();
    env(g, t0, gainPts);
    src.connect(f); f.connect(g); g.connect(dest || A.sfxGain);
    src.start(t0); src.stop(t0 + dur + 0.05);
    return { src, f, g };
  }

  // ---- SFX -----------------------------------------------------------------
  const SFX = {
    ui() {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      osc('triangle', 720, t, 0.09, [[0.01, 0.25], [0.09, 0.001]]);
      osc('sine', 1080, t + 0.02, 0.07, [[0.01, 0.12], [0.07, 0.001]]);
    },
    start() {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      [440, 660, 880, 1320].forEach((f, i) =>
        osc('triangle', f, t + i * 0.07, 0.22, [[0.01, 0.2], [0.22, 0.001]]));
      noise(t, 0.5, [[0.02, 0.06], [0.5, 0.001]], 'highpass', 2000, 0.7);
    },
    whoosh() {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      const n = noise(t, 0.55, [[0.05, 0.22], [0.55, 0.001]], 'bandpass', 500, 0.8);
      n.f.frequency.exponentialRampToValueAtTime(2600, t + 0.4);
    },
    pickup() {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      osc('sine', 900, t, 0.12, [[0.005, 0.22], [0.12, 0.001]]);
      osc('sine', 1350, t + 0.05, 0.14, [[0.005, 0.2], [0.14, 0.001]]);
      osc('sine', 1800, t + 0.1, 0.16, [[0.005, 0.15], [0.16, 0.001]]);
    },
    nearMiss() {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      const n = noise(t, 0.3, [[0.01, 0.14], [0.3, 0.001]], 'highpass', 1400, 0.6);
      osc('sine', 260, t, 0.25, [[0.01, 0.12], [0.25, 0.001]]);
    },
    bump() {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      const o = osc('sawtooth', 140, t, 0.28, [[0.005, 0.3], [0.28, 0.001]]);
      o.frequency.exponentialRampToValueAtTime(60, t + 0.25);
      noise(t, 0.22, [[0.01, 0.2], [0.22, 0.001]], 'lowpass', 700, 0.7);
    },
    crash() {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      const n = noise(t, 0.9, [[0.01, 0.4], [0.9, 0.001]], 'lowpass', 900, 0.6);
      n.f.frequency.exponentialRampToValueAtTime(120, t + 0.7);
      const o = osc('sawtooth', 220, t, 0.8, [[0.01, 0.35], [0.8, 0.001]]);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.7);
      osc('sine', 70, t, 0.9, [[0.01, 0.3], [0.9, 0.001]]);
      // glassy shards
      for (let i = 0; i < 6; i++) {
        const dt = 0.05 + Math.random() * 0.35;
        osc('triangle', 1200 + Math.random() * 2200, t + dt, 0.25,
          [[0.005, 0.06], [0.25, 0.001]]);
      }
    },
    levelUp() {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      [523, 659, 784, 1046, 1318].forEach((f, i) =>
        osc('triangle', f, t + i * 0.08, 0.3, [[0.01, 0.16], [0.3, 0.001]]));
    },
    shield() {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      osc('sine', 520, t, 0.35, [[0.02, 0.2], [0.35, 0.001]]);
      osc('sine', 780, t + 0.12, 0.35, [[0.02, 0.16], [0.35, 0.001]]);
    }
  };

  // ---- ambient music -------------------------------------------------------
  // Slow evolving pad + arpeggio + sub pulse. Tempo scales with game speed.
  const Music = {
    playing: false,
    step: 0,
    bpm: 96,
    intensity: 0.35,
    _stepDur: 60 / 96 / 2, // eighth notes
    _nextTime: 0,
    _schedId: null,
    scale: [0, 3, 5, 7, 10],          // minor pentatonic
    root: 110,                         // A2
    chords: [[0, 3, 7], [5, 8, 12], [3, 7, 10], [7, 10, 14]],

    note(semi, oct) {
      return this.root * Math.pow(2, oct + semi / 12);
    },

    start() {
      if (!A.ready || this.playing) return;
      this.playing = true;
      this.step = 0;
      this._nextTime = A.ctx.currentTime + 0.1;
      this._schedule();
    },
    stop() {
      this.playing = false;
      if (this._schedId) { clearTimeout(this._schedId); this._schedId = null; }
    },
    setIntensity(v) { this.intensity = Math.max(0.2, Math.min(1, v)); },
    setTempo(bpm) { this.bpm = bpm; this._stepDur = 60 / bpm / 2; },

    _schedule() {
      if (!this.playing || !A.ready) return;
      const ahead = 0.12;
      while (this._nextTime < A.ctx.currentTime + ahead) {
        this._playStep(this.step, this._nextTime);
        this._nextTime += this._stepDur;
        this.step++;
      }
      this._schedId = setTimeout(() => this._schedule(), 25);
    },

    _playStep(s, t) {
      const g = A.musicGain;
      const bar = Math.floor(s / 8) % 4;
      const chord = this.chords[bar];

      // ---- pad at bar start (long, evolving) ----
      if (s % 8 === 0) {
        const dur = this._stepDur * 8;
        chord.forEach((semi, i) => {
          const f = this.note(semi, i === 0 ? 1 : 2);
          const o = A.ctx.createOscillator();
          o.type = i === 0 ? 'sawtooth' : 'triangle';
          o.frequency.value = f;
          o.detune.value = (i - 1) * 6;
          const flt = A.ctx.createBiquadFilter();
          flt.type = 'lowpass';
          flt.frequency.setValueAtTime(400 + this.intensity * 700, t);
          flt.frequency.linearRampToValueAtTime(300 + this.intensity * 900, t + dur);
          const gg = A.ctx.createGain();
          env(gg, t, [[0.6, 0.0], [1.4, 0.05 + this.intensity * 0.03], [dur - 0.6, 0.04], [dur, 0.0]]);
          o.connect(flt); flt.connect(gg); gg.connect(g);
          o.start(t); o.stop(t + dur + 0.1);
        });
        // sub bass root
        const sub = A.ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.value = this.note(chord[0], 0);
        const sg = A.ctx.createGain();
        env(sg, t, [[0.05, 0.10], [dur * 0.5, 0.07], [dur, 0.0]]);
        sub.connect(sg); sg.connect(g);
        sub.start(t); sub.stop(t + dur + 0.1);
      }

      // ---- arpeggio (adds energy with intensity) ----
      if (this.intensity > 0.45 && s % 2 === 0) {
        const seq = [0, 1, 2, 1, 0, 2, 1, 2];
        const idx = seq[(s / 2) % 8 | 0];
        const f = this.note(chord[idx] + 12, 2);
        const o = A.ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = f;
        const flt = A.ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(1200 + this.intensity * 2200, t);
        flt.frequency.exponentialRampToValueAtTime(500, t + 0.22);
        const gg = A.ctx.createGain();
        env(gg, t, [[0.005, 0.045 * this.intensity], [0.22, 0.001]]);
        o.connect(flt); flt.connect(gg); gg.connect(g);
        o.start(t); o.stop(t + 0.3);
      }

      // ---- kick pulse ----
      if (s % 4 === 0 && this.intensity > 0.55) {
        const o = A.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(120, t);
        o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
        const gg = A.ctx.createGain();
        env(gg, t, [[0.005, 0.16 * this.intensity], [0.18, 0.001]]);
        o.connect(gg); gg.connect(g);
        o.start(t); o.stop(t + 0.25);
      }

      // ---- hat shimmer ----
      if (s % 2 === 1 && this.intensity > 0.65) {
        const src = A.ctx.createBufferSource();
        src.buffer = A._noiseBuf;
        const f = A.ctx.createBiquadFilter();
        f.type = 'highpass'; f.frequency.value = 7000;
        const gg = A.ctx.createGain();
        env(gg, t, [[0.003, 0.02 * this.intensity], [0.05, 0.001]]);
        src.connect(f); f.connect(gg); gg.connect(g);
        src.start(t); src.stop(t + 0.08);
      }
    }
  };

  // ---- public --------------------------------------------------------------
export const GCAudio = {
  unlock: resume,
  sfx: SFX,
  music: Music,
  setMuted(m) {
    A.muted = !!m;
    save();
    if (A.master) {
      const t = A.ctx.currentTime;
      A.master.gain.cancelScheduledValues(t);
      A.master.gain.linearRampToValueAtTime(m ? 0 : 0.9, t + 0.15);
    }
  },
  isMuted() { return A.muted; },
  get ready() { return A.ready; }
};
