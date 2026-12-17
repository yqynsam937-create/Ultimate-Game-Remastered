/* ============================================================
   GLOW CANYON — DOM UI / HUD controller
   ============================================================ */
const $ = (id) => document.getElementById(id);

  class UI {
    constructor() {
      this.el = {
        hud: $('hud'), menu: $('menu'), pause: $('pause'), gameover: $('gameover'),
        countdown: $('countdown'), countNum: $('count-num'),
        score: $('score'), bestHud: $('best-hud'), bestMenu: $('best-menu'),
        levelNum: $('level-num'), mult: $('mult'), progress: $('progress-fill'),
        combo: $('combo-pop'), banner: $('event-banner'), flash: $('flash'),
        pauseScore: $('pause-score'), goScore: $('go-score'), goBest: $('go-best'),
        goZone: $('go-zone'), goGap: $('go-gap'), newBest: $('new-best'),
        goStats: $('go-stats'),
        steerHint: $('steer-hint'),
        shields: $('hud-shields'),
        icoOn: $('ico-sound-on'), icoOff: $('ico-sound-off'),
      };
      this._lastScore = 0;
      this._comboTimer = null;
      this._bannerTimer = null;
    }

    show(name) {
      for (const k of ['hud', 'menu', 'pause', 'gameover', 'countdown']) {
        this.el[k].classList.toggle('active', k === name);
      }
    }
    showHUDOnly() {
      this.show('hud');
    }
    hideAll() {
      for (const k of ['hud', 'menu', 'pause', 'gameover', 'countdown']) {
        this.el[k].classList.remove('active');
      }
    }

    setScore(v, best) {
      const s = Math.floor(v);
      if (s !== this._lastScore) {
        this.el.score.textContent = s.toLocaleString('en-US');
        this._lastScore = s;
      }
      this.el.bestHud.textContent = Math.floor(best).toLocaleString('en-US');
      this.el.bestMenu.textContent = Math.floor(best).toLocaleString('en-US');
    }

    setLevel(z) { this.el.levelNum.textContent = z; }

    setMultiplier(m) {
      const el = this.el.mult;
      if (el.textContent !== 'x' + m) {
        el.textContent = 'x' + m;
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
      }
    }

    setProgress(f) { this.el.progress.style.width = (f * 100).toFixed(1) + '%'; }

    // shield pips — hidden entirely when the player has no shield
    setShields(n, max) {
      const el = this.el.shields;
      if (!el) return;
      if (n <= 0) { el.style.display = 'none'; return; }
      el.style.display = 'flex';
      const want = '◆'.repeat(n) + '◇'.repeat(Math.max(0, max - n));
      if (el.textContent !== want) el.textContent = want;
    }

    popCombo(text) {
      const el = this.el.combo;
      el.textContent = text;
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
      clearTimeout(this._comboTimer);
      this._comboTimer = setTimeout(() => el.classList.remove('show'), 850);
    }

    banner(text) {
      const el = this.el.banner;
      el.textContent = text;
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
      clearTimeout(this._bannerTimer);
      this._bannerTimer = setTimeout(() => el.classList.remove('show'), 1650);
    }

    flash(intensity, ms) {
      const el = this.el.flash;
      el.style.transition = 'none';
      el.style.opacity = String(Math.min(1, intensity));
      requestAnimationFrame(() => {
        el.style.transition = `opacity ${ms}ms ease-out`;
        el.style.opacity = '0';
      });
    }

    countdownStep(n) {
      const el = this.el.countNum;
      el.textContent = n > 0 ? String(n) : 'GO';
      el.classList.remove('pulse');
      void el.offsetWidth;
      el.classList.add('pulse');
    }

    gameOver(stats) {
      this.el.goScore.textContent = Math.floor(stats.score).toLocaleString('en-US');
      this.el.goBest.textContent = Math.floor(stats.best).toLocaleString('en-US');
      this.el.goZone.textContent = stats.zone;
      this.el.goGap.textContent = stats.gap || '—';
      this.el.newBest.classList.toggle('show', !!stats.newBest);
      // run summary line
      const d = this.el.goStats;
      if (d) {
        d.textContent =
          `${Math.floor(stats.distance || 0).toLocaleString('en-US')} m  ·  ` +
          `${stats.gates || 0} gates  ·  ${stats.orbs || 0} orbs  ·  ` +
          `${stats.nearMisses || 0} near misses`;
      }
      this.show('gameover');
    }

    pauseScore(v) { this.el.pauseScore.textContent = Math.floor(v).toLocaleString('en-US'); }

    setMuted(m) {
      this.el.icoOn.style.display = m ? 'none' : 'block';
      this.el.icoOff.style.display = m ? 'block' : 'none';
    }

    steerHint(show) { this.el.steerHint.classList.toggle('show', show); }
}

export const GCUI = new UI();
