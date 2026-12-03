/* Built-in synthetic demo so the visualiser is never empty — e.g. on a fresh
   clone where market data (gitignored) has not been downloaded yet.
   It is generated with the exact same trace format exporters produce. */
(function () {
  const TP = window.TP;

  function rng(seed) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }
  function gauss(r) {
    const u = Math.max(r(), 1e-9), v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  TP.buildDemoTrace = function () {
    const r = rng(20261203);
    const n = 1500;
    const dates = [];
    const d = new Date(Date.UTC(2020, 0, 2));
    while (dates.length < n) {
      const wd = d.getUTCDay();
      if (wd !== 0 && wd !== 6) dates.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() + 1);
    }
    const specs = [
      { symbol: "ALPHA", label: "Synthetic equity", group: "Equity", mu: 0.09, vol: 0.18 },
      { symbol: "BETA", label: "Synthetic bonds", group: "Treasury", mu: 0.03, vol: 0.07 },
      { symbol: "GAMMA", label: "Synthetic gold", group: "Gold", mu: 0.05, vol: 0.14 },
    ];
    // market "stress" regime: slow two-state switching
    const stress = [];
    let st = false;
    for (let i = 0; i < n; i++) { if (r() < (st ? 0.02 : 0.006)) st = !st; stress.push(st); }
    const prices = specs.map(() => [100]);
    for (let i = 1; i < n; i++) {
      const common = gauss(r);
      specs.forEach((s, k) => {
        const vol = s.vol * (stress[i] ? 1.9 : 1) / Math.sqrt(252);
        const drift = (stress[i] ? (k === 0 ? -0.35 : 0.08) : s.mu) / 252;
        const shock = k === 0 ? common : k === 1 ? -0.4 * common + 0.9 * gauss(r) : 0.2 * common + 0.95 * gauss(r);
        prices[k].push(prices[k][i - 1] * Math.exp(drift + vol * shock));
      });
    }
    // Strategy: weekly, hold assets above their 60-bar mean, inverse-vol sized.
    const W = specs.map(() => new Array(n).fill(0));
    const cashW = new Array(n).fill(1);
    const eq = new Array(n).fill(100000);
    const trades = [];
    let hold = specs.map(() => 0), cash = 100000, target = null;
    for (let i = 0; i < n; i++) {
      if (target) {
        const total = cash + hold.reduce((a, q, k) => a + q * prices[k][i], 0);
        target.forEach((w, k) => {
          const delta = w * total - hold[k] * prices[k][i];
          if (Math.abs(delta) > 50) {
            trades.push({ i, symbol: specs[k].symbol, side: delta > 0 ? "buy" : "sell", notional: Math.abs(delta), price: prices[k][i], reason: "Weekly trend check" });
            hold[k] += delta / prices[k][i]; cash -= delta + Math.abs(delta) * 0.0005;
          }
        });
        target = null;
      }
      const val = hold.map((q, k) => q * prices[k][i]);
      eq[i] = cash + val.reduce((a, b) => a + b, 0);
      val.forEach((v, k) => (W[k][i] = v / eq[i]));
      cashW[i] = cash / eq[i];
      if (i >= 60 && i % 5 === 0) {
        const raw = specs.map((s, k) => {
          const p = prices[k];
          let m = 0; for (let j = i - 59; j <= i; j++) m += p[j]; m /= 60;
          let v = 0; for (let j = i - 19; j <= i; j++) { const x = Math.log(p[j] / p[j - 1]); v += x * x; }
          v = Math.sqrt(v / 20 * 252);
          return p[i] > m ? 0.1 / Math.max(v, 0.05) : 0;
        });
        const sum = raw.reduce((a, b) => a + b, 0);
        target = raw.map((x) => (sum > 1 ? x / sum : x) * 0.98);
      }
    }
    const bench = prices[0].map((p) => 100000 * p / prices[0][0]);
    const spans = [];
    let a = null;
    stress.forEach((s, i) => { if (s && a === null) a = i; if (!s && a !== null) { spans.push([a, i - 1]); a = null; } });
    if (a !== null) spans.push([a, n - 1]);
    const colors = { Equity: "#f2b880", Treasury: "#8fc1e3", Gold: "#f5d68a" };
    const weights = Object.fromEntries(specs.map((s, k) => [s.symbol, W[k].map((x) => +x.toFixed(4))]));
    weights.CASH = cashW.map((x) => +x.toFixed(4));
    return {
      schema: "strategy-trace/v1",
      meta: {
        name: "Demo · Synthetic trend garden",
        description: "A synthetic three-asset market with calm and stressed regimes. The bot checks trends weekly and sizes holdings by inverse volatility. Use it to explore the interface — then export your own strategies with visualizer/exporters/trace_builder.py.",
        currency: "USD", frequency: "1D", initialCapital: 100000,
        windows: [{ label: "Development", start: dates[0], end: dates[999], kind: "is" }, { label: "Out-of-sample", start: dates[1000], end: dates[n - 1], kind: "oos" }],
        params: { "Rebalance": "every 5 bars", "Trend filter": "Close > 60-bar mean", "Sizing": "10% / vol20, capped at 98% gross", "Costs": "5 bps" },
        source: "generated in the browser (js/demo.js)",
      },
      dates,
      assets: specs.map((s, k) => ({ symbol: s.symbol, label: s.label, group: s.group, color: colors[s.group], prices: prices[k].map((x) => +x.toFixed(3)) })),
      strategies: [
        { id: "demo_trend", name: "Trend garden bot", kind: "strategy", color: "#7fe0c8", equity: eq.map((x) => +x.toFixed(2)), weights, trades },
        { id: "demo_bh", name: "ALPHA Buy&Hold", kind: "benchmark", color: "#c7d2fe", equity: bench.map((x) => +x.toFixed(2)) },
      ],
      regimes: [{ id: "stress", label: "Stressed market", color: "#6f7fa8", mood: "storm", spans }],
      indicators: [],
      events: [],
    };
  };

  /* Second built-in demo: a 16-stock frequent-trading basket rendered as one
     grand regular polygon — built purely for kinetic visualization. */
  TP.buildBasketDemoTrace = function () {
    const r = rng(20261204);
    const n = 600;
    const dates = [];
    const d = new Date(Date.UTC(2024, 0, 2));
    while (dates.length < n) {
      const wd = d.getUTCDay();
      if (wd !== 0 && wd !== 6) dates.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() + 1);
    }
    const tickers = [
      "AAPL", "MSFT", "NVDA", "AMZN", "GOOG", "META", "TSLA", "AVGO",
      "JPM", "V", "LLY", "UNH", "XOM", "COST", "HD", "NFLX",
    ];
    const m = tickers.length;
    const stress = [];
    let st = false;
    for (let i = 0; i < n; i++) { if (r() < (st ? 0.035 : 0.008)) st = !st; stress.push(st); }

    const prices = tickers.map(() => [100]);
    const rets = tickers.map(() => [0]);
    for (let i = 1; i < n; i++) {
      const mkt = gauss(r) * (stress[i] ? 0.017 : 0.0085);
      const drift = stress[i] ? -0.0012 : 0.00055;
      for (let k = 0; k < m; k++) {
        const idio = gauss(r) * 0.014;
        const rt = drift + (0.75 + (k % 4) * 0.12) * mkt + idio;
        rets[k].push(rt);
        prices[k].push(prices[k][i - 1] * Math.exp(rt));
      }
    }

    // Frequent rotation: every bar, shift weight toward the strongest short-term movers
    const W = tickers.map(() => new Array(n).fill(1 / m));
    const eq = new Array(n).fill(100000);
    const eqBench = new Array(n).fill(100000);
    const trades = [];
    let curW = new Array(m).fill(1 / m);

    for (let i = 1; i < n; i++) {
      let portRet = 0, bmRet = 0;
      for (let k = 0; k < m; k++) {
        const rr = prices[k][i] / prices[k][i - 1] - 1;
        portRet += curW[k] * rr;
        bmRet += (1 / m) * rr;
      }
      eqBench[i] = eqBench[i - 1] * (1 + bmRet);

      // Compute short-horizon scores & rotate frequently (every 2 bars)
      let cost = 0;
      if (i >= 5 && i % 2 === 0) {
        const scores = tickers.map((_, k) => {
          const mom5 = prices[k][i] / prices[k][i - 5] - 1;
          const rev1 = -(prices[k][i] / prices[k][i - 1] - 1) * 0.4;
          return mom5 + rev1 + (r() - 0.5) * 0.025;
        });
        const ranked = scores.map((v, k) => ({ v, k })).sort((a, b) => b.v - a.v);
        const target = new Array(m).fill(0);
        // Concentrate into top 6 names with smooth decay
        const slots = [0.24, 0.20, 0.17, 0.15, 0.13, 0.11];
        for (let j = 0; j < slots.length; j++) target[ranked[j].k] = slots[j];
        // Blend 55% toward target for brisk, continuous trading activity
        const nextW = curW.map((w, k) => TP.lerp(w, target[k], 0.55));
        const eqBefore = eq[i - 1] * (1 + portRet);
        let turn = 0;
        for (let k = 0; k < m; k++) {
          const dw = nextW[k] - curW[k];
          if (Math.abs(dw) > 0.015) {
            const not = Math.abs(dw) * eqBefore;
            turn += Math.abs(dw);
            trades.push({
              i, symbol: tickers[k], side: dw > 0 ? "buy" : "sell",
              notional: +not.toFixed(2), price: +prices[k][i].toFixed(2),
              reason: "Fast basket rotation",
            });
          }
        }
        cost = turn * 0.0002;
        curW = nextW;
      }
      eq[i] = eq[i - 1] * (1 + portRet - cost);
      for (let k = 0; k < m; k++) W[k][i] = curW[k];
    }

    const spans = [];
    let a = null;
    stress.forEach((s, i) => { if (s && a === null) a = i; if (!s && a !== null) { spans.push([a, i - 1]); a = null; } });
    if (a !== null) spans.push([a, n - 1]);

    const weights = Object.fromEntries(tickers.map((sym, k) => [sym, W[k].map((x) => +x.toFixed(4))]));
    return {
      schema: "strategy-trace/v1",
      meta: {
        name: "Demo · 16-Stock Frequent Rotation",
        description: "Visualization demo: a high-frequency 16-stock rotation basket rendered as one grand regular polygon. Rotates capital every 2 bars across 16 equities so you can watch continuous bounces, wall flexes, and golden rebalance bursts.",
        currency: "USD", frequency: "1D", initialCapital: 100000,
        arenaLayout: "single",
        params: { "Basket": "16 US large-cap equities", "Cadence": "Every 2 bars (frequent)", "Active holdings": "Top 6 rotated continuously", "Purpose": "Synthetic visualization demo" },
        source: "generated in the browser (js/demo.js)",
      },
      dates,
      assets: tickers.map((sym, k) => ({ symbol: sym, label: sym, group: "Equity", color: "#ffffff", prices: prices[k].map((x) => +x.toFixed(2)) })),
      strategies: [
        { id: "basket_16", name: "16-Stock Fast Rotation", kind: "strategy", color: "#ffffff", equity: eq.map((x) => +x.toFixed(2)), weights, trades },
        { id: "basket_ew", name: "Equal-Weight 16", kind: "benchmark", color: "#9898a0", equity: eqBench.map((x) => +x.toFixed(2)) },
      ],
      regimes: [{ id: "vol_burst", label: "High-volatility regime", color: "#c99738", mood: "storm", spans }],
      indicators: [],
      events: [],
    };
  };
})();
