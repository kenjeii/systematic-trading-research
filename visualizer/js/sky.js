/* Deep Space backdrop with subtle cosmic gradient (漸變) and multi-layer starfield:
   - Rich pitch-black space void (#000000) with a deep radial midnight gradient
     and an ultra-faint diagonal cosmic dust band so the darkness has real depth.
   - 3-tier starfield: distant pinpoints, twinkling mid-stars, and rare crisp
     4-point sparkle stars (pure white base, rare antique gold).
   - Occasional silent shooting star gliding across deep space.
   - Subtle real-gold zenith gleam at equity highs; fine white rain in storms. */
(function () {
  const TP = window.TP;

  class Sky {
    constructor(canvas) {
      this.canvas = canvas;
      this.storm = 0; this.stormTarget = 0;
      this.glow = 0; this.glowTarget = 0;
      this.t = 0;

      // 3-tier deep-space stars
      this.stars = Array.from({ length: 240 }, (_, i) => {
        const tier = i < 170 ? 0 : i < 225 ? 1 : 2; // 0=distant, 1=mid, 2=sparkle
        return {
          x: Math.random(),
          y: Math.random(),
          r: tier === 0 ? (0.25 + Math.random() * 0.45) : tier === 1 ? (0.7 + Math.random() * 0.55) : (1.1 + Math.random() * 0.5),
          tier,
          p: Math.random() * 6.283,
          s: 0.35 + Math.random() * 1.1,
          gold: Math.random() < (tier === 2 ? 0.25 : 0.07),
          drift: (tier + 1) * 0.0008,
        };
      });

      // Occasional silent shooting stars
      this.meteors = [];
      this.nextMeteor = 3.5 + Math.random() * 5;

      // Fine crisis-regime rain
      this.drops = Array.from({ length: 140 }, () => ({
        x: Math.random(), y: Math.random(), l: 8 + Math.random() * 14, v: 0.48 + Math.random() * 0.45,
      }));
    }

    set(storm, glow) { this.stormTarget = storm; this.glowTarget = glow; }

    frame(dt) {
      this.t += dt;
      this.storm = TP.damp(this.storm, this.stormTarget, 0.8, dt);
      this.glow = TP.damp(this.glow, this.glowTarget, 0.6, dt);
      const { ctx, w, h } = TP.fitCanvas(this.canvas);
      const s = this.storm;

      // 1) Deep-space radial gradient (漸變): pitch-black outer void → deep cosmic core
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      bg.addColorStop(0, s > 0.5 ? "#08090d" : "#0b0d14");
      bg.addColorStop(0.45, "#040508");
      bg.addColorStop(1, "#000000");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 2) Whisper-faint diagonal cosmic dust / deep nebula gradient
      ctx.save();
      const neb = ctx.createLinearGradient(0, h * 0.15, w, h * 0.85);
      neb.addColorStop(0, "rgba(255,255,255,0)");
      neb.addColorStop(0.42, `rgba(180,195,220,${0.028 * (1 - 0.5 * s)})`);
      neb.addColorStop(0.54, `rgba(201,151,56,${0.018 * (1 - 0.7 * s)})`);
      neb.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();

      // 3) Subtle real-gold zenith gleam at equity highs (special event)
      if (this.glow > 0.01) {
        const rg = ctx.createRadialGradient(w * 0.5, 0, 10, w * 0.5, 0, Math.max(w, h) * 0.55);
        rg.addColorStop(0, `rgba(201, 151, 56, ${0.075 * this.glow * (1 - s)})`);
        rg.addColorStop(1, "rgba(201, 151, 56, 0)");
        ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
      }

      // 4) 3-tier starfield with subtle drift & 4-point cross-sparkles
      for (const st of this.stars) {
        st.x = (st.x + st.drift * dt * 0.25) % 1;
        const sx = st.x * w, sy = st.y * h;
        const tw = 0.5 + 0.5 * Math.sin(this.t * st.s + st.p);
        const a = (st.tier === 0 ? (0.1 + 0.35 * tw) : st.tier === 1 ? (0.22 + 0.55 * tw) : (0.45 + 0.5 * tw)) * (1 - 0.7 * s);
        const col = st.gold ? `rgba(201,151,56,${a})` : `rgba(255,255,255,${a})`;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(sx, sy, st.r, 0, 6.283); ctx.fill();

        // Crisp 4-point star sparkle on tier-2 bright stars
        if (st.tier === 2 && tw > 0.45) {
          const arm = (3.5 + tw * 4.5) * st.r;
          ctx.strokeStyle = st.gold ? `rgba(221,169,72,${a * 0.55})` : `rgba(255,255,255,${a * 0.5})`;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(sx - arm, sy); ctx.lineTo(sx + arm, sy);
          ctx.moveTo(sx, sy - arm); ctx.lineTo(sx, sy + arm);
          ctx.stroke();
        }
      }

      // 5) Silent shooting stars gliding across space
      this.nextMeteor -= dt;
      if (this.nextMeteor <= 0 && s < 0.5) {
        this.nextMeteor = 6 + Math.random() * 9;
        const fromLeft = Math.random() < 0.65;
        this.meteors.push({
          x: (fromLeft ? 0.1 + Math.random() * 0.5 : 0.4 + Math.random() * 0.5) * w,
          y: (0.04 + Math.random() * 0.32) * h,
          vx: (fromLeft ? 1 : -1) * (240 + Math.random() * 180),
          vy: 90 + Math.random() * 90,
          life: 1,
          gold: this.glow > 0.5 || Math.random() < 0.25,
        });
      }
      this.meteors = this.meteors.filter((m) => {
        m.life -= dt * 1.15;
        if (m.life <= 0) return false;
        m.x += m.vx * dt; m.y += m.vy * dt;
        const tail = 0.14;
        const tx = m.x - m.vx * tail, ty = m.y - m.vy * tail;
        const mg = ctx.createLinearGradient(m.x, m.y, tx, ty);
        const rgb = m.gold ? "221,169,72" : "255,255,255";
        mg.addColorStop(0, `rgba(${rgb},${m.life * 0.75})`);
        mg.addColorStop(1, `rgba(${rgb},0)`);
        ctx.strokeStyle = mg; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tx, ty); ctx.stroke();
        return true;
      });

      // 6) Fine silver-white rain during crisis regimes
      if (s > 0.02) {
        ctx.strokeStyle = `rgba(255,255,255,${0.14 * s})`; ctx.lineWidth = 0.85;
        ctx.beginPath();
        for (const d of this.drops) {
          d.y += d.v * dt * 0.9; d.x -= d.v * dt * 0.1;
          if (d.y > 1.05) { d.y = -0.05; d.x = Math.random() * 1.1; }
          if (d.x < -0.05) d.x += 1.1;
          const x = d.x * w, y = d.y * h;
          ctx.moveTo(x, y); ctx.lineTo(x - d.l * 0.11, y + d.l);
        }
        ctx.stroke();
      }
    }
  }
  TP.Sky = Sky;
})();
