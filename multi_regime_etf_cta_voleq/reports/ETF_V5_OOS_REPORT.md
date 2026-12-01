# ETF V5.0 Formal Blind Out-of-Sample Verification

Frozen champion: `V5_Champion_Blend` = 50% `V4_CTA_6P_21D` + 50% `V4_VolManaged_Eq`. Parameters frozen from V4.0; the only permitted change was the one-line `current_raw = current` no-trade-band fix. Signals at close T, execution at open T+1, one unified unlevered ledger, 5 bps/side baseline, 10 bps/side stress, idle cash earns SHY.

## 1. IS vs OOS vs Full-Sample

| Strategy | Window | CAGR | Ann Vol | Sharpe | Excess Sharpe vs SHY | Sortino | Calmar | MDD | Ann Turnover | Net Orders | Win Rate | Profit Factor |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| V5_Champion_Blend | Active IS | 10.61% | 8.21% | 1.27 | 1.13 | 1.74 | 1.27 | -8.38% | 8.27x | 1847 | 76.75% | 3.78 |
| V5_Champion_Blend | Blind OOS | 10.35% | 9.12% | 1.13 | 0.75 | 1.56 | 1.31 | -7.88% | 8.55x | 702 | 82.48% | 5.04 |
| V5_Champion_Blend | Full Active | 10.54% | 8.49% | 1.22 | 1.01 | 1.68 | 1.26 | -8.38% | 8.35x | 2549 | 78.33% | 4.25 |
| V5_CTA_6P_21D | Active IS | 8.44% | 6.48% | 1.28 | 1.13 | 1.79 | 1.10 | -7.69% | 8.84x | 1099 | 74.42% | 2.77 |
| V5_CTA_6P_21D | Blind OOS | 7.94% | 7.01% | 1.13 | 0.62 | 1.53 | 0.94 | -8.47% | 8.23x | 365 | 71.91% | 3.59 |
| V5_CTA_6P_21D | Full Active | 8.29% | 6.64% | 1.23 | 0.97 | 1.71 | 0.98 | -8.47% | 8.66x | 1464 | 73.81% | 3.06 |
| V5_VolManaged_Eq | Active IS | 12.59% | 11.57% | 1.08 | 0.98 | 1.48 | 0.85 | -14.84% | 7.70x | 582 | 76.37% | 5.32 |
| V5_VolManaged_Eq | Blind OOS | 12.63% | 12.63% | 1.00 | 0.73 | 1.40 | 1.15 | -10.93% | 8.92x | 303 | 89.20% | 7.39 |
| V5_VolManaged_Eq | Full Active | 12.60% | 11.89% | 1.06 | 0.90 | 1.45 | 0.85 | -14.84% | 8.06x | 885 | 80.56% | 6.12 |
| SPY Buy&Hold | Active IS | 13.27% | 18.69% | 0.76 | 0.70 | 1.05 | 0.39 | -33.80% | 0.00x | 0 | N/A | N/A |
| SPY Buy&Hold | Blind OOS | 17.40% | 16.09% | 1.08 | 0.86 | 1.59 | 0.93 | -18.76% | 0.00x | 0 | N/A | N/A |
| SPY Buy&Hold | Full Active | 14.46% | 17.96% | 0.84 | 0.74 | 1.18 | 0.43 | -33.80% | 0.00x | 0 | N/A | N/A |
| 60/40 (SPY/IEF) | Active IS | 9.54% | 12.80% | 0.78 | 0.69 | 1.08 | 0.42 | -22.59% | 0.00x | 0 | N/A | N/A |
| 60/40 (SPY/IEF) | Blind OOS | 14.54% | 13.35% | 1.08 | 0.82 | 1.60 | 0.96 | -15.20% | 0.00x | 0 | N/A | N/A |
| 60/40 (SPY/IEF) | Full Active | 10.98% | 12.96% | 0.87 | 0.73 | 1.23 | 0.49 | -22.59% | 0.00x | 0 | N/A | N/A |

### OOS Sharpe Retention Ratio

| Strategy | Active IS Sharpe | Blind OOS Sharpe | Retention |
|---|---:|---:|---:|
| V5_Champion_Blend | 1.27 | 1.13 | 0.89x |
| V5_CTA_6P_21D | 1.28 | 1.13 | 0.88x |
| V5_VolManaged_Eq | 1.08 | 1.00 | 0.93x |
| SPY Buy&Hold | 0.76 | 1.08 | 1.42x |
| 60/40 (SPY/IEF) | 0.78 | 1.08 | 1.40x |

## 2. OOS Year-by-Year

| Year | V5_Champion_Blend | V5_CTA_6P_21D | V5_VolManaged_Eq | SPY Buy&Hold | 60/40 (SPY/IEF) |
|---|---:|---:|---:|---:|---:|
| 2024 | 15.37% / -6.98% | 14.37% / -4.58% | 16.15% / -10.93% | 25.59% / -8.41% | 20.27% / -6.39% |
| 2025 | 9.86% / -7.88% | 4.74% / -8.47% | 15.09% / -8.03% | 18.01% / -18.76% | 16.29% / -15.20% |
| 2026 YTD | 5.67% / -6.23% | 4.14% / -5.49% | 7.06% / -7.49% | 8.13% / -11.46% | 6.61% / -9.64% |

## 3. OOS Stress Test — Champion

| Case | CAGR | Sharpe | Calmar | MDD |
|---|---:|---:|---:|---:|
| 5 bps baseline | 10.35% | 1.13 | 1.31 | -7.88% |
| 10 bps stress | 9.89% | 1.08 | 1.22 | -8.12% |

## 4. Drawdowns and Extremes

### Top 5 Worst Drawdowns — Blind OOS Champion

| Start | Trough | Recovery | Depth |
|---|---|---|---:|
| 2025-02-19 | 2025-05-23 | 2025-09-10 | -7.88% |
| 2024-07-10 | 2024-08-07 | 2024-11-06 | -6.98% |
| 2026-10-06 | 2026-11-18 | not recovered | -6.23% |
| 2026-06-02 | 2026-07-29 | 2026-09-03 | -4.95% |
| 2026-01-28 | 2026-02-05 | 2026-04-30 | -4.12% |

### Worst Extremes — Full Active 2017-2026

- Worst single day: `2018-02-05` (-2.95%).
- Worst single month: `2018-10` (-4.62%).

## 5. Statistical Robustness — Block Bootstrap

Full Active 2017-2026, block size 21 trading days, 2000 resamples, seed 20261201.

| Metric | Point Estimate | 95% CI |
|---|---:|---:|
| Sharpe | 1.22 | [0.63, 1.83] |
| Excess Sharpe vs SHY | 1.01 | [0.39, 1.62] |

## 6. Bug-Fix Audit

Active IS 2017-2023, `V4_Blend_CTA_VolEq`, before vs after `current_raw = current`. The fix changed band comparison only; no tuned parameter was altered.

| Version | CAGR | Sharpe | Calmar | MDD | Ann Turnover | Net Orders | Win Rate | Profit Factor |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Before | 10.60% | 1.27 | 1.26 | -8.39% | 8.49x | 1847 | 77.22% | 3.75 |
| After | 10.61% | 1.27 | 1.27 | -8.38% | 8.27x | 1847 | 76.75% | 3.78 |

Delta: CAGR 0.01%, Sharpe 0.00, turnover -0.22x. No artificial boost.

## 7. Data Check

- Requested: `2016-01-01T00:00:00Z` to `2026-11-30T23:59:59Z`.
- Actual: `2016-01-04` to `2026-11-30`; 2743 trading days.
- Symbols: 9 ETFs; bars per symbol: [2743].
- Calendar gaps: [0] (0 means all 9 symbols share the same trading calendar).
- OOS unsealed only for this frozen verification; no parameter was tuned on 2024+ data.
- No API credentials written to repo.
