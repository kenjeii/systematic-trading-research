/* The portfolio garden: every holding is a softly breathing orb whose size is
   its weight. Rebalances send streams of light from what is sold to what is
   bought, and ripples bloom where capital lands. */
(function () {
  const TP = window.TP;

  class Garden {
    constructor(canvas) {
      this.canvas = canvas; this.orbs = []; this.particles = []; this.ripples = []; this.t = 0; this.hover = null;
      canvas.addEventListener("pointermove", (e) => { const r = canvas.getBoundingClientRect(); this.hover = { x: e.clientX - r.left, y: e.clientY - r.top }; });
      canvas.addEventListener("pointerleave", () => (this.hover = null));
    }

    setModel(model, S) {
      this.model = model; this.S = S; this.particles = []; this.ripples = [];
      let syms = S.symbols.filter((s) => S.maxAbsW[s] >= 0.005);
      if (!syms.length) syms = ["__PORTFOLIO__"];
      const order = (sym) => { const a = model.assetMap[sym]; return a ? a.index : 999; };
      syms.sort((a, b) => order(a) - order(b));
      const centers = syms.filter((s) => model.assetMap[s]?.group === "Cash");
      const ring = syms.filter((s) => !centers.includes(s));
      this.orbs = syms.map((sym, k) => {
        const a = model.assetMap[sym] || { symbol: "Portfolio", label: S.name, color: S.color, group: "" };
        const isCenter = centers.includes(sym) || sym === "__PORTFOLIO__";
        let ang = 0, rad = 0;
        if (isCenter) { const ci = centers.indexOf(sym); ang = ci * 2.4; rad = centers.length > 1 ? 0.1 : 0; }
        else { const ri = ring.indexOf(sym); ang = -Math.PI / 2 + (ri / ring.length) * Math.PI * 2; rad = 0.34; }
        return { sym, asset: a, ang, rad, isCenter, w: 0, shown: 0, x: 0, y: 0, r: 0, seed: k * 2.13 + 1, key: a.index ?? k, flash: 0 };
      });
      this.orbBySym = Object.fromEntries(this.orbs.map((o) => [o.sym, o]));
    }

    onTradeDay(i, intensity = 1) {
      const S = this.S, trades = S.tradesByDay.get(i); if (!trades) return [];
      const eqv = i > 0 ? S.eq[i - 1] : S.initial;
      const sells = trades.filter((t) => t.side === "sell" && this.orbBySym[t.symbol]);
      const buys = trades.filter((t) => t.side !== "sell" && this.orbBySym[t.symbol]);
      const cash = this.orbs.find((o) => o.isCenter) || null;
      const srcs = sells.length ? sells.map((t) => ({ o: this.orbBySym[t.symbol], v: t.notional || 1 })) : cash ? [{ o: cash, v: 1 }] : [];
      const dsts = buys.length ? buys.map((t) => ({ o: this.orbBySym[t.symbol], v: t.notional || 1 })) : cash ? [{ o: cash, v: 1 }] : [];
      const total = trades.reduce((a, t) => a + Math.abs(t.notional || 0), 0);
      const turn = eqv > 0 ? total / eqv : 0.05;
      const count = Math.round(TP.clamp(turn * 160, 3, 36) * intensity);
      const sv = srcs.reduce((a, s) => a + s.v, 0), dv = dsts.reduce((a, s) => a + s.v, 0);
      const pick = (arr, sum) => { let r = Math.random() * sum; for (const s of arr) { r -= s.v; if (r <= 0) return s.o; } return arr[arr.length - 1].o; };
      if (srcs.length && dsts.length) {
        for (let k = 0; k < count && this.particles.length < 260; k++) {
          const a = pick(srcs, sv), b = pick(dsts, dv);
          if (a === b) continue;
          this.particles.push({ a, b, t: -Math.random() * 0.6, sp: 0.45 + Math.random() * 0.35, bend: (Math.random() - 0.5) * 0.9, size: 1.2 + Math.random() * 1.6 });
        }
      }
      trades.forEach((t) => {
        const o = this.orbBySym[t.symbol]; if (!o) return;
        const rel = eqv > 0 ? Math.abs(t.notional || 0) / eqv : 0.02;
        if (rel < 0.002) return;
        o.flash = 1;
        this.ripples.push({ o, r: 0, life: 1, color: t.side === "sell" ? [255, 255, 255] : [201, 151, 56], strength: TP.clamp(rel * 12, 0.25, 1) });
      });
      // sound notes (one per asset, biggest first)
      const W = this.canvas.clientWidth || 1;
      return trades.filter((t) => this.orbBySym[t.symbol]).sort((a, b) => Math.abs(b.notional || 0) - Math.abs(a.notional || 0))
        .map((t) => { const o = this.orbBySym[t.symbol]; return { key: o.key, up: t.side !== "sell", velocity: TP.clamp((Math.abs(t.notional || 0) / eqv) * 8, 0.15, 1), pan: (o.x / W) * 2 - 1 }; });
    }

    draw(x, dt) {
      const S = this.S; if (!S) return;
      this.t += dt;
      const { ctx, w, h } = TP.fitCanvas(this.canvas);
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, R = Math.min(w, h);
      const ry = Math.max(38, Math.min(h / 2 - 44, h * 0.36));
      const rx = Math.max(72, Math.min(w / 2 - 66, ry * 1.65));
      const maxR = TP.clamp(Math.min(w, h) * 0.145, 16, 46);

      // guide ring (hairline white)
      ctx.strokeStyle = "rgba(255,255,255,0.09)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, 6.283); ctx.stroke();

      // update orbs
      for (const o of this.orbs) {
        const target = o.sym === "__PORTFOLIO__" ? 1 : S.weightAt(o.sym, Math.min(x, this.model.n - 1));
        o.w = target;
        o.shown = TP.damp(o.shown, target, 5, dt);
        const drift = 4;
        const scale = o.rad / 0.34;
        o.x = cx + Math.cos(o.ang) * rx * scale + TP.noise(this.t * 0.5, o.seed) * drift;
        o.y = cy + Math.sin(o.ang) * ry * scale + TP.noise(this.t * 0.45, o.seed + 4) * drift;
        const breath = 1 + 0.035 * Math.sin(this.t * (2 * Math.PI / 6.5) + o.seed);
        o.r = Math.max(0, Math.sqrt(Math.abs(o.shown)) * maxR * breath);
        o.flash = Math.max(0, o.flash - dt * 0.8);
      }

      // particles (light flowing from sold to bought)
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      this.particles = this.particles.filter((p) => {
        p.t += dt * p.sp;
        if (p.t < 0) return true;
        if (p.t >= 1) return false;
        const e = TP.ease(p.t);
        const mx = (p.a.x + p.b.x) / 2 + (p.b.y - p.a.y) * p.bend, my = (p.a.y + p.b.y) / 2 - (p.b.x - p.a.x) * p.bend;
        const px = (1 - e) * (1 - e) * p.a.x + 2 * (1 - e) * e * mx + e * e * p.b.x;
        const py = (1 - e) * (1 - e) * p.a.y + 2 * (1 - e) * e * my + e * e * p.b.y;
        const c = TP.mixRgb([255, 255, 255], [201, 151, 56], e);
        const alpha = Math.sin(Math.PI * p.t) * 0.85;
        ctx.fillStyle = TP.rgba(c, alpha);
        ctx.beginPath(); ctx.arc(px, py, p.size * 1.3, 0, 6.283); ctx.fill();
        return true;
      });
      ctx.restore();

      // ripples
      this.ripples = this.ripples.filter((rp) => {
        rp.life -= dt * 0.55; rp.r += dt * 60;
        if (rp.life <= 0) return false;
        ctx.strokeStyle = TP.rgba(rp.color, rp.life * 0.5 * rp.strength); ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(rp.o.x, rp.o.y, rp.o.r + rp.r, 0, 6.283); ctx.stroke();
        return true;
      });

      // orbs: pure white base, flashes real metallic gold on rebalance event
      let hovered = null;
      for (const o of this.orbs) {
        const col = o.flash > 0.08 ? TP.mixRgb([255, 255, 255], [201, 151, 56], Math.min(1, o.flash)) : [255, 255, 255];
        const short = o.shown < -0.002;
        if (Math.abs(o.shown) < 0.004) {
          ctx.setLineDash([2, 4]); ctx.strokeStyle = TP.rgba(col, 0.25);
          ctx.beginPath(); ctx.arc(o.x, o.y, 6.5, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = "rgba(158,152,140,0.45)"; ctx.font = "10px Inter, Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
          ctx.fillText(o.asset.symbol, o.x, o.y + 10);
        } else {
          ctx.fillStyle = TP.rgba(col, 0.94);
          ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.283); ctx.fill();
          if (short) { ctx.setLineDash([3, 3]); ctx.strokeStyle = "rgba(245,242,235,0.7)"; ctx.stroke(); ctx.setLineDash([]); }
          ctx.textAlign = "center";
          const inside = o.r > 19;
          ctx.fillStyle = inside ? "#09090b" : "#f5f2eb";
          ctx.font = `600 ${inside ? Math.min(13.5, 9 + o.r * 0.12) : 10.5}px Inter, Segoe UI, sans-serif`;
          ctx.textBaseline = inside ? "alphabetic" : "top";
          const ly = inside ? o.y + 1 : o.y + o.r + 5;
          ctx.fillText(o.sym === "__PORTFOLIO__" ? "Portfolio" : o.asset.symbol, o.x, ly);
          ctx.font = `${inside ? 10 : 9.5}px Inter, Segoe UI, sans-serif`;
          ctx.fillStyle = inside ? "rgba(9,9,11,0.72)" : "rgba(158,152,140,0.88)";
          ctx.textBaseline = "top";
          ctx.fillText(TP.fmtPct(o.shown, 1), o.x, inside ? o.y + 4 : ly + 12);
        }
        if (this.hover && Math.hypot(this.hover.x - o.x, this.hover.y - o.y) < Math.max(o.r, 12)) hovered = o;
      }

      // caption for hovered orb
      if (hovered && hovered.sym !== "__PORTFOLIO__") {
        const a = hovered.asset, i = Math.min(Math.floor(x), this.model.n - 1);
        const price = a.prices ? a.prices[i] : null;
        let txt = `${a.symbol} · ${a.label} · ${a.group} · weight ${TP.fmtPct(hovered.w, 1)}`;
        if (price != null) txt += ` · ${price.toFixed(2)}`;
        ctx.font = "11px Inter, Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        const tw = ctx.measureText(txt).width + 18;
        ctx.fillStyle = "rgba(10,20,36,0.8)"; TP.roundRect(ctx, cx - tw / 2, h - 28, tw, 22, 9); ctx.fill();
        ctx.fillStyle = "#e6eef7"; ctx.fillText(txt, cx, h - 17);
      }
    }
  }

  TP.Garden = Garden;
})();
