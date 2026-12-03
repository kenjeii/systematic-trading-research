---
name: kinetic-strategy-visualizer
description: Use when building, styling, or extending an interactive kinetic visualization for any systematic trading strategy (multi-asset, single-asset, daily, or intraday). Covers the strategy-agnostic trace contract, separated art-vs-analytics architecture, multi-chamber regular-polygon bounce physics, visual-first throttling for high-frequency strategies, deep-space noir/white/gold luxury styling, and cooldown-limited classic ball-bounce Web Audio acoustics.
---

# Kinetic Strategy Visualizer (Tidepool)

Design and wire a relaxing, high-class interactive visualizer that separates kinetic physics art from traditional charts while staying 100% decoupled from any specific backtest engine.

## When to Use

- Turning a backtest or live paper-trading log into an enjoyable, ambient, real-time kinetic visualization.
- Plugging a new trading strategy (daily, intraday, long-only, long/short, 2-asset or 16+ stock basket) into `visualizer/` without touching the frontend code.
- Designing pure-line / pure-ball canvas physics animations with tactile bounce feel and safe Web Audio acoustics.

## 1. Strategy-Agnostic Data Contract (`strategy-trace/v1`)

Never hardcode strategy logic into the browser UI. Every backtest exports one self-contained trace file via `visualizer/exporters/trace_builder.py` (standard library only):

- **Required:** `dates[]` and at least one entry in `strategies[]` with `equity[]` of the same length.
- **Optional enrichments:** `assets[]` (symbol, group, prices), `weights{symbol: []}`, `trades[{i, symbol, side, notional, price, reason}]`, `regimes[{id, label, mood, spans}]`, `windows[{label, start, end, kind}]`, `events[]`, and `meta.arenaLayout` (`"auto"` or `"single"`).
- **Zero-server delivery:** Write `visualizer/traces/<name>.trace.js` (auto-updates `visualizer/traces/manifest.js`) so `visualizer/index.html` opens directly via `file://`, or export `.json` for drag-and-drop loading.
- **Parity rule:** When wrapping a frozen backtest engine to record holdings and orders, assert `np.allclose(recorded_equity, frozen_equity, rtol=0, atol=1e-6)` before writing the trace.
- **Repo hygiene:** Gitignore generated market-data traces (`visualizer/traces/*.trace.js`, `manifest.js`) and ship lightweight in-browser synthetic demos (`js/demo.js`) so the app always works out of the box.

## 2. Separated Multi-View Architecture

Do not cram kinetic art into a cramped corner of a dashboard. Separate the experience into three full-stage views sharing one bottom transport bar (`V` to cycle):

1. **Bounce (`#view-bounce`, default):** Full-stage kinetic ball-rolling and wall-bouncing arena with a minimal floating HUD (date, regime pill, equity, return, drawdown) and a single bottom whisper bar.
2. **Garden (`#view-garden`):** Full-stage breathing asset orbs sized by portfolio weight, with capital-flow particles on rebalances.
3. **Analytics (`#view-analytics`):** Dedicated Equity Journey + Drawdown Tide canvas, benchmark comparison chips, 8-cell stats grid, and Bot Journal.

**Layout invariants:**
- Keep `<header>` single-line (`select { height: 30px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }`) and blur `<select>` on `change` so keyboard shortcuts (`Space`, `V`, `End`, `1`–`5`, `M`, `Z`) never get trapped.
- Render only the active view's canvas in `requestAnimationFrame` for steady 60 fps.
- Allow `#view-analytics` to scroll vertically on compact viewports so charts never collapse or collide with the bottom transport bar.

## 3. Multi-Chamber Regular-Polygon Geometry

Avoid stretching a single polygon into a wide, flat rectangle/octagon. Always render **true 1:1 regular polygons** adapted to the strategy's asset count:

- **2 assets:** Two balanced twin regular polygons (Left / Right).
- **4–9 assets:** Three watch-dial chambers grouped by role (`Growth` · `Sanctuary` · `Macro`), with the center chamber slightly elevated and faint dashed bridge lines between centers.
- **10+ assets (or `meta.arenaLayout === "single"`):** One grand, true-proportion regular polygon (`R = Math.min(h/2 - 40, w/2 - 72)`) with all asset tickers spaced cleanly around the perimeter and twin lead balls inside.

## 4. Visual-First Bounce Physics

The visual rhythm must stay crisp and legible even when a strategy trades every bar:

- **Pure lines & pure balls:** Draw walls as crisp solid lines (`1–3.2 px`) using quadratic Bézier curves that physically bow outward on impact and spring back via Hooke's law (`deflectV += (-k * deflect - d * deflectV) * dt`). Draw balls as pure flat solid circles with velocity-aligned, volume-conserving squash & stretch (`scaleX = s`, `scaleY = 1 / s`) and thin tapered line trails — no muddy glow bars or heavy 3D sphere gradients.
- **Visual-first throttling (never hijack balls mid-flight):**
  - Gate lead-ball steering with a cooldown (`~420 ms`) and rebalance marble launches with a burst throttle (`~170 ms`) so every ball finishes its arc and visibly strikes & bounces off a wall.
  - Use `4×` physics sub-stepping so fast marbles never tunnel through walls.
  - When capping active marbles, prefer evicting marbles that have already bounced (`bounces > 0`).
- **Cross-chamber transfers:** When capital moves between chambers, launch a crisp golden arc from the sold wall to the bought wall.
- **Interactive play:** Click inside any chamber to nudge its lead ball; drag-and-flick to launch bonus marbles.
- **Whisper hygiene:** Deduplicate floating labels per chamber (and suppress top floating labels in single-polygon mode where perimeter tickers sit at 12 o'clock).

## 5. Luxury 3-Color Visual Hierarchy

Enforce a disciplined **Deep Space Black · Pure White · Real Metallic Gold** palette:

- **Deep space background (`js/sky.js`):** Pitch-black void (`#000000`) with a subtle radial midnight cosmic gradient (`#0b0d14` → `#040508` → `#000000`), whisper-faint diagonal dust veil, 3-tier drifting starfield with crisp 4-point cross-sparkle stars, and occasional silent shooting stars.
- **Pure white (`#ffffff`) is the basic color:** Default walls, lead balls, active navigation tabs, pace pills, equity curve, Garden orbs, and timeline playhead.
- **Real metallic antique gold (`#c99738` / `#dda948`, warm ochre-amber, never lemon yellow) is reserved strictly for special events:** Rebalance wall flashes, shockwave rings, rebalance marbles, cross-chamber transfer arcs, buy tags, equity-high zenith gleam, crisis-regime badges, OOS dividers, and active play/sound states.

## 6. Classic Ball-Bounce Acoustics with Explosion Protection

Replace continuous background music with crisp, tactile ball-bouncing acoustics synthesized in Web Audio (`js/audio.js`, zero audio files):

- **Bounce timbre:** Short downward pitch-bent sine body (`1.45× → 1.0× → 0.82×` over `~90 ms`) layered with a bandpass-filtered noise contact click (`~12 ms`), stereo-panned to the impact X-position.
- **Multi-layer cooldown & safety limits** (prevents audio stacking/clipping at high playback speeds):
  - Hard minimum cooldown between any two sounds (`70 ms`).
  - Maximum simultaneous active voices (`4`).
  - Rolling 1-second burst cap (`10` sounds/sec).
  - Brickwall Web Audio `DynamicsCompressorNode` (`threshold: -14 dB`, `ratio: 8`).

## 7. Quick Checklist for Adding a New Strategy

1. Write a short exporter using `TraceBuilder` (see `visualizer/exporters/example_sma_crossover.py`).
2. Assert equity parity against the strategy's canonical backtest engine.
3. Run the exporter to generate `visualizer/traces/<name>.trace.js` and refresh `visualizer/index.html`.
4. Verify in the browser: `0` console/network errors, clean layout across **Bounce**, **Garden**, and **Analytics**, crisp wall bounces at `glide`/`fly` pace, and cooldown-safe audio when pressing `M`.
