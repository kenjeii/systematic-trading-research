/* Kinetic Bounce Arena — Multi-Chamber Geometric Sculpture
   Separates any strategy's assets into 2 or 3 crisp, true-proportion regular
   polygons (never squashed flat!), inspired by luxury Swiss watch subdials:
   - Each chamber is a true regular polygon (square/diamond, pentagon, hexagon)
     housing a cluster of assets (e.g. Growth Equities · Safe Harbor · Macro).
   - Pure white balls roll and bounce crisply off the elastic white lines inside
     each chamber (with Hooke's-law squash & stretch, elastic wall deflection,
     and classic ball-bounce sound).
   - Special events (rebalances, capital transfers between chambers, heavy hits)
     ignite in Real Metallic Gold (#c99738 / #dda948): golden arcs transfer
     capital across chambers, walls & ripples flash gold, and gold marbles launch!
   - Interactive: click inside any chamber to nudge its ball, or drag-flick to
     launch a bonus marble. */
(function () {
  const TP = window.TP;

  const GOLD = [201, 151, 56];         // #c99738 rich antique/24k gold
  const GOLD_BRIGHT = [221, 169, 72];  // #dda948 warm metallic gold
  const WHITE = [255, 255, 255];
  const ASH = [152, 152, 160];

  // Bucket any strategy's assets cleanly into 2 or 3 balanced geometric chambers,
  // or keep one grand regular polygon for large baskets (10+ assets or arenaLayout="single").
  function bucketAssets(model, syms) {
    if (model.meta?.arenaLayout === "single" || syms.length >= 10) {
      return [{ title: `${syms.length}-Asset Basket`, syms }];
    }
    if (syms.length <= 3) {
      if (syms.length === 2) {
        return [
          { title: model.assetMap[syms[0]]?.group || "Core", syms: [syms[0]] },
          { title: model.assetMap[syms[1]]?.group || "Reserve", syms: [syms[1]] },
        ];
      }
      return [{ title: "Portfolio", syms }];
    }
    const equity = [], shelter = [], macro = [];
    syms.forEach((s) => {
      const g = (model.assetMap[s]?.group || "").toLowerCase();
      if (g.includes("equity") || g.includes("crypto")) equity.push(s);
      else if (g.includes("cash") || g.includes("treasury") || g.includes("bond") || g.includes("credit")) shelter.push(s);
      else macro.push(s);
    });
    const groups = [
      { title: "Growth", syms: equity },
      { title: "Sanctuary", syms: shelter },
      { title: "Macro", syms: macro },
    ].filter((g) => g.syms.length > 0);

    // If a strategy has all assets in one group (e.g. 6 equities), split evenly into 3 chambers
    if (groups.length === 1 && syms.length >= 4) {
      const k = Math.ceil(syms.length / 3);
      return [
        { title: "Chamber I", syms: syms.slice(0, k) },
        { title: "Chamber II", syms: syms.slice(k, 2 * k) },
        { title: "Chamber III", syms: syms.slice(2 * k) },
      ].filter((g) => g.syms.length > 0);
    }
    return groups;
  }

  class BounceArena {
    constructor(canvas) {
      this.canvas = canvas;
      this.chambers = [];
      this.wallBySym = {};
      this.chamberBySym = {};
      this.transfers = []; // golden capital arcs leaping between chambers
      this.sparks = [];
      this.waves = [];
      this.whispers = [];
      this.t = 0;
      this.trauma = 0;
      this.hitStop = 0;
      this.drag = null;
      this.lastLeadSteer = 0;
      this.lastTradeBurst = 0;

      canvas.addEventListener("pointerdown", (e) => {
        const p = this._pt(e);
        this.drag = { x0: p.x, y0: p.y, x: p.x, y: p.y };
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener("pointermove", (e) => {
        if (this.drag) { const p = this._pt(e); this.drag.x = p.x; this.drag.y = p.y; }
      });
      canvas.addEventListener("pointerup", (e) => {
        if (!this.drag) return;
        const p = this._pt(e);
        const dx = p.x - this.drag.x0, dy = p.y - this.drag.y0;
        const ch = this._nearestChamber(this.drag.x0, this.drag.y0);
        if (ch) {
          if (Math.hypot(dx, dy) > 14) {
            this._spawnBall(ch, this.drag.x0, this.drag.y0, TP.clamp(dx * 3, -440, 440), TP.clamp(dy * 3, -440, 440), false, false, 6.2, 7.5);
          } else {
            const lead = ch.balls[0];
            if (lead) {
              const ang = Math.atan2(p.y - lead.y, p.x - lead.x);
              lead.vx += Math.cos(ang) * 240;
              lead.vy += Math.sin(ang) * 240 - 45;
              this.waves.push({ x: p.x, y: p.y, r: 3, maxR: 44, life: 1, color: WHITE });
            }
          }
        }
        this.drag = null;
      });
    }

    _pt(e) {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    _nearestChamber(x, y) {
      let best = null, bestD = Infinity;
      for (const ch of this.chambers) {
        const d = Math.hypot(x - ch.cx, y - ch.cy);
        if (d < bestD) { bestD = d; best = ch; }
      }
      return best;
    }

    setModel(model, S) {
      this.model = model;
      this.S = S;
      this.transfers = [];
      this.sparks = [];
      this.waves = [];
      this.whispers = [];
      this.wallBySym = {};
      this.chamberBySym = {};

      let syms = S.symbols.filter((s) => S.maxAbsW[s] >= 0.005);
      if (!syms.length) syms = model.assets.slice(0, 6).map((a) => a.symbol);
      const order = (sym) => { const a = model.assetMap[sym]; return a ? a.index : 999; };
      syms.sort((a, b) => order(a) - order(b));

      const buckets = bucketAssets(model, syms);
      this.chambers = buckets.map((b, cIdx) => {
        // Choose a pleasing regular polygon side count: 4 (diamond/square) for 1-2 assets, 6 (hexagon) for 3-6, etc.
        const sides = b.syms.length <= 2 ? 4 : b.syms.length <= 4 ? 4 : Math.max(6, b.syms.length);
        // Place asset walls evenly around the regular polygon
        const walls = Array.from({ length: sides }, (_, k) => ({
          k, sym: null, asset: { symbol: "", label: "", color: "#ffffff" }, isAsset: false, key: cIdx * 4 + k,
          ax: 0, ay: 0, bx: 0, by: 0, mx: 0, my: 0, nx: 0, ny: 1, len: 50,
          deflect: 0, deflectV: 0, glow: 0, w: 0, shownW: 0,
        }));
        b.syms.forEach((sym, i) => {
          const slot = Math.floor((i * sides) / b.syms.length);
          const a = model.assetMap[sym] || { symbol: sym, label: sym, color: "#ffffff", index: i };
          walls[slot].sym = sym;
          walls[slot].asset = a;
          walls[slot].isAsset = true;
          walls[slot].key = a.index ?? (cIdx * 4 + i);
        });
        const ch = {
          idx: cIdx, title: b.title, syms: b.syms, sides, walls,
          cx: 0, cy: 0, R: 80, totalW: 0, shownW: 0, balls: [], needInit: true,
        };
        walls.forEach((wl) => {
          if (wl.isAsset) { this.wallBySym[wl.sym] = wl; this.chamberBySym[wl.sym] = ch; }
        });
        return ch;
      });
    }

    _spawnBall(ch, x, y, vx, vy, isLead, isSpecial, radius, ttl) {
      const col = isSpecial ? GOLD_BRIGHT.slice() : WHITE.slice();
      const b = {
        x, y, vx, vy,
        r: radius || (isLead ? 10.5 : 5.8),
        isLead: !!isLead, isSpecial: !!isSpecial,
        color: col, targetColor: col.slice(),
        scaleX: 1, scaleY: 1, ext: 0, extV: 0,
        trail: [], life: isLead ? Infinity : (ttl || 5.5),
        bounces: 0,
      };
      ch.balls.push(b);
      const maxBalls = ch.sides >= 10 ? 10 : 7;
      if (ch.balls.length > maxBalls) {
        // Prefer evicting an older non-lead ball that has already bounced at least once
        let idx = ch.balls.findIndex((q) => !q.isLead && q.bounces > 0);
        if (idx < 0) idx = ch.balls.findIndex((q) => !q.isLead);
        if (idx >= 0) ch.balls.splice(idx, 1);
      }
      return b;
    }

    onTradeDay(i, intensity = 1) {
      const S = this.S, trades = S?.tradesByDay.get(i);
      if (!trades || !trades.length) return [];
      const eqv = i > 0 ? S.eq[i - 1] : S.initial;
      const buys = trades.filter((t) => t.side !== "sell" && this.wallBySym[t.symbol])
        .sort((a, b) => Math.abs(b.notional || 0) - Math.abs(a.notional || 0));
      const sells = trades.filter((t) => t.side === "sell" && this.wallBySym[t.symbol])
        .sort((a, b) => Math.abs(b.notional || 0) - Math.abs(a.notional || 0));

      // Visual-first throttling: never hijack balls mid-flight when trades fire rapidly.
      // Let balls finish their arc and physically strike & bounce off the walls!
      const now = performance.now();
      const canSteerLead = (now - this.lastLeadSteer) > 420;
      const canLaunchMarble = (now - this.lastTradeBurst) > 170;

      buys.slice(0, 2).forEach((t, k) => {
        const wall = this.wallBySym[t.symbol];
        const ch = this.chamberBySym[t.symbol];
        if (!wall || !ch) return;
        const lead = ch.balls[k % Math.max(1, ch.balls.filter((q) => q.isLead).length)] || ch.balls[0];
        if (lead && canSteerLead) {
          this.lastLeadSteer = now;
          const ang = Math.atan2(wall.my - lead.y, wall.mx - lead.x);
          const rel = eqv > 0 ? Math.abs(t.notional || 0) / eqv : 0.06;
          const spd = TP.clamp(240 + rel * 520, 240, 440);
          lead.vx = Math.cos(ang) * spd;
          lead.vy = Math.sin(ang) * spd;
          lead.color = GOLD_BRIGHT.slice();
          lead.targetColor = WHITE.slice();
        }
        // Spawn a brisk golden marble aimed straight at the target wall so it always lands a crisp bounce
        if (canLaunchMarble && k === 0) {
          this.lastTradeBurst = now;
          const ang = Math.atan2(wall.my - ch.cy, wall.mx - ch.cx) + (Math.random() - 0.5) * 0.14;
          const spd = ch.sides >= 10 ? 360 : 280;
          this._spawnBall(ch, ch.cx, ch.cy, Math.cos(ang) * spd, Math.sin(ang) * spd, false, true, 5.5, 4.2);
        }
        // Cross-chamber golden transfer arc if sold asset is in another chamber!
        const srcTrade = sells[k] || sells[0];
        if (srcTrade && canLaunchMarble) {
          const srcCh = this.chamberBySym[srcTrade.symbol];
          if (srcCh && srcCh !== ch && this.transfers.length < 18) {
            const srcW = this.wallBySym[srcTrade.symbol];
            this.transfers.push({
              x0: srcW.mx, y0: srcW.my, x1: wall.mx, y1: wall.my,
              t: 0, sp: 1.35 + Math.random() * 0.4,
              bend: (srcCh.idx < ch.idx ? -1 : 1) * (36 + Math.random() * 28),
            });
          }
        }
      });

      // Wall flashes + deduplicated floating whispers
      trades.slice(0, 3).forEach((t) => {
        const wall = this.wallBySym[t.symbol];
        if (!wall) return;
        const rel = eqv > 0 ? Math.abs(t.notional || 0) / eqv : 0.03;
        wall.glow = Math.max(wall.glow, TP.clamp(0.45 + rel * 4, 0.45, 1));
        if (rel >= 0.015 && this.chambers.length > 1) {
          const arrow = t.side === "sell" ? "↓" : "↑";
          const ch = this.chamberBySym[t.symbol];
          if (!ch) return;
          this.whispers = this.whispers.filter((wh) => wh.chIdx !== ch.idx);
          this.whispers.push({
            chIdx: ch.idx,
            x: ch.cx, y: ch.cy - ch.R - 16,
            vy: -10, life: 1,
            text: `${arrow} ${t.symbol} ${(rel * 100).toFixed(1)}%`,
            color: t.side === "sell" ? WHITE : GOLD_BRIGHT,
          });
        }
      });

      const W = this.canvas.clientWidth || 1;
      return trades.filter((t) => this.wallBySym[t.symbol])
        .sort((a, b) => Math.abs(b.notional || 0) - Math.abs(a.notional || 0))
        .map((t) => {
          const w = this.wallBySym[t.symbol];
          return {
            key: w.key, up: t.side !== "sell",
            velocity: TP.clamp((Math.abs(t.notional || 0) / eqv) * 8, 0.18, 1),
            pan: (w.mx / W) * 2 - 1,
          };
        });
    }

    _updateGeometry(w, h) {
      const m = this.chambers.length;
      if (!m) return;
      const cy = h / 2 + 4;
      const maxHRadius = Math.max(46, Math.min(h * 0.37, h / 2 - 44));
      const padX = 56;
      const availW = Math.max(180, w - padX * 2);

      for (let i = 0; i < m; i++) {
        const ch = this.chambers[i];
        if (m === 1) {
          ch.cx = w / 2;
          ch.cy = cy;
          // True 1:1 grand regular polygon centered in space (never squashed flat)
          ch.R = Math.max(64, Math.min(h / 2 - 40, w / 2 - 72));
        } else if (m === 2) {
          ch.cx = w * (i === 0 ? 0.3 : 0.7);
          ch.cy = cy;
          ch.R = Math.min(maxHRadius, availW * 0.21);
        } else {
          // 3-chamber luxury watch-dial constellation: Center slightly larger, flanks balanced
          const isCenter = i === 1;
          const span = Math.min(availW * 0.34, maxHRadius * 2.55);
          ch.cx = w / 2 + (i - 1) * span;
          ch.cy = cy + (isCenter ? -4 : 6);
          const baseR = Math.min(maxHRadius, span * 0.42);
          ch.R = isCenter ? baseR * 1.08 : baseR * 0.9;
        }

        // True 1:1 regular polygon — never squashed flat!
        const n = ch.sides;
        const rot = n === 4 ? -Math.PI / 4 : -Math.PI / 2 - Math.PI / n;
        for (let k = 0; k < n; k++) {
          const a0 = rot + (k / n) * Math.PI * 2;
          const a1 = rot + ((k + 1) / n) * Math.PI * 2;
          const wl = ch.walls[k];
          wl.ax = ch.cx + Math.cos(a0) * ch.R;
          wl.ay = ch.cy + Math.sin(a0) * ch.R;
          wl.bx = ch.cx + Math.cos(a1) * ch.R;
          wl.by = ch.cy + Math.sin(a1) * ch.R;
          wl.mx = (wl.ax + wl.bx) / 2;
          wl.my = (wl.ay + wl.by) / 2;
          const dx = wl.bx - wl.ax, dy = wl.by - wl.ay;
          wl.len = Math.hypot(dx, dy) || 1;
          let nx = -dy / wl.len, ny = dx / wl.len;
          if (nx * (ch.cx - wl.mx) + ny * (ch.cy - wl.my) < 0) { nx = -nx; ny = -ny; }
          wl.nx = nx; wl.ny = ny;
        }

        if (ch.needInit) {
          ch.needInit = false;
          const ang = -0.8 + i * 1.1;
          this._spawnBall(ch, ch.cx, ch.cy, Math.cos(ang) * 165, Math.sin(ang) * 165, true, false);
          if (ch.sides >= 10) {
            this._spawnBall(ch, ch.cx + 18, ch.cy - 12, -Math.cos(ang + 0.7) * 180, -Math.sin(ang + 0.7) * 180, true, false, 9.5);
          }
        }
      }
    }

    draw(x, dt, o) {
      const m = this.model, S = this.S;
      if (!m || !S) return;
      const { ctx, w, h } = TP.fitCanvas(this.canvas);
      this._updateGeometry(w, h);
      this.t += dt;

      const cur = Math.min(Math.floor(x), m.n - 1);
      const dayRet = S.ret[cur] || 0;
      const dd = S.dd[cur] || 0;
      const storm = o?.storm || 0;
      const playing = !!o?.playing;

      // Update weights & elastic wall springs
      for (const ch of this.chambers) {
        let sumW = 0;
        for (const wl of ch.walls) {
          wl.w = wl.isAsset ? Math.abs(S.weightAt(wl.sym, Math.min(x, m.n - 1))) : 0;
          wl.shownW = TP.damp(wl.shownW, wl.w, 5, dt);
          sumW += wl.w;
          wl.deflectV += (-170 * wl.deflect - 12 * wl.deflectV) * dt;
          wl.deflect += wl.deflectV * dt;
          wl.glow = Math.max(0, wl.glow - dt * 1.2);
        }
        ch.totalW = sumW;
        ch.shownW = TP.damp(ch.shownW, sumW, 5, dt);
      }

      let simDt = dt;
      if (this.hitStop > 0) { this.hitStop = Math.max(0, this.hitStop - dt); simDt = dt * 0.14; }

      // Physics step per chamber (4 sub-steps so fast marbles always collide crisply)
      const steps = 4, subDt = simDt / steps;
      const baseGravity = (95 + Math.min(120, Math.abs(dd) * 550) + storm * 45) * (playing ? 1 : 0.6);

      for (const ch of this.chambers) {
        // Active chambers bounce briskly; idle (0% weight) chambers float slowly
        const energy = 0.45 + Math.min(1, ch.shownW * 1.8) * 0.65;
        const largeBoost = ch.sides >= 10 ? 1.35 : 1.0;
        for (let s = 0; s < steps; s++) {
          for (const b of ch.balls) {
            b.vy += (baseGravity - dayRet * 2200) * subDt;
            const spd = Math.hypot(b.vx, b.vy);
            const minSpd = (b.isLead ? (playing ? 155 : 105) : 140) * energy * largeBoost;
            const maxSpd = (b.isLead ? 460 : 480);
            if (spd < minSpd && spd > 0.1) {
              const k = 1 + (minSpd / spd - 1) * Math.min(1, subDt * 3.5);
              b.vx *= k; b.vy *= k;
            } else if (spd > maxSpd) {
              const k = maxSpd / spd; b.vx *= k; b.vy *= k;
            }
            b.x += b.vx * subDt;
            b.y += b.vy * subDt;

            for (const wl of ch.walls) {
              const dist = (b.x - wl.ax) * wl.nx + (b.y - wl.ay) * wl.ny;
              if (dist < b.r) {
                const pen = b.r - dist;
                b.x += wl.nx * pen; b.y += wl.ny * pen;
                const vn = b.vx * wl.nx + b.vy * wl.ny;
                if (vn < 0) {
                  const rest = b.isLead ? 0.94 : 0.88;
                  b.vx -= (1 + rest) * vn * wl.nx;
                  b.vy -= (1 + rest) * vn * wl.ny;
                  const j = (Math.random() - 0.5) * 20;
                  b.vx += -wl.ny * j; b.vy += wl.nx * j;
                  const impact = Math.abs(vn);
                  if (impact > 45) this._onWallHit(b, wl, impact, w);
                }
              }
            }

            if (Math.hypot(b.x - ch.cx, b.y - ch.cy) > ch.R * 1.15) {
              b.x = ch.cx; b.y = ch.cy; b.vx = 140; b.vy = -100;
            }
            b.extV += (-180 * b.ext - 13 * b.extV) * subDt;
            b.ext += b.extV * subDt;
          }
        }

        // Update ball trails & squash/stretch
        ch.balls = ch.balls.filter((b) => {
          if (!b.isLead) b.life -= dt;
          if (b.life <= 0) return false;
          b.color = TP.mixRgb(b.color, b.targetColor, Math.min(1, dt * 3.5));
          const spd = Math.hypot(b.vx, b.vy);
          const stretch = TP.clamp(spd * 0.0005, 0, 0.2);
          const sc = TP.clamp(1 + stretch - b.ext, 0.7, 1.35);
          b.scaleX = sc; b.scaleY = 1 / sc;
          b.trail.push({ x: b.x, y: b.y, c: b.color.slice() });
          const maxT = b.isLead ? 26 : 14;
          if (b.trail.length > maxT) b.trail.shift();
          return true;
        });
      }

      this.trauma = Math.max(0, this.trauma - dt * 2.0);

      // ────────── RENDER ──────────
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      if (this.trauma > 0.01) {
        const mag = this.trauma * this.trauma * 5.5;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Faint architectural bridge lines connecting chamber centers
      if (this.chambers.length > 1) {
        ctx.setLineDash([2, 6]);
        ctx.strokeStyle = "rgba(255,255,255,0.08)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < this.chambers.length - 1; i++) {
          ctx.moveTo(this.chambers[i].cx, this.chambers[i].cy);
          ctx.lineTo(this.chambers[i + 1].cx, this.chambers[i + 1].cy);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Render each geometric chamber
      for (const ch of this.chambers) {
        // Subtle inner circle dial ring
        ctx.strokeStyle = "rgba(255,255,255,0.045)";
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.arc(ch.cx, ch.cy, ch.R * 0.52, 0, 6.283); ctx.stroke();

        // Chamber title & total weight subtly centered inside the dark floor
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = "500 9px Inter, Segoe UI, sans-serif";
        ctx.fillStyle = "rgba(255,255,255,0.2)";
        ctx.fillText(ch.title.toUpperCase(), ch.cx, ch.cy - 6);
        ctx.font = "300 12px Inter, Segoe UI, sans-serif";
        ctx.fillStyle = ch.shownW > 0.01 ? "rgba(255,255,255,0.38)" : "rgba(255,255,255,0.14)";
        ctx.fillText(TP.fmtPct(ch.shownW, 0), ch.cx, ch.cy + 8);

        // Pure crisp polygon walls
        for (const wl of ch.walls) {
          const active = wl.shownW > 0.004;
          const col = wl.glow > 0.08 ? TP.mixRgb(WHITE, GOLD_BRIGHT, Math.min(1, wl.glow * 1.15)) : WHITE;
          const baseA = wl.isAsset ? (active ? 0.55 + Math.min(0.45, wl.shownW * 1.1) : 0.16) : 0.12;
          const alpha = Math.min(1, baseA + wl.glow * 0.5);
          const lw = wl.isAsset ? (active ? 2.0 + wl.glow * 1.2 : 1.0) : 0.9;

          const cpx = wl.mx - wl.nx * wl.deflect * 1.4;
          const cpy = wl.my - wl.ny * wl.deflect * 1.4;
          ctx.strokeStyle = TP.rgba(col, alpha);
          ctx.lineWidth = lw;
          ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(wl.ax, wl.ay); ctx.quadraticCurveTo(cpx, cpy, wl.bx, wl.by); ctx.stroke();

          // Vertex dot
          ctx.fillStyle = "rgba(255,255,255,0.32)";
          ctx.beginPath(); ctx.arc(wl.ax, wl.ay, 1.6, 0, 6.283); ctx.fill();

          // Asset label outside wall
          if (wl.isAsset) {
            const distOut = 21 + Math.max(0, wl.deflect * 0.5);
            const lx = wl.mx - wl.nx * distOut;
            const ly = wl.my - wl.ny * distOut;
            ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.font = `500 ${active ? 11.5 : 10}px Inter, Segoe UI, sans-serif`;
            ctx.fillStyle = wl.glow > 0.25 ? TP.rgba(GOLD_BRIGHT, 0.98) : active ? TP.rgba(WHITE, 0.94) : TP.rgba(WHITE, 0.34);
            ctx.fillText(wl.asset.symbol, lx, ly - 5);
            ctx.font = "10px Inter, Segoe UI, sans-serif";
            ctx.fillStyle = active ? TP.rgba(ASH, 0.9) : TP.rgba(ASH, 0.3);
            ctx.fillText(TP.fmtPct(wl.shownW, 1), lx, ly + 7);
          }
        }

        // Balls & crisp trails inside this chamber
        for (const b of ch.balls) {
          const fade = b.isLead ? (0.4 + Math.min(0.6, ch.shownW * 2.5 + 0.35)) : TP.clamp(b.life / 1.4, 0, 1);
          if (b.trail.length > 2) {
            for (let k = 1; k < b.trail.length; k++) {
              const p0 = b.trail[k - 1], p1 = b.trail[k], ratio = k / b.trail.length;
              ctx.strokeStyle = TP.rgba(p1.c, ratio * ratio * (b.isLead ? 0.5 : 0.45) * fade);
              ctx.lineWidth = Math.max(0.7, (b.isLead ? 2.6 : 1.6) * ratio);
              ctx.lineCap = "round";
              ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
            }
          }
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(Math.atan2(b.vy, b.vx));
          ctx.scale(b.scaleX, b.scaleY);
          ctx.fillStyle = TP.rgba(b.color, 0.96 * fade);
          ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 6.283); ctx.fill();
          ctx.restore();
        }
      }

      // Cross-chamber golden transfer arcs (special rebalance events)
      this.transfers = this.transfers.filter((tr) => {
        tr.t += dt * tr.sp;
        if (tr.t >= 1) return false;
        const mx = (tr.x0 + tr.x1) / 2, my = (tr.y0 + tr.y1) / 2 + tr.bend;
        const e = TP.ease(tr.t);
        const px = (1 - e) * (1 - e) * tr.x0 + 2 * (1 - e) * e * mx + e * e * tr.x1;
        const py = (1 - e) * (1 - e) * tr.y0 + 2 * (1 - e) * e * my + e * e * tr.y1;
        const e0 = Math.max(0, e - 0.16);
        const qx = (1 - e0) * (1 - e0) * tr.x0 + 2 * (1 - e0) * e0 * mx + e0 * e0 * tr.x1;
        const qy = (1 - e0) * (1 - e0) * tr.y0 + 2 * (1 - e0) * e0 * my + e0 * e0 * tr.y1;
        const a = Math.sin(Math.PI * tr.t);
        ctx.strokeStyle = TP.rgba(GOLD_BRIGHT, a * 0.85);
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(px, py); ctx.stroke();
        ctx.fillStyle = TP.rgba(GOLD_BRIGHT, a);
        ctx.beginPath(); ctx.arc(px, py, 3.2, 0, 6.283); ctx.fill();
        return true;
      });

      // Crisp shockwave rings
      this.waves = this.waves.filter((wv) => {
        wv.life -= dt * 1.7;
        wv.r += (wv.maxR - wv.r) * Math.min(1, dt * 7);
        if (wv.life <= 0) return false;
        ctx.strokeStyle = TP.rgba(wv.color, wv.life * 0.55);
        ctx.lineWidth = 1.15;
        ctx.beginPath(); ctx.arc(wv.x, wv.y, wv.r, 0, 6.283); ctx.stroke();
        return true;
      });

      // Crisp sparks
      this.sparks = this.sparks.filter((sp) => {
        sp.life -= dt * sp.decay;
        if (sp.life <= 0) return false;
        sp.x += sp.vx * dt; sp.y += sp.vy * dt;
        sp.vx *= Math.exp(-3.2 * dt); sp.vy *= Math.exp(-3.2 * dt);
        ctx.fillStyle = TP.rgba(sp.color, sp.life * 0.88);
        ctx.beginPath(); ctx.arc(sp.x, sp.y, Math.max(0.7, sp.size * sp.life), 0, 6.283); ctx.fill();
        return true;
      });

      // Deduplicated floating whispers
      this.whispers = this.whispers.filter((wh) => {
        wh.life -= dt * 0.6;
        wh.y += wh.vy * dt;
        if (wh.life <= 0) return false;
        ctx.font = "500 11px Inter, Segoe UI, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = TP.rgba(wh.color, Math.min(1, wh.life * 1.4));
        ctx.fillText(wh.text, wh.x, wh.y);
        return true;
      });

      // Drag-flick aim guide
      if (this.drag) {
        const dx = this.drag.x - this.drag.x0, dy = this.drag.y - this.drag.y0;
        if (Math.hypot(dx, dy) > 10) {
          ctx.setLineDash([4, 5]);
          ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(this.drag.x0, this.drag.y0); ctx.lineTo(this.drag.x, this.drag.y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(this.drag.x0, this.drag.y0, 3.5, 0, 6.283); ctx.fill();
        }
      }

      ctx.restore();
    }

    _onWallHit(b, wl, impact, canvasW) {
      b.bounces = (b.bounces || 0) + 1;
      const norm = TP.clamp(impact / 340, 0.15, 1);
      const col = (b.isSpecial || norm > 0.64) ? GOLD_BRIGHT : WHITE;
      b.ext = Math.max(b.ext, 0.14 + norm * 0.22);
      wl.deflectV += (b.isLead ? 160 : 85) * norm;
      wl.glow = Math.max(wl.glow, 0.35 + norm * 0.65);

      if (b.isLead && norm > 0.6) {
        this.trauma = Math.min(1, this.trauma + norm * 0.25);
        this.hitStop = Math.max(this.hitStop, 0.016 * norm);
      }

      const hx = b.x - wl.nx * b.r, hy = b.y - wl.ny * b.r;
      this.waves.push({ x: hx, y: hy, r: 3, maxR: 20 + norm * 32, life: 1, color: col });

      const count = Math.round((b.isLead ? 4 : 2) + norm * (b.isLead ? 7 : 3));
      const baseAng = Math.atan2(wl.ny, wl.nx);
      for (let k = 0; k < count && this.sparks.length < 150; k++) {
        const a = baseAng + (Math.random() - 0.5) * 1.4;
        const spd = 40 + Math.random() * (110 + norm * 130);
        this.sparks.push({
          x: hx, y: hy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
          size: 1.2 + Math.random() * 1.6, life: 1, decay: 1.3 + Math.random() * 0.9, color: col,
        });
      }

      if (TP.audio.enabled) {
        const pan = (hx / (canvasW || 1)) * 2 - 1;
        TP.audio.bounce(norm * (b.isLead ? 0.8 : 0.42), pan, b.isLead ? 1.0 : 1.35, wl.key);
      }
    }
  }

  TP.BounceArena = BounceArena;
})();
