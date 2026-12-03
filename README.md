# Systematic Trading Research

![Python](https://img.shields.io/badge/Python-3.11%2B-blue)
![Tests](https://img.shields.io/badge/tests-33%20passed-brightgreen)
![Data](https://img.shields.io/badge/data-Alpaca%20SIP-orange)
![License](https://img.shields.io/badge/license-CC0--1.0-lightgrey)
[![Live Visualizer](https://img.shields.io/badge/Live%20Visualizer-Tidepool-c99738)](https://kenjeii.github.io/systematic-trading-research/visualizer/)

A disciplined systematic trading research lab containing both **negative falsification studies** and **blind-OOS-verified production strategies**, built on real Alpaca SIP data with date-sealed splits, Close-T → Open-T+1 execution, realistic friction, and pre-registered verdicts.

> **Interactive Demo:** [**Launch Tidepool — Live Kinetic Strategy Visualizer ↗**](https://kenjeii.github.io/systematic-trading-research/visualizer/)  
> Watch trading bots rebalance in real time inside a deep-space multi-chamber bounce arena (`Bounce`), portfolio orb view (`Garden`), or traditional equity/drawdown charts (`Analytics`). Works directly in the browser with no install — press `Space` to play, `V` to switch views, and `M` for bounce acoustics.

## Research Portfolio at a Glance

| Study | Topic | Asset class / window | Verdict | Headline metrics | Read |
|---|---|---|---|---|---|
| **Study 01** | Pure-OHLCV reversal & momentum | 12 × 15m equities + 48 × 6Y daily stocks; 7 phases | **FALSIFIED ❌** | 15m OOS Net -3873.96 @2 bps, PF 0.768; daily best +6.22% vs SPY +30.39%, DSR 0.02 | [Study 01 README](studies/01_ohlcv_reversal_falsification/README.md) · [Findings](studies/01_ohlcv_reversal_falsification/reports/RESEARCH_FINDINGS.md) |
| **Study 02** | Multi-regime ETF dual-core | 9 ETFs; IS 2017–2023, Blind OOS 2024–2026 | **OOS VERIFIED ✅** | Full Active CAGR **10.54%**, Sharpe **1.22**, MDD **-8.38%**, OOS retention **0.89x** | [Study 02 README](studies/02_multi_regime_etf_cta_voleq/README.md) · [Strategy report](studies/02_multi_regime_etf_cta_voleq/STRATEGY_REPORT.md) |

The core scientific contrast: **short-horizon pure price/volume reversal is consumed by execution friction**, while a **diversified cross-asset dual-core survives a three-year blind OOS test** with low turnover and controlled tail risk.

## Visual Highlight — Study 02

![Study 02 equity and drawdown comparison](assets/study02_equity_drawdown.png)

### Interactive Kinetic Visualizer (Tidepool)

[**Open the Live Visualizer on GitHub Pages ↗**](https://kenjeii.github.io/systematic-trading-research/visualizer/)

An interactive HTML/JS visualizer in [`visualizer/`](visualizer/README.md) with three separated views (**Bounce** multi-chamber kinetic arena, **Garden** portfolio orbs, and **Analytics** equity/drawdown/journal), classic cooldown-limited ball-bounce acoustics, and a strategy-agnostic [`strategy-trace/v1`](visualizer/TRACE_SCHEMA.md) format:

```bash
# export Study 02 (and optional SMA crossover template) into local traces
python visualizer/exporters/export_study02.py
python visualizer/exporters/example_sma_crossover.py

# open visualizer/index.html directly in any browser (or serve locally)
python -m http.server 8080 --directory visualizer
```

Works out of the box even before downloading market data thanks to two built-in browser demos (including a 16-stock frequent-rotation polygon demo).

## Why Both Negative and Positive Results Matter

- **Date-sealed OOS:** Development and blind verification windows are separated before tuning; Study 02 parameters were frozen before `2024-01-01` was unsealed.
- **No look-ahead:** All signals are computed at close `T` and executed at open `T+1`; per-symbol shift isolation is used in Study 01.
- **Realistic friction + stress:** 5 bps/side baseline, 10 bps/side stress, SHY cash yield, net-order accounting, and pre-defined kill criteria. See the reusable [7-gate research skill](skills/quant-recursive-research/SKILL.md).

## Directory Tree

```text
systematic-trading-research/
├── README.md                         this overview
├── assets/
│   ├── study02_equity_drawdown.png    10Y equity + drawdown chart
│   └── generate_study02_chart.py      reproducible chart generator
├── studies/
│   ├── 01_ohlcv_reversal_falsification/
│   │   ├── README.md                  falsification summary
│   │   ├── config.yaml                study-local config
│   │   ├── src/                       archived lag-safe backtest tracks
│   │   ├── reports/                   findings + diagnostic appendix
│   │   └── tests/                     data-free invariant tests
│   └── 02_multi_regime_etf_cta_voleq/
│       ├── README.md                  strategy entry point
│       ├── STRATEGY_REPORT.md         full master report
│       ├── backtest/                  frozen V5 simulator + fetch + report
│       ├── runner/                    dry-run-first V6 paper runner
│       ├── reports/                   verified OOS report + sample plan
│       └── tests/                     V5 parity + V6 safety guards
├── skills/
│   ├── quant-recursive-research/      7-gate research methodology
│   └── kinetic-strategy-visualizer/   reusable Tidepool visualization skill
├── visualizer/                        interactive kinetic strategy visualizer (Tidepool)
├── requirements.txt                   single root dependency file
└── pytest.ini                         root-level test discovery
```

## Quickstart

```bash
# install (from repo root)
python -m venv .venv
python -m pip install -r requirements.txt

# run every study's tests from the repo root
python -m pytest -q

# regenerate Study 02 data and report (credentials from repo-root .env)
cd studies/02_multi_regime_etf_cta_voleq
python -m backtest.data
python -m backtest.report

# dry-run paper-trading plan (never submits orders without --execute)
python -m runner.live_runner --mode plan --today 2026-12-01
```

Processed market data, runtime state, logs, and `.env` are intentionally not committed. Only `download*.py` and `backtest/data.py` touch the Alpaca API.

## Disclaimer

This repository is a quantitative research record, not investment advice. Past performance does not predict future results. All reported metrics depend on the stated data, cost, and execution assumptions.
