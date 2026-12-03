/* Equity + drawdown chart with a gently following camera, and the timeline scrubber. */
(function () {
  const TP = window.TP;

  class EquityChart {
    constructor(canvas, tooltip) {
      this.canvas = canvas; this.tooltip = tooltip; this.hover = null;
      this.xMax = null; this.yLo = null; this.yHi = null; this.ddLo = -0.05; this.t = 0;
      canvas.addEventListener("pointermove", (e) => { const r = canvas.getBoundingClientRect(); this.hover = { x: e.clientX - r.left, y: e.clientY - r.top }; });
      canvas.addEventListener("pointerleave", () => { this.hover = null; this.tooltip.classList.add("hidden"); });
    }

    setModel(model) { this.model = model; this.xMax = null; this.yLo = this.yHi = null; this.ddLo = -0.05; }

    draw(x, dt, o) {
      const m = this.model; if (!m) return;
      this.t += dt;
      const { ctx, w, h } = TP.fitCanvas(this.canvas);
      ctx.clearRect(0, 0, w, h);
      const n = m.n, cur = Math.min(Math.floor(x), n - 1);
      const S = o.strategy, compares = o.compares;
      const series = [S, ...compares];
      const P = { l: 62, r: 86, t: 10, b: 22 };
      const mainH = (h - P.t - P.b) * 0.74, gap = 14;
      const ddTop = P.t + mainH + gap, ddH = h - P.b - ddTop;
      const plotW = w - P.l - P.r;

      // camera: x range follows the playhead, y range follows what has been seen
      const xTarget = o.reveal ? n - 1 : TP.clamp(Math.max(x * 1.03 + n * 0.015, n * 0.14), 1, n - 1);
      this.xMax = this.xMax == null ? xTarget : TP.damp(this.xMax, xTarget, 2.2, dt);
      const xm = this.xMax;
      const upto = o.reveal ? n - 1 : cur;
      let lo = Infinity, hi = -Infinity;
      const scanEnd = Math.min(n - 1, Math.ceil(o.reveal ? n - 1 : Math.max(upto, xm)));
      for (const s of series) for (let i = 0; i <= Math.min(scanEnd, o.reveal ? n - 1 : cur); i++) { const v = s.eq[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      if (!isFinite(lo)) { lo = m.meta.initialCapital * 0.95; hi = m.meta.initialCapital * 1.05; }
      const log = o.log && lo > 0;
      const f = log ? Math.log : (v) => v;
      let a = f(lo), b = f(hi);
      const pad = Math.max((b - a) * 0.08, log ? 0.02 : Math.abs(b) * 0.02);
      a -= pad; b += pad;
      this.yLo = this.yLo == null ? a : TP.damp(this.yLo, a, 2.5, dt);
      this.yHi = this.yHi == null ? b : TP.damp(this.yHi, b, 2.5, dt);
      const X = (i) => P.l + (i / Math.max(xm, 1)) * plotW;
      const Y = (v) => P.t + mainH - ((f(v) - this.yLo) / (this.yHi - this.yLo || 1)) * mainH;
      let ddMin = 0;
      for (let i = 0; i <= upto; i++) ddMin = Math.min(ddMin, S.dd[i]);
      this.ddLo = TP.damp(this.ddLo, Math.min(ddMin * 1.18, -0.03), 2.5, dt);
      const DY = (d) => ddTop + (d / this.ddLo) * ddH;
      const visEnd = Math.min(n - 1, Math.ceil(xm));
      const stride = Math.max(1, Math.floor(visEnd / (plotW * 1.5)));

      ctx.save();
      ctx.beginPath(); ctx.rect(P.l, 0, plotW + 2, h); ctx.clip();

      // windows (IS / OOS)
      m.windows.forEach((win) => {
        if (win.kind !== "oos" && win.kind !== "live") return;
        const x0 = X(win.startIdx), x1 = X(Math.min(win.endIdx, visEnd));
        if (x0 > w) return;
        ctx.fillStyle = "rgba(255,214,160,0.035)"; ctx.fillRect(x0, P.t, x1 - x0, h - P.t - P.b);
        ctx.setLineDash([4, 6]); ctx.strokeStyle = "rgba(255,214,160,0.35)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0, P.t); ctx.lineTo(x0, h - P.b); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = "rgba(255,214,160,0.6)"; ctx.font = "10.5px Inter, Segoe UI, sans-serif";
        ctx.fillText(win.label, x0 + 6, P.t + 12);
      });

      // regimes
      m.regimes.forEach((r) => {
        ctx.fillStyle = TP.rgba(r.color, 0.16);
        r.spans.forEach(([s0, s1]) => {
          if (s0 > upto) return;
          const e = Math.min(s1, upto);
          ctx.fillRect(X(s0), P.t, Math.max(1.5, X(e + 1) - X(s0)), h - P.t - P.b);
        });
      });

      // grid + y labels
      ctx.restore();
      ctx.font = "10.5px Inter, Segoe UI, sans-serif"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      const ticks = niceTicks(log ? Math.exp(this.yLo) : this.yLo, log ? Math.exp(this.yHi) : this.yHi, 5, log);
      ticks.forEach((v) => {
        const y = Y(v); if (y < P.t - 2 || y > P.t + mainH + 2) return;
        ctx.strokeStyle = "rgba(180,205,235,0.07)"; ctx.beginPath(); ctx.moveTo(P.l, y); ctx.lineTo(P.l + plotW, y); ctx.stroke();
        ctx.fillStyle = "rgba(142,163,187,0.75)"; ctx.fillText(TP.fmtMoney(v, m.meta.currency), P.l - 8, y);
      });
      // initial capital reference
      const yi = Y(m.meta.initialCapital);
      if (yi > P.t && yi < P.t + mainH) { ctx.setLineDash([2, 5]); ctx.strokeStyle = "rgba(180,205,235,0.18)"; ctx.beginPath(); ctx.moveTo(P.l, yi); ctx.lineTo(P.l + plotW, yi); ctx.stroke(); ctx.setLineDash([]); }
      // x labels (years or months)
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      const spanYears = visEnd / m.ppy;
      let lastLabelX = -999;
      for (let i = 1; i <= visEnd; i++) {
        const d0 = m.dates[i - 1], d1 = m.dates[i];
        const yearTick = d0.slice(0, 4) !== d1.slice(0, 4);
        const monthTick = spanYears < 1.6 && d0.slice(5, 7) !== d1.slice(5, 7);
        if (!yearTick && !monthTick) continue;
        const xx = X(i); if (xx - lastLabelX < 48) continue; lastLabelX = xx;
        ctx.strokeStyle = "rgba(180,205,235,0.05)"; ctx.beginPath(); ctx.moveTo(xx, P.t); ctx.lineTo(xx, h - P.b); ctx.stroke();
        ctx.fillStyle = "rgba(142,163,187,0.7)";
        ctx.fillText(yearTick ? d1.slice(0, 4) : TP.MONTHS[+d1.slice(5, 7) - 1], xx, h - 6);
      }

      ctx.save(); ctx.beginPath(); ctx.rect(P.l, 0, plotW + 2, h); ctx.clip();

      // compare series (subtle silver-gray)
      compares.forEach((s, idx) => {
        ctx.strokeStyle = idx === 0 ? "rgba(255,255,255,0.34)" : "rgba(152,152,160,0.28)"; ctx.lineWidth = 1.1;
        path(ctx, s.eq, upto, x, stride, X, Y, o.reveal); ctx.stroke();
      });

      const WHITE = "#ffffff";
      const GOLD = "#c99738";
      // future (ghost)
      if (o.reveal && cur < n - 1) {
        ctx.setLineDash([3, 5]); ctx.strokeStyle = "rgba(255,255,255,0.24)"; ctx.lineWidth = 1.1;
        ctx.beginPath(); for (let i = cur; i < n; i += stride) { const xx = X(i), yy = Y(S.eq[i]); i === cur ? ctx.moveTo(xx, yy) : ctx.lineTo(xx, yy); } ctx.stroke(); ctx.setLineDash([]);
      }

      // strategy area + pure white line
      const hx = X(Math.min(x, n - 1)), hy = Y(interp(S.eq, x));
      const grad = ctx.createLinearGradient(0, P.t, 0, P.t + mainH);
      grad.addColorStop(0, "rgba(255,255,255,0.12)"); grad.addColorStop(1, "rgba(255,255,255,0)");
      path(ctx, S.eq, cur, x, stride, X, Y, false);
      ctx.lineTo(hx, P.t + mainH); ctx.lineTo(X(0), P.t + mainH); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = WHITE; ctx.lineWidth = 2; path(ctx, S.eq, cur, x, stride, X, Y, false); ctx.stroke();

      // trade marks (special events in real metallic gold)
      if (o.trades) {
        for (const i of S.tradeDays) {
          if (i > cur) break;
          const age = x - i, fresh = Math.max(0, 1 - age / 12);
          const t = S.tradesByDay.get(i), eqv = i > 0 ? S.eq[i - 1] : S.initial;
          const turn = t.reduce((acc, q) => acc + Math.abs(q.notional || 0), 0) / eqv;
          const r = 1.1 + Math.min(2.6, Math.sqrt(turn) * 8) + fresh * 2.5;
          ctx.fillStyle = TP.rgba(GOLD, 0.28 + 0.65 * fresh);
          ctx.beginPath(); ctx.arc(X(i), P.t + mainH - 5, r, 0, 6.283); ctx.fill();
        }
      }

      // drawdown "tide" (muted white-gray)
      const dgrad = ctx.createLinearGradient(0, ddTop, 0, ddTop + ddH);
      dgrad.addColorStop(0, "rgba(255,255,255,0.04)"); dgrad.addColorStop(1, "rgba(255,255,255,0.18)");
      ctx.beginPath(); ctx.moveTo(X(0), ddTop);
      for (let i = 0; i <= cur; i += stride) ctx.lineTo(X(i), DY(S.dd[i]));
      ctx.lineTo(hx, DY(interp(S.dd, x))); ctx.lineTo(hx, ddTop); ctx.closePath(); ctx.fillStyle = dgrad; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 1.1;
      ctx.beginPath(); for (let i = 0; i <= cur; i += stride) { const yy = DY(S.dd[i]); i === 0 ? ctx.moveTo(X(i), yy) : ctx.lineTo(X(i), yy); } ctx.lineTo(hx, DY(interp(S.dd, x))); ctx.stroke();
      compares.forEach((s) => {
        ctx.strokeStyle = "rgba(152,152,160,0.24)"; ctx.lineWidth = 1;
        ctx.beginPath(); for (let i = 0; i <= cur; i += stride) { const yy = Math.min(DY(s.dd[i]), ddTop + ddH); i === 0 ? ctx.moveTo(X(i), yy) : ctx.lineTo(X(i), yy); } ctx.stroke();
      });
      ctx.restore();

      // dd axis labels
      ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillStyle = "rgba(152,152,160,0.7)";
      ctx.fillText("0%", P.l - 8, ddTop);
      ctx.fillText(TP.fmtPct(this.ddLo, 0), P.l - 8, ddTop + ddH);
      ctx.textAlign = "left"; ctx.fillStyle = "rgba(152,152,160,0.45)"; ctx.fillText("drawdown", P.l + 6, ddTop + ddH - 7);
      ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.beginPath(); ctx.moveTo(P.l, ddTop); ctx.lineTo(P.l + plotW, ddTop); ctx.stroke();

      // head (gold at equity highs, white otherwise)
      const atHigh = S.dd[cur] > -0.004;
      ctx.fillStyle = atHigh ? "#dda948" : "#ffffff"; ctx.beginPath(); ctx.arc(hx, hy, 3.6, 0, 6.283); ctx.fill();
      // value tag
      const label = TP.fmtMoney(interp(S.eq, x), m.meta.currency);
      ctx.font = "500 12px Inter, Segoe UI, sans-serif";
      const tw = ctx.measureText(label).width + 14, tx = Math.min(hx + 12, w - tw - 4), ty = TP.clamp(hy - 11, 2, P.t + mainH - 22);
      ctx.fillStyle = "rgba(0,0,0,0.9)"; roundRect(ctx, tx, ty, tw, 22, 6); ctx.fill();
      ctx.strokeStyle = atHigh ? TP.rgba(GOLD, 0.7) : "rgba(255,255,255,0.35)"; ctx.stroke();
      ctx.fillStyle = "#ffffff"; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(label, tx + 7, ty + 11);

      this._hover(ctx, { X, Y, P, plotW, xm, cur, upto, series, ddTop, ddH, h, m });
    }

    _hover(ctx, g) {
      const hv = this.hover, tip = this.tooltip;
      if (!hv || hv.x < g.P.l || hv.x > g.P.l + g.plotW) { tip.classList.add("hidden"); return; }
      const i = Math.round(((hv.x - g.P.l) / g.plotW) * g.xm);
      if (i < 0 || i > g.upto) { tip.classList.add("hidden"); return; }
      const xx = g.X(i);
      ctx.strokeStyle = "rgba(230,238,247,0.25)"; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(xx, g.P.t); ctx.lineTo(xx, g.h - g.P.b); ctx.stroke(); ctx.setLineDash([]);
      g.series.forEach((s) => { ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(xx, g.Y(s.eq[i]), 3, 0, 6.283); ctx.fill(); });
      const reg = g.m.regimeAt[i] >= 0 ? g.m.regimes[g.m.regimeAt[i]] : null;
      let html = `<div style="color:var(--muted);margin-bottom:4px">${TP.fmtDate(g.m.dates[i])}${reg ? ` · <span style="color:${reg.color}">${TP.escape(reg.label)}</span>` : ""}</div>`;
      g.series.forEach((s) => {
        html += `<div class="row"><span class="n"><span class="sw" style="background:${s.color}"></span>${TP.escape(s.name)}</span><span>${TP.fmtMoney(s.eq[i], g.m.meta.currency)} <span style="color:var(--faint)">${TP.fmtPct(s.dd[i], 1)}</span></span></div>`;
      });
      const tr = g.series[0].tradesByDay.get(i);
      if (tr) html += `<div style="margin-top:5px;color:var(--faint)">${tr.length} order${tr.length > 1 ? "s" : ""}${tr[0].reason ? " · " + TP.escape(tr[0].reason) : ""}</div>`;
      tip.innerHTML = html;
      tip.classList.remove("hidden");
      const W = this.canvas.clientWidth;
      tip.style.left = Math.min(hv.x + 16, W - tip.offsetWidth - 6) + "px";
      tip.style.top = Math.max(6, hv.y - tip.offsetHeight - 10) + "px";
    }
  }

  function interp(arr, x) {
    const i0 = Math.floor(x), i1 = Math.min(i0 + 1, arr.length - 1), t = x - i0;
    return TP.lerp(arr[Math.min(i0, arr.length - 1)], arr[i1], TP.clamp(t, 0, 1));
  }
  function path(ctx, eq, cur, x, stride, X, Y, full) {
    ctx.beginPath();
    const end = full ? eq.length - 1 : cur;
    for (let i = 0; i <= end; i += stride) { const xx = X(i), yy = Y(eq[i]); i === 0 ? ctx.moveTo(xx, yy) : ctx.lineTo(xx, yy); }
    if (!full) { ctx.lineTo(X(Math.min(cur, eq.length - 1)), Y(eq[cur])); if (x < eq.length - 1) ctx.lineTo(X(x), Y(interp(eq, x))); }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function niceTicks(lo, hi, count, log) {
    if (!(hi > lo)) return [lo];
    if (log && lo > 0 && hi / lo > 2.2) {
      const out = []; const e0 = Math.floor(Math.log10(lo)), e1 = Math.ceil(Math.log10(hi));
      for (let e = e0; e <= e1; e++) [1, 1.5, 2, 3, 5, 7].forEach((mm) => { const v = mm * Math.pow(10, e); if (v >= lo && v <= hi) out.push(v); });
      if (out.length > 7) return out.filter((_, k) => k % 2 === 0);
      return out;
    }
    const step0 = (hi - lo) / count, mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= step0) || step0;
    const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
    return out;
  }
  TP.roundRect = roundRect;

  /* ── timeline / scrubber ── */
  class Timeline {
    constructor(canvas, onSeek) {
      this.canvas = canvas; this.onSeek = onSeek; this.drag = false;
      const seek = (e) => {
        if (!this.model) return;
        const r = canvas.getBoundingClientRect();
        const t = TP.clamp((e.clientX - r.left - 8) / (r.width - 16), 0, 1);
        onSeek(t * (this.model.n - 1));
      };
      canvas.addEventListener("pointerdown", (e) => { this.drag = true; canvas.setPointerCapture(e.pointerId); seek(e); });
      canvas.addEventListener("pointermove", (e) => this.drag && seek(e));
      canvas.addEventListener("pointerup", () => (this.drag = false));
    }
    setModel(m) { this.model = m; }
    draw(x, S) {
      const m = this.model; if (!m) return;
      const { ctx, w, h } = TP.fitCanvas(this.canvas);
      ctx.clearRect(0, 0, w, h);
      const L = 8, R = w - 8, top = 6, bot = h - 16, n = m.n;
      const X = (i) => L + (i / (n - 1)) * (R - L);
      m.regimes.forEach((r) => { ctx.fillStyle = "rgba(201,151,56,0.12)"; r.spans.forEach(([a, b]) => ctx.fillRect(X(a), top, Math.max(1, X(b + 1) - X(a)), bot - top)); });
      m.windows.forEach((win) => {
        if (win.kind !== "oos" && win.kind !== "live") return;
        ctx.fillStyle = "rgba(201,151,56,0.06)"; ctx.fillRect(X(win.startIdx), top, X(win.endIdx) - X(win.startIdx), bot - top);
        ctx.strokeStyle = "rgba(201,151,56,0.55)"; ctx.beginPath(); ctx.moveTo(X(win.startIdx), top); ctx.lineTo(X(win.startIdx), bot); ctx.stroke();
      });
      const lo = Math.log(S.minEq), hi = Math.log(S.maxEq);
      const Y = (v) => bot - 3 - ((Math.log(v) - lo) / (hi - lo || 1)) * (bot - top - 8);
      const stride = Math.max(1, Math.floor(n / (w * 1.5)));
      const draw = (from, to, alpha, fillA) => {
        ctx.beginPath(); ctx.moveTo(X(from), bot);
        for (let i = from; i <= to; i += stride) ctx.lineTo(X(i), Y(S.eq[i]));
        ctx.lineTo(X(to), Y(S.eq[to])); ctx.lineTo(X(to), bot); ctx.closePath();
        ctx.fillStyle = `rgba(255,255,255,${fillA})`; ctx.fill();
        ctx.beginPath(); for (let i = from; i <= to; i += stride) { i === from ? ctx.moveTo(X(i), Y(S.eq[i])) : ctx.lineTo(X(i), Y(S.eq[i])); }
        ctx.strokeStyle = `rgba(255,255,255,${alpha})`; ctx.lineWidth = 1.15; ctx.stroke();
      };
      const cur = Math.min(Math.floor(x), n - 1);
      draw(0, n - 1, 0.2, 0.025);
      if (cur > 0) draw(0, cur, 0.9, 0.11);
      // year labels
      ctx.fillStyle = "rgba(152,152,160,0.6)"; ctx.font = "9.5px Inter, Segoe UI, sans-serif"; ctx.textAlign = "center";
      let last = -99;
      for (let i = 1; i < n; i++) if (m.dates[i].slice(0, 4) !== m.dates[i - 1].slice(0, 4)) { const xx = X(i); if (xx - last > 34) { ctx.fillText(m.dates[i].slice(0, 4), xx, h - 3); last = xx; } }
      // playhead
      const px = X(x);
      ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(px, top - 2); ctx.lineTo(px, bot + 1); ctx.stroke();
      ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(px, top + 1, 3.6, 0, 6.283); ctx.fill();
    }
  }

  TP.EquityChart = EquityChart;
  TP.Timeline = Timeline;
})();
