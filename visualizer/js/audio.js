/* Classic tactile ball-bouncing sound engine (Web Audio, zero audio files).
   No background music or chords — just crisp, woody/glassy ball-bounce "tok"
   acoustics with strict cooldown & polyphony limits so rapid hits never clip
   or explode. */
(function () {
  const TP = window.TP;

  const MIN_COOLDOWN_MS = 70;   // hard floor between any two bounce sounds
  const MAX_VOICES = 4;         // cap simultaneous overlapping bounce voices
  const WINDOW_MS = 1000;       // rolling 1-second burst cap
  const MAX_PER_SECOND = 10;    // never more than 10 bounce sounds per second

  class BounceAudio {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.volume = 0.55;
      this.storm = 0;
      this.lastPlay = 0;
      this.activeVoices = 0;
      this.recent = [];
    }

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = 0;

      // Brickwall-style safety limiter so sound can never clip/explode
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 8;
      comp.attack.value = 0.002;
      comp.release.value = 0.08;

      this.master.connect(comp).connect(ctx.destination);
      this._clickBuf = this._makeClickBuffer();
    }

    _makeClickBuffer() {
      const ctx = this.ctx;
      const len = Math.floor(ctx.sampleRate * 0.012);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
      }
      return buf;
    }

    async setEnabled(on) {
      if (on) this.init();
      if (!this.ctx) return false;
      this.enabled = on;
      if (on && this.ctx.state !== "running") await this.ctx.resume();
      this.master.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.06);
      return on;
    }

    setVolume(v) {
      this.volume = v;
      if (this.ctx && this.enabled) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
    }

    setStorm(amount) {
      this.storm = amount;
    }

    _canPlay() {
      if (!this.ctx || !this.enabled) return false;
      const now = performance.now();
      if (now - this.lastPlay < MIN_COOLDOWN_MS) return false;
      if (this.activeVoices >= MAX_VOICES) return false;
      while (this.recent.length && now - this.recent[0] > WINDOW_MS) this.recent.shift();
      if (this.recent.length >= MAX_PER_SECOND) return false;
      this.lastPlay = now;
      this.recent.push(now);
      return true;
    }

    /* Classic ball-bounce sound: short pitched body ("tok/pop") + crisp micro click.
       velocity: 0..1, pan: -1..1, pitchScale: ~1.0 (lead) or ~1.35 (small marble). */
    bounce(velocity = 0.6, pan = 0, pitchScale = 1.0, wallKey = 0) {
      if (!this._canPlay()) return;
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const v = TP.clamp(velocity, 0.12, 1);

      // Subtle natural variation per wall & speed (classic ping-pong / wooden marble feel)
      const baseFreq = (290 + (wallKey % 7) * 26 + v * 90) * pitchScale * (0.97 + Math.random() * 0.06);

      const out = ctx.createGain();
      const peak = (0.14 + 0.24 * v);
      out.gain.setValueAtTime(0.0001, t);
      out.gain.linearRampToValueAtTime(peak, t + 0.003);
      out.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

      // 1) Hollow resonant body with rapid downward pitch bend (classic bounce "tok")
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq * 1.45, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq, t + 0.022);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.82, t + 0.09);

      // 2) Crisp contact transient (filtered noise burst)
      const click = ctx.createBufferSource();
      click.buffer = this._clickBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = baseFreq * 3.8;
      bp.Q.value = 2.2;
      const clickGain = ctx.createGain();
      clickGain.gain.value = 0.28 * v;

      osc.connect(out);
      click.connect(bp).connect(clickGain).connect(out);

      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = TP.clamp(pan, -0.85, 0.85);
        out.connect(p).connect(this.master);
      } else {
        out.connect(this.master);
      }

      this.activeVoices++;
      osc.onended = () => { this.activeVoices = Math.max(0, this.activeVoices - 1); };
      osc.start(t);
      click.start(t);
      osc.stop(t + 0.105);
    }

    // Compatibility hooks for Garden / Analytics rebalance events (same classic bounce + cooldown)
    tradeDay(notes) {
      if (!notes || !notes.length) return;
      const n = notes[0];
      this.bounce(n.velocity * 0.7, n.pan || 0, n.up ? 1.15 : 0.88, n.key || 0);
    }
    chime(key, velocity = 0.5, up = true, pan = 0) {
      this.bounce(velocity, pan, up ? 1.15 : 0.88, key);
    }
    highNote() { this.bounce(0.45, 0, 1.35, 5); }
    lowNote() { this.bounce(0.4, 0, 0.78, 0); }
  }

  TP.audio = new BounceAudio();
})();
