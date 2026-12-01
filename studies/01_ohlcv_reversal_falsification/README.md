# Study 01 — Pure-OHLCV Reversal & Momentum Falsification

**Status: FALSIFIED ❌**

This study asked whether short-horizon pure price/volume signals survive realistic execution friction. Two lag-safe tracks were built on Alpaca SIP data:

- 15m opening momentum (12 symbols, 30d discovery → 465d locked OOS)
- 6-year daily cross-sectional reversal / momentum (48 symbols, IS → 2.5Y locked OOS)

Every hypothesis was falsified under date-sealed OOS, per-symbol shift isolation, full cost accounting, and multiple-testing controls. The negative result is the contribution: it shows exactly where raw edge is smaller than slippage, fees, and beta drift.

## Headline verdicts

| Track | Discovery | Locked OOS | Verdict |
|---|---|---|---|
| 15m opening momentum | Net +1117.59 @15 bps, Sharpe 5.66 | Net -3873.96 @2 bps, PF 0.768, raw 3.43 bps vs slippage 9.53 bps | Opening microstructure consumes the edge |
| Daily cross-sectional momentum | Multiple variants looked viable in IS | Best M2 LongOnly +6.22% vs SPY +30.39%, DSR 0.02 | No market-neutral alpha survived |

## Read more

- [Research findings](reports/RESEARCH_FINDINGS.md)
- [Diagnostic appendix](reports/DIAGNOSTIC_APPENDIX.md)
- [Reusable 7-gate research skill](../../skills/quant-recursive-research/SKILL.md)

## Layout

```text
config.yaml    study-local config
src/           archived lag-safe backtest tracks
reports/       final findings and audit appendix
tests/         data-free invariant tests
```

Processed CSVs are intentionally not committed. Download scripts read credentials only from environment or a local `.env`.
