# Systematic Trading Research — Falsification Studies, ETF Strategies & Production Runners

Repository: `kenjeii/systematic-trading-research` (formerly `quant-anaylsis-on-reversal-trading`). The project scope has expanded from pure-OHLCV reversal research into a broader systematic trading lab: rigorous falsification studies, verified multi-asset strategies, and dry-run-first production runners.

The archived pure-OHLCV track built two lag-safe backtest tracks (15m opening momentum and 6-year daily cross-sectional reversal/momentum) on real Alpaca SIP data, with date-sealed IS/Locked-OOS splits, per-symbol shift isolation, full friction/cost accounting, and multiple-testing controls. Falsified every pure price/volume short-horizon hypothesis across 7 phases: no strategy survived locked True OOS. Negative results matter here because they quantify exactly where raw edge is smaller than real execution friction, and separate beta drift from genuine alpha instead of reporting a tuned discovery-window Sharpe as success.

## Archived Highlights — Pure-OHLCV Falsification Track

| 階段 | 資料 | 結果 | 判讀 |
|---|---|---|---|
| V0 -> V_FINAL (30d Discovery) | Yahoo 15m, 12 檔 | Net 1117.59 @15bps、Sharpe 5.66、raw 59.67bps | 看似極強，實為短窗口假象 |
| V_FINAL (465d Locked OOS) | Alpaca 15m, 12 檔 | Net -3873.96 @2bps、PF 0.768、raw 3.43bps vs slippage 9.53bps | 開盤微結構吃掉 edge |
| MOM-FINAL (620d Locked OOS) | Alpaca 6Y daily, 48 檔 | M1/M2/M3 × 2 mode 全 FAIL；最佳 M2 LongOnly +6.22% vs SPY +30.39%、DSR 0.02 | 無市場中性 alpha |

Full analysis: `results/RESEARCH_FINDINGS.md`. Bug/data audit and reference tables: `results/DIAGNOSTIC_APPENDIX.md`.

## Verified Strategy — Multi-Regime ETF Dual-Core

| 項目 | 內容 |
|---|---|
| Strategy | `V5_Champion_Blend` — 50% 6-pillar monthly CTA + 50% volatility-managed SPY/QQQ, long-only / unlevered / 9 ETFs |
| Verified window | `2017-01-01`–`2026-11-30`（IS 2017–2023；Blind OOS 2024–2026） |
| Full Active metrics | CAGR **10.54%**、Sharpe **1.22**、MDD **-8.38%**、Calmar **1.26** |
| Blind OOS | Sharpe **1.13**、CAGR **10.35%**、MDD **-7.88%**、Sharpe retention **0.89x** |
| Production runner | V6 dry-run-first Alpaca paper-trading CLI with URL lock, stale-data abort, caps, sell-before-buy, and slippage ledger |
| Full report | [multi_regime_etf_cta_voleq/STRATEGY_REPORT.md](multi_regime_etf_cta_voleq/STRATEGY_REPORT.md) |
| Source folder | [multi_regime_etf_cta_voleq/](multi_regime_etf_cta_voleq/) |

## Directory Map

```
results/                     2 份最終報告（精簡、zero-fluff）
  RESEARCH_FINDINGS.md       7-phase verdict、兩條 track 的 IS->OOS 衰減
  DIAGNOSTIC_APPENDIX.md     7 bug + 3 資料異常 audit、key reference tables
src/
  intraday_15m/              15m 開盤動能 V0->V_FINAL + 2Y OOS
    paths.py                 動態 ROOT（walking up to config.yaml）
    download_alpaca.py       Alpaca SIP raw bars（credentials 只從 .env）
    clean_alpaca.py          raw -> data/alpaca_processed/
    features.py              lag-safe 15m features
    event_detector.py        分層事件偵測 + oracle outcome
    regime.py                QQQ/VIX regime
    portfolio.py             部位、費用、會計
    backtest.py              engine（Patch 0 + Phase 3 + Final fixes）
    evaluation.py            metrics
    run_2y_oos.py            -> outputs/alpaca_2y_oos_evaluation.md
  daily_swing/               48 檔 6Y daily + MOM-FINAL Locked OOS
    paths.py                 動態 ROOT
    universe.py              SECTOR_MAP（8 sectors x 6）
    download.py / clean.py   -> data/rev2_processed/
    rev2_features.py         IS-only lag-safe daily panel
    rev2_is_study.py         S0->S4 ablation -> outputs/rev2_is_study.md
    mom_final_backtest.py    M1/M2/M3 x LongOnly/SPY_Hedged simulator
    run_mom_final_oos.py     -> outputs/final_mom_oos_verdict.md
multi_regime_etf_cta_voleq/  Final verified strategy investigation
  STRATEGY_REPORT.md         完整研究報告、V1→V5 消融、OOS 驗證、V6 風控
  backtest/                  frozen V5 simulator + data fetch + report generator
  runner/                    dry-run-first V6 Alpaca paper-trading runner
  reports/                   verified V5 OOS report + sample next-open plan
  tests/                     V5 parity + V6 safety guards（self-contained fixtures）
skills/quant-recursive-research/SKILL.md
                             7-Gate 遞迴研究流程 + 實戰踩坑清單（可複用）
tests/                       data-free unified fast pytest for archived tracks
data/                        ignored locally; fetch on demand, never committed
```

## Reproduce (offline; processed CSVs must exist locally)

```bash
# install
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt

# unified fast tests (unit + small slices, no multi-minute sweep)
.venv/Scripts/python -m pytest -q

# Track 1 — 15m 2Y True OOS (requires locally fetched data/alpaca_processed/)
.venv/Scripts/python -m src.intraday_15m.run_2y_oos

# Track 2 — daily IS ablation (hard-sealed at 2024-05-31)
.venv/Scripts/python -m src.daily_swing.rev2_is_study

# Track 2 — daily 2.5Y LOCKED OOS verdict
.venv/Scripts/python -m src.daily_swing.run_mom_final_oos

# Final strategy — fetch V5 9-ETF data, then regenerate the verified OOS report
.venv/Scripts/python -m multi_regime_etf_cta_voleq.backtest.data
.venv/Scripts/python -m multi_regime_etf_cta_voleq.backtest.report

# Final strategy — dry-run paper-trading plan (never sends orders by default)
.venv/Scripts/python -m multi_regime_etf_cta_voleq.runner.live_runner --mode plan --today 2026-12-01
```

Processed data is no longer committed. Only `download*.py` and `backtest/data.py` ever touch APIs, and credentials are read only from environment or local `.env` (never hardcoded, never committed). All packaged tests use deterministic synthetic fixtures and need no market data.

## Research Workflow

The recursive debugging/validation protocol used across all 7 phases is extracted as a reusable agent skill at `skills/quant-recursive-research/SKILL.md`. It covers the 7 gates from accounting audit through one-shot OOS verdict and hard kill criteria.

> 免責聲明：以上為量化研究紀錄，僅供參考，不構成投資建議。過往表現不預示未來收益。
