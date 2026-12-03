/* Trace loading, validation and derived analytics.
   A trace is the strategy-agnostic contract between any backtest and the UI —
   see TRACE_SCHEMA.md. Everything here is O(n) precomputation so the render
   loop can ask for any statistic at any date in O(1). */
(function () {
  const TP = window.TP;

  const PPY = { "1m": 252 * 390, "5m": 252 * 78, "15m": 252 * 26, "30m": 252 * 13, "1h": 252 * 6.5, "1H": 252 * 6.5,
    "4h": 252 * 1.625, "1D": 252, "1d": 252, "1W": 52, "1w": 52, "1M": 12 };

  function fail(msg) { throw new Error("Invalid trace: " + msg); }

  function parseText(text) {
    text = text.trim();
    if (text.startsWith("{")) return JSON.parse(text);
    const a = text.indexOf(".push("), b = text.lastIndexOf(")");
    if (a >= 0 && b > a) return JSON.parse(text.slice(a + 6, b));
    fail("expected JSON or a .trace.js file");
  }

  function prepare(raw) {
    if (!raw || typeof raw !== "object") fail("not an object");
    if (raw.schema && !String(raw.schema).startsWith("strategy-trace/")) fail("unknown schema " + raw.schema);
    const dates = raw.dates;
    if (!Array.isArray(dates) || dates.length < 2) fail("dates[] needs at least 2 entries");
    const n = dates.length;
    const meta = Object.assign({ name: "Untitled strategy", currency: "USD", frequency: "1D", windows: [], params: {}, headline: {}, links: [] }, raw.meta || {});
    const initial = +meta.initialCapital || (raw.strategies?.[0]?.equity?.[0] ?? 1);
    meta.initialCapital = initial;
    const ppy = +meta.periodsPerYear || PPY[meta.frequency] || 252;

    const assets = (raw.assets || []).map((a, k) => ({
      symbol: a.symbol, label: a.label || a.symbol, group: a.group || "Other",
      color: a.color || "#cfd8dc", prices: a.prices || null, index: k,
    }));
    const assetMap = Object.fromEntries(assets.map((a) => [a.symbol, a]));

    if (!Array.isArray(raw.strategies) || !raw.strategies.length) fail("strategies[] is empty");
    const palette = ["#7fe0c8", "#9ab8ff", "#f7c59f", "#e3a9d4", "#c5e1a5", "#ffd59e"];
    const strategies = raw.strategies.map((s, k) => {
      if (!Array.isArray(s.equity) || s.equity.length !== n) fail(`strategy ${s.id}: equity length ${s.equity?.length} ≠ ${n}`);
      return derive(Object.assign({ kind: "strategy", color: palette[k % palette.length] }, s), n, initial, ppy);
    });

    // Assets referenced by weights but not declared get a neutral entry.
    strategies.forEach((s) => s.symbols.forEach((sym) => {
      if (!assetMap[sym]) {
        const a = { symbol: sym, label: sym, group: sym === "CASH" ? "Cash" : "Other", color: sym === "CASH" ? "#b9c4cf" : "#cfd8dc", prices: null, index: assets.length };
        assets.push(a); assetMap[sym] = a;
      }
    }));

    const regimes = (raw.regimes || []).map((r) => Object.assign({ color: "#6f7fa8", mood: "storm", spans: [] }, r));
    const regimeAt = new Int16Array(n).fill(-1);
    regimes.forEach((r, k) => r.spans.forEach(([a, b]) => { for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i++) regimeAt[i] = k; }));

    const windows = (meta.windows || []).map((w) => {
      const startIdx = dates.findIndex((d) => d >= w.start);
      let endIdx = -1;
      for (let i = n - 1; i >= 0; i--) if (dates[i] <= (w.end || dates[n - 1])) { endIdx = i; break; }
      return Object.assign({}, w, { startIdx, endIdx });
    }).filter((w) => w.startIdx >= 0 && w.endIdx >= w.startIdx);

    const indicators = (raw.indicators || []).filter((ind) => Array.isArray(ind.values) && ind.values.length === n);
    const events = (raw.events || []).filter((e) => e.i >= 0 && e.i < n);

    const model = { raw, meta, dates, n, ppy, assets, assetMap, strategies, regimes, regimeAt, windows, indicators, events };
    model.strategyById = Object.fromEntries(strategies.map((s) => [s.id, s]));
    strategies.forEach((s) => { s.journal = buildJournal(model, s); });
    model.years = (n / ppy).toFixed(1);
    return model;
  }

  function derive(s, n, initial, ppy) {
    const eq = s.equity.map(Number);
    const ret = new Float64Array(n), peak = new Float64Array(n), dd = new Float64Array(n), mdd = new Float64Array(n);
    const sumR = new Float64Array(n), sumR2 = new Float64Array(n);
    let pk = initial, worst = 0, a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const prev = i === 0 ? initial : eq[i - 1];
      ret[i] = prev > 0 ? eq[i] / prev - 1 : 0;
      a += ret[i]; b += ret[i] * ret[i]; sumR[i] = a; sumR2[i] = b;
      pk = Math.max(pk, eq[i]); peak[i] = pk;
      dd[i] = pk > 0 ? eq[i] / pk - 1 : 0;
      worst = Math.min(worst, dd[i]); mdd[i] = worst;
    }
    const weights = s.weights || null;
    const symbols = weights ? Object.keys(weights) : [];
    const maxAbsW = {};
    symbols.forEach((sym) => {
      let m = 0;
      for (const v of weights[sym]) if (v != null) m = Math.max(m, Math.abs(v));
      maxAbsW[sym] = m;
    });
    const tradesByDay = new Map();
    (s.trades || []).forEach((t) => {
      if (t.i < 0 || t.i >= n) return;
      if (!tradesByDay.has(t.i)) tradesByDay.set(t.i, []);
      tradesByDay.get(t.i).push(t);
    });
    const tradeCount = new Int32Array(n);
    let c = 0;
    for (let i = 0; i < n; i++) { c += tradesByDay.get(i)?.length || 0; tradeCount[i] = c; }
    const tradeDays = [...tradesByDay.keys()].sort((x, y) => x - y);

    return Object.assign(s, {
      eq, ret, peak, dd, mdd, sumR, sumR2, weights, symbols, maxAbsW, tradesByDay, tradeCount, tradeDays, ppy, initial,
      minEq: eq.reduce((a, v) => Math.min(a, v), Infinity), maxEq: eq.reduce((a, v) => Math.max(a, v), -Infinity),
      statsAt(i) {
        const k = i + 1;
        const mean = sumR[i] / k;
        const variance = k > 1 ? (sumR2[i] - k * mean * mean) / (k - 1) : 0;
        const sd = Math.sqrt(Math.max(variance, 0));
        const total = eq[i] / initial - 1;
        return {
          equity: eq[i], total,
          cagr: k >= Math.min(20, n) ? Math.pow(eq[i] / initial, ppy / k) - 1 : null,
          vol: sd * Math.sqrt(ppy),
          sharpe: sd > 0 && k > 5 ? (mean / sd) * Math.sqrt(ppy) : null,
          dd: dd[i], mdd: mdd[i], trades: tradeCount[i], peak: peak[i],
        };
      },
      weightAt(sym, x) {
        // fractional index → smoothly interpolated weight
        const w = weights?.[sym];
        if (!w) return 0;
        const i0 = Math.floor(x), i1 = Math.min(i0 + 1, n - 1), t = x - i0;
        return TP.lerp(w[i0] ?? 0, w[i1] ?? 0, t);
      },
    });
  }

  /* Calm, human-readable narration of what the bot did. Generic: works for
     any trace; strategy-specific color comes from trace.events. */
  function buildJournal(model, s) {
    const out = [];
    const { dates, n, windows, regimes, meta } = model;
    const bench = model.strategies.find((x) => x.kind === "benchmark");
    const minTurn = meta.journalMinTurnover ?? 0.01;

    windows.forEach((w) => {
      if (w.startIdx <= 0) return;
      const extra = w.kind === "oos" ? " — parameters frozen, this is the honest test." : w.kind === "live" ? " — real-time trading begins." : ".";
      out.push({ i: w.startIdx, kind: "window", html: `Entering <b>${TP.escape(w.label)}</b>${extra}` });
    });

    const ev = model.events.filter((e) => !e.strategy || e.strategy === s.id);
    ev.forEach((e) => out.push({ i: e.i, kind: e.kind || "info", html: TP.escape(e.text) }));
    if (!ev.some((e) => e.kind === "regime")) {
      regimes.forEach((r) => r.spans.forEach(([a, b]) => {
        if (b - a < 2) return;
        out.push({ i: a, kind: "regime", html: `Entered <b>${TP.escape(r.label)}</b>.` });
        if (b < n - 1) out.push({ i: b + 1, kind: "regime", html: `Left <b>${TP.escape(r.label)}</b> after ${b - a + 1} bars.` });
      }));
    }

    // Rebalances
    s.tradeDays.forEach((i) => {
      const trades = s.tradesByDay.get(i);
      const eqv = i > 0 ? s.eq[i - 1] : s.initial;
      const notional = trades.reduce((a, t) => a + Math.abs(t.notional || 0), 0);
      const turnover = eqv > 0 ? notional / eqv : 0;
      if (trades[0].notional != null && turnover < minTurn) return;
      const top = trades.slice().sort((a, b) => Math.abs(b.notional || 0) - Math.abs(a.notional || 0)).slice(0, 4);
      const tags = top.map((t) => {
        let dw = "";
        if (s.weights?.[t.symbol] && i > 0) {
          const d = (s.weights[t.symbol][i] ?? 0) - (s.weights[t.symbol][i - 1] ?? 0);
          if (Math.abs(d) >= 0.001) dw = " " + (d > 0 ? "+" : "−") + Math.abs(d * 100).toFixed(1) + "%";
        }
        return `<span class="tag ${t.side === "sell" ? "sell" : "buy"}">${t.side === "sell" ? "↓" : "↑"}${TP.escape(t.symbol)}${dw}</span>`;
      }).join("");
      const why = trades[0].reason ? `<b>${TP.escape(trades[0].reason)}</b> · ` : "";
      out.push({ i, kind: "trade", html: `${why}rebalanced ${(turnover * 100).toFixed(1)}% ${tags}` });
    });

    // Highs, drawdown milestones, year closes
    const levels = [-0.03, -0.05, -0.08, -0.1, -0.15, -0.2, -0.3, -0.4, -0.5];
    let lastHigh = 0, episodeWorst = 0, crossed = 0;
    for (let i = 1; i < n; i++) {
      if (s.eq[i] > s.peak[i - 1]) {
        const gap = i - lastHigh;
        if (gap >= 21) {
          const rec = episodeWorst <= -0.03 ? ` Fully recovered from ${TP.fmtPct(episodeWorst, 1)}.` : "";
          out.push({ i, kind: "high", html: `A new equity high after <b>${gap}</b> bars of patience.${rec}` });
        }
        lastHigh = i; episodeWorst = 0; crossed = 0;
      } else {
        episodeWorst = Math.min(episodeWorst, s.dd[i]);
        while (crossed < levels.length && s.dd[i] <= levels[crossed]) {
          out.push({ i, kind: "dd", html: `Drawdown reaches <b>${TP.fmtPct(levels[crossed], 0)}</b> — the bot keeps following its rules.` });
          crossed++;
        }
      }
      if (dates[i].slice(0, 4) !== dates[i - 1].slice(0, 4)) {
        const y = dates[i - 1].slice(0, 4);
        let j = i - 1;
        while (j > 0 && dates[j - 1].slice(0, 4) === y) j--;
        const base = j > 0 ? s.eq[j - 1] : s.initial;
        const r = s.eq[i - 1] / base - 1;
        let cmp = "";
        if (bench && bench !== s) {
          const bb = j > 0 ? bench.eq[j - 1] : bench.initial;
          cmp = ` <span style="color:var(--faint)">(${TP.escape(bench.name)} ${TP.fmtPct(bench.eq[i - 1] / bb - 1, 1, true)})</span>`;
        }
        out.push({ i, kind: "year", html: `<b>${y}</b> closed at ${TP.fmtPct(r, 1, true)}${cmp}` });
      }
    }
    out.sort((a, b) => a.i - b.i);
    return out;
  }

  TP.Trace = { prepare, parseText };
})();
