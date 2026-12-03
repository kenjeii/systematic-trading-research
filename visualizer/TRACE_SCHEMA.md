# Strategy Trace Schema (`strategy-trace/v1`)

Tidepool is completely decoupled from any specific backtest engine. Any trading strategy — daily or intraday, long-only or long/short, single-asset or multi-asset — can be visualized by exporting a single **trace** file.

## Two Delivery Formats

1. **Auto-loaded `.trace.js`** (recommended for local use):
   ```js
   (window.STRATEGY_TRACES=window.STRATEGY_TRACES||[]).push({ /* trace JSON */ });
   ```
   When saved into `visualizer/traces/*.trace.js`, `TraceBuilder.write()` automatically updates `visualizer/traces/manifest.js` so opening `visualizer/index.html` directly from disk (`file://`) loads all traces without needing a web server.
2. **Standalone `.json`**:
   The raw JSON object. Drag-and-drop onto the Tidepool window or click the **Load (`⇪`)** button in the top bar.

## JSON Structure

```jsonc
{
  "schema": "strategy-trace/v1",
  "meta": {
    "name": "My Strategy",
    "description": "Plain-English summary shown in the info modal.",
    "currency": "USD",            // USD, EUR, GBP, JPY, TWD, CNY, HKD, ...
    "frequency": "1D",            // 1m, 5m, 15m, 30m, 1h, 4h, 1D, 1W, 1M
    "initialCapital": 100000,
    "periodsPerYear": 252,        // optional; inferred from frequency if omitted
    "windows": [
      { "label": "In-Sample", "start": "2017-01-01", "end": "2023-12-29", "kind": "is" },
      { "label": "Blind OOS", "start": "2024-01-01", "end": "2026-11-30", "kind": "oos" }
    ],
    "params": { "Rebalance": "21D", "Costs": "5 bps/side" },
    "headline": {
      "my_strat": { "CAGR": "10.54%", "Sharpe": "1.22" }
    },
    "links": [{ "label": "Report", "href": "../README.md" }],
    "source": "path or repo name"
  },
  "dates": ["2017-01-03", "2017-01-04", "..."],
  "assets": [
    {
      "symbol": "SPY",
      "label": "S&P 500",
      "group": "Equity",          // determines default orb color; "Cash" sits at center
      "color": "#f2b880",         // optional hex override
      "prices": [225.24, 226.58]  // optional; same length as dates[]
    }
  ],
  "strategies": [
    {
      "id": "my_strat",
      "name": "My Strategy",
      "kind": "strategy",         // "strategy" or "benchmark"
      "color": "#7fe0c8",
      "description": "Optional one-liner.",
      "equity": [100000.0, 100320.5],  // required; same length as dates[]
      "weights": {                     // optional; signed for shorts; same length as dates[]
        "SPY": [0.5, 0.5],
        "SHY": [0.5, 0.5]
      },
      "trades": [                      // optional; drives particles, bells, and journal
        {
          "i": 1,                      // index into dates[]
          "symbol": "SPY",
          "side": "buy",               // "buy" or "sell"
          "notional": 4424.85,
          "price": 194.67,
          "qty": 22.73,
          "reason": "Monthly rebalance"
        }
      ]
    }
  ],
  "regimes": [
    {
      "id": "crisis_gate",
      "label": "Equity crisis gate",
      "color": "#6f7fa8",
      "mood": "storm",            // "storm" (rain + darker chords) | "calm" | "warm"
      "description": "Shown in the info modal.",
      "spans": [[447, 447], [456, 464]]  // inclusive [startIdx, endIdx] pairs
    }
  ],
  "indicators": [
    {
      "id": "spy_sma200",
      "label": "SPY SMA200",
      "asset": "SPY",
      "pane": "price",
      "color": "#ffd59e",
      "values": [null, 210.4]
    }
  ],
  "events": [
    { "i": 447, "text": "Crisis gate engaged", "kind": "regime", "strategy": null }
  ]
}
```

## Minimal Python Example

Use [`exporters/trace_builder.py`](exporters/trace_builder.py) (standard library only):

```python
import sys
sys.path.insert(0, "visualizer/exporters")
from trace_builder import TraceBuilder

tb = TraceBuilder("My New Strategy", initial_capital=100_000)
tb.set_dates(dates)
tb.add_asset("SPY", prices=spy_close, group="Equity", label="S&P 500")
tb.add_strategy("bot", "My Bot", equity=equity_series, weights={"SPY": w_spy}, trades=trades)
tb.add_strategy("bh", "SPY Buy&Hold", equity=bh_series, kind="benchmark")
tb.add_regime("risk_off", "Risk-off", mask=risk_off_bool_mask, mood="storm")
tb.write("visualizer/traces/my_new_strategy.trace.js")
```

Only `dates` and at least one strategy's `equity` array are strictly required — `weights`, `trades`, `regimes`, `indicators`, and `events` are all optional and gracefully enhance the garden, soundscape, sky, and journal when present.
