# Tidepool — Interactive Trading Strategy Visualizer

A calm, ambient web visualizer for systematic trading strategies, built for [`kenjeii/systematic-trading-research`](https://github.com/kenjeii/systematic-trading-research) and designed to work with **any** future strategy via a simple JSON trace format.

## Quick Start

- **Try it live online (GitHub Pages):** https://kenjeii.github.io/systematic-trading-research/visualizer/
- **Open directly from disk** (no build step, no server required):
  Open [`visualizer/index.html`](index.html) in Chrome, Edge, Firefox, or Safari.
- **Or serve locally** if you prefer:
   ```bash
   python -m http.server 8080 --directory visualizer
   ```
   Then visit `http://localhost:8080`.

Press **`Space`** to begin playback, **`M`** to toggle the generative ambient soundscape, and **`Z`** for Zen mode.

## Three Separated Views (`V` to switch)

Instead of cramming animations into a dashboard corner, Tidepool separates kinetic art from analytical charts:

1. **Bounce (`Kinetic Bounce Arena`, default)** — A full-stage, interactive ball-rolling & wall-bouncing arena where each glowing elastic wall represents an asset in the portfolio. Rebalances ricochet capital between asset walls with Hooke's-law squash & stretch, elastic wall deflection, luminous color-shifting ribbon trails, shockwaves, directional sparks, micro hit-stop, and pentatonic chimes. Click anywhere to nudge the lead marble, or drag-and-flick to launch bonus zen marbles.
2. **Garden (`Portfolio Garden`)** — A dedicated full-stage view of breathing asset orbs sized by portfolio weight, with glowing capital-flow particles and ripples on each rebalance.
3. **Analytics (`Charts & Journal`)** — The clean analytical view with the Equity Journey & Drawdown Tide chart, benchmark comparison toggles, live stats grid, and Bot Journal.

All three views share the same **Living Night Sky & Weather** (stars, fireflies, aurora near equity highs, rain in storm regimes), **Generative Ambient Soundscape** (`M`), **Zen Mode** (`Z`), and bottom timeline transport.

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Play / pause |
| `V` | Switch view (`Bounce` → `Garden` → `Analytics`) |
| `←` / `→` | Step 1 bar (`Shift` for 21 bars / ~1 month) |
| `1` – `5` | Pace: `drift` · `stroll` · `walk` · `glide` · `fly` |
| `Home` / `End` | Jump to start / end |
| `M` | Toggle ambient sound |
| `Z` | Toggle Zen mode |
| `L` / `R` | Toggle log scale / reveal full path (in Analytics) |
| `I` / `H` | Strategy info / help modal |

## Included Exporters

Run from the repository root:

```bash
# Study 02: V5 Multi-Regime ETF Dual-Core (asserts bit-level parity with frozen V5 engine)
python visualizer/exporters/export_study02.py

# Template example: SPY 50/200 SMA trend switch into IEF
python visualizer/exporters/example_sma_crossover.py
```

Both write `visualizer/traces/*.trace.js` and update `visualizer/traces/manifest.js` automatically. A built-in synthetic demo (`js/demo.js`) is also included so the app always works even before market data is downloaded.

## Plugging in Future Strategies

Any strategy (Python, R, JS, or any backtester) can be visualized by writing a `strategy-trace/v1` file — either via `visualizer/exporters/trace_builder.py` or by generating JSON directly and dragging it onto the page. See [`TRACE_SCHEMA.md`](TRACE_SCHEMA.md) for the full specification and minimal example.
