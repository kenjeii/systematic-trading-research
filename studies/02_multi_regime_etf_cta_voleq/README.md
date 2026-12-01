# Study 02 — Multi-Regime ETF Dual-Core

**Status: OOS VERIFIED ✅**

`V5_Champion_Blend` is a 100% long-only, unlevered, 9-ETF systematic strategy:

- 50% `V4_CTA_6P_21D` — six-pillar macro CTA, monthly (`21D`) rebalance
- 50% `V4_VolManaged_Eq` — volatility-managed SPY/QQQ core, `5D` rebalance

Parameters were frozen before the blind OOS window (`2024-01-01`–`2026-11-30`).

## Verified metrics

| Window | CAGR | Sharpe | MDD | Calmar |
|---|---:|---:|---:|---:|
| Active IS 2017–2023 | 10.61% | 1.27 | -8.38% | 1.27 |
| Blind OOS 2024–2026 | 10.35% | 1.13 | -7.88% | 1.31 |
| Full Active 2017–2026 | 10.54% | 1.22 | -8.38% | 1.26 |

OOS Sharpe retention: **0.89x**. Blind OOS 10 bps stress: CAGR **9.89%**, Sharpe **1.08**, MDD **-8.12%**.

## Read more

- [Full strategy report](STRATEGY_REPORT.md)
- [Verified V5 OOS report](reports/ETF_V5_OOS_REPORT.md)
- [Sample dry-run plan](reports/next_open_plan.md)
- [Performance chart](../../assets/study02_equity_drawdown.png)

## Quickstart

Run from this directory after installing the root `requirements.txt` and placing Alpaca credentials in the repo-root `.env`:

```bash
python -m backtest.data
python -m backtest.report
python -m runner.live_runner --mode plan --today 2026-12-01
```

The runner defaults to dry-run and never submits orders without `--execute`.

## Layout

```text
backtest/   frozen V5 simulator, data fetch, report generator
runner/     dry-run-first V6 Alpaca paper-trading runner
reports/    verified OOS report and sample next-open plan
tests/      V5 parity and V6 safety guards with synthetic fixtures
```

Market data is fetched on demand and never committed.
