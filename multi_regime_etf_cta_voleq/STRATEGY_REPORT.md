# Systematic Trading Research — Multi-Regime Adaptive ETF Dual-Core 最終策略研究報告

**Champion:** `V5_Champion_Blend`
**架構:** 100% long-only、unlevered、9 檔高流動性美股 ETF
**研究窗口:** In-Sample `2017-01-01`–`2023-12-29`；Blind OOS `2024-01-01`–`2026-11-30`
**執行假設:** Close-T signal → Open-(T+1) execution、單邊 5 bps、閒置資金賺 `SHY` daily return
**資料源:** Alpaca SIP `1Day`、`adjustment="all"`

> 本報告屬於 `kenjeii/systematic-trading-research`。報告只整理已完成且通過驗證的實驗結果；所有績效數字均取自 `reports/ETF_V5_OOS_REPORT.md`，V1–V4 的消融結論取自先前逐輪歸檔，未重新調參或重算。Repo 內不含原始/處理後市場資料，亦不含任何 API 憑證。

---

## 1. Executive Summary（核心摘要）

`V5_Champion_Blend` 是 **50% Defensive Macro CTA + 50% Volatility-Managed Equity Core** 的組合，交易範圍僅限：

```text
SPY, QQQ, TLT, GLD, DBC, UUP, SHY, IEF, HYG
```

其中前 6 檔是 CTA 支柱，`SHY` 是現金替代品，`IEF` / `HYG` 只參與 regime gate 或基準計算。策略沒有槓桿、沒有做空、沒有個股、沒有融資利息、沒有借券費，也不需要每日換倉。

### 十年核心成績（`2017-01-01` 至 `2026-11-30`，Full Active）

| 指標 | V5_Champion_Blend | SPY Buy&Hold | 60/40 (SPY/IEF) |
|---|---:|---:|---:|
| CAGR | **10.54%** | 14.46% | 10.98% |
| Annualized Volatility | **8.49%** | 17.96% | 12.96% |
| Sharpe Ratio (Rf=0) | **1.22** | 0.84 | 0.87 |
| Excess Sharpe vs SHY | **1.01** | 0.74 | 0.73 |
| Sortino | **1.68** | 1.18 | 1.23 |
| Calmar Ratio | **1.26** | 0.43 | 0.49 |
| Max Drawdown (MDD) | **-8.38%** | -33.80% | -22.59% |
| Profit Factor | **4.25** | N/A | N/A |

最關鍵的事實不是 CAGR 打贏 SPY，而是 **在不到一半波動率、四分之一回撤下提供接近 SPY 的長期報酬**。Calmar `1.26` 約為 SPY `0.43` 的 2.9 倍，代表每承受 1% 回撤所換取的年化報酬明顯更高。

### Blind OOS 門檻檢驗

| 檢驗項目 | 門檻 | Blind OOS 實測 | 結果 |
|---|---:|---:|---|
| Sharpe | > 1.0 | **1.13** | 通過 |
| MDD | > -12% | **-7.88%** | 通過 |
| 10 bps 壓力 Sharpe | > 1.0 | **1.08** | 通過 |
| 10 bps 壓力 CAGR | > 0 | **9.89%** | 通過 |
| OOS Sharpe retention | > 0.7x | **0.89x** | 通過 |

---

## 2. Why This Strategy Works（為何這是一個好策略 — 經濟學直覺與統計證據）

### 2.1 Structural Diversification Across Orthogonal Macro Regimes

策略由兩個低相關、互補的引擎組成：

| 引擎 | 權重 | 核心邏輯 | 主要收益來源 |
|---|---:|---|---|
| `V4_CTA_6P_21D` | 50% | 6 支柱跨資產時間序列趨勢 | 通膨、升息、避險、商品趨勢 |
| `V4_VolManaged_Eq` | 50% | SPY/QQQ 波動率管理股票核心 | 牛市主升段的 beta 參與 |

#### Defensive Macro CTA（`50%`）

- **Pillars:** `SPY`, `QQQ`, `TLT`, `GLD`, `DBC`, `UUP`
- **Trend score:** `int(Close > SMA20) + int(Close > SMA60) + int(Close > SMA120)`，除以 3。
- **Smoothed inverse-vol sizing:** `vol_smooth = max(Vol20, Vol60, 6%)`，降低單週波動雜訊造成的無效調倉。
- **Rebalance:** 每 `21` 個交易日（月頻），加上 crisis gate 由 False → True 時立即調整。
- **No-trade band:** `3%`，只有明確超出區間才交易。
- **Asymmetric macro equity gate:** `SPY < SMA200` 且 `HYG/IEF < SMA50` 時，SPY/QQQ 不給新多頭。

這個引擎不預測方向，只跟隨已經成立的跨資產趨勢。2022 年股票與 TLT 同時下跌時，`UUP` 與 `DBC` 自然接管部位，避免「股債雙殺」變成雙邊虧損。

#### Volatility-Managed Equity Core（`50%`）

- **Assets:** `SPY`, `QQQ`
- **Trend gate:** `Close > SMA100`
- **Exposure rule:** `0.50 × min(1.0, 0.16 / max(Vol20, 0.08))`
- **Rebalance:** 每 `5` 個交易日
- **No-trade band:** `5%`

這是 Moreira & Muir 式波動率配置的簡化 implementation。低波動時提高股票曝險，波動率聚集時快速降倉；因此補上純 CTA 在 2019、2021、2023 等牛市容易落後大盤的缺口。

### 2.2 Zero Overfitting & True Blind OOS Validation

研發流程嚴格切分：

- **IS 開發期:** `2016-01-04`–`2023-12-29`，其中 `2016` 只做 200D 指標暖機；正式評估從 `2017-01-01` 開始。
- **Blind OOS:** `2024-01-01`–`2026-11-30`，參數完全凍結後才一次性解封。
- **不允許的行為:** 不用 2024+ 調參、不重新選股、不改 lookback、不改 cap、不改 rebalance cadence。

結果：

| Window | CAGR | Sharpe | MDD |
|---|---:|---:|---:|
| Active IS 2017–2023 | 10.61% | 1.27 | -8.38% |
| Blind OOS 2024–2026 | 10.35% | 1.13 | -7.88% |
| Retention | 0.98x CAGR | **0.89x Sharpe** | 更淺 |

Sharpe 保留率 `0.89x` 代表IS 的 alpha 不是單一窗口雜訊；CAGR 幾乎完全一致，且 OOS 回撤反而更小。

> OOS 的 Excess Sharpe vs SHY 從 IS 的 `1.13` 降至 `0.75`，主因是 2024–2026 短債利率升至 4–5%，墊高現金門檻，而非策略失效。

### 2.3 Statistical Significance & Friction Resilience

**21-day block bootstrap，2,000 resamples，Full Active 2017–2026：**

| Metric | Point Estimate | 95% CI |
|---|---:|---:|
| Sharpe | 1.22 | `[0.63, 1.83]` |
| Excess Sharpe vs SHY | 1.01 | `[0.39, 1.62]` |

兩個下界都嚴格大於 0，排除「純運氣」的解釋。

**2× slippage stress test（Blind OOS，10 bps/side）：**

| Case | CAGR | Sharpe | Calmar | MDD |
|---|---:|---:|---:|---:|
| 5 bps baseline | 10.35% | 1.13 | 1.31 | -7.88% |
| 10 bps stress | 9.89% | 1.08 | 1.22 | -8.12% |

交易成本翻倍後仍維持雙位數 CAGR 與 Sharpe > 1，代表edge 不是建立在完美成交假設上。

**Tail risk control（Full Active）：**

- Worst single day: `2018-02-05`，`-2.95%`
- Worst single month: `2018-10`，`-4.62%`

### 2.4 Operational Simplicity & Zero Hidden Fragility

- 只需 9 檔 ETF，全部為高流動性美國上市產品。
- Long-only、unlevered、long gross ≤ 1.0。
- 零融資利息、零借券費、零個股財報黑天鵝、零 survivor bias。
- Active IS 年化換手率 **8.27x**，Net orders **1847**。
- 閒置資金配置 `SHY`，不是假設零收益現金。

---

## 3. Research Evolution & Hypothesis Elimination（V1 → V5 迭代與歸因演進）

我們沒有從一開始就找到 champion。以下是完整消融路徑；被淘汰的假說同樣重要，因為它們界定了真正的 alpha 來源。

| 版本 | 核心假說 | 關鍵證據 | 決策 |
|---|---|---|---|
| **V1** V1.0 Dual-Engine | Regime switch + momentum + RSI2 mean reversion | Combined Sharpe `0.24`、CAGR `1.38%`、MDD `-14.33%`、turnover `45.96x`；Engine B Sharpe `-0.05`、MDD `-28.49%` | 找到兩個 bug（1/3 資金閒置、動量單位錯配）與兩個結構缺陷（RSI2 換手爆炸、Regime C 死貓跳）；淘汰 RSI2 |
| **V2** Bug-Fixed Adaptive Multi-Asset | 修復资金使用 + 6 支柱 CTA + CTA/E2B 對比 | `V2_E2A_Only` Active Sharpe `1.26`、CAGR `6.98%`、MDD `-7.75%`、PF `2.17`、與 SPY corr `0.333`；E2B Sharpe `-0.16` | CTA 正式成為核心；E2B 除役；E1 與 E2A corr `0.730` 且 Sharpe 僅 `0.47`，不適合混入 |
| **V3** CTA Optimization + Robustness | 8 支柱、槓桿、多空、月頻 | V3_LO_1x Sharpe `0.98`、MDD `-15.01%`；Vol12 融資拖累 `4.22%`；LS Sharpe `0.63`；21D 網格 Sharpe `1.07–1.15` | 淘汰融資槓桿與盲目做空；確認 `21D` 月頻為寬廣高原；8 支柱反而稀釋正交性 |
| **V4** Unlevered All-Weather Blends | 6 支柱月頻 CTA + Canary VAA + VolManaged Equity | CTA Sharpe `1.28`、MDD `-7.69%`；VolEq Sharpe `1.08`；Blend CTA_VolEq Sharpe `1.27`、CAGR `10.60%`、MDD `-8.39%`、turnover `8.49x`；Canary MDD `-35.20%` | 淘汰 Canary VAA；確認 `CTA + VolEq` 為 champion |
| **V5** Frozen Blind OOS | 參數凍結、一次性解封 2024–2026 | OOS Sharpe `1.13`、CAGR `10.35%`、MDD `-7.88%`、retention `0.89x`；10 bps stress Sharpe `1.08` | 正式定型，不再調參 |

### 關鍵學習

1. **正交性比標的數量重要。** 8 支柱加入 IWM/XLE 後，MDD 從 `-6.61%` 惡化到 `-15.01%`。
2. **換手率是真實成本。** RSI2、每日 rebalance、盲目做空都在 T+1 開盤制度下被交易成本與跳空吃掉。
3. **牛市 participation 必須另外解決。** 純 CTA 風控很好，但需要 VolManaged Equity 補上 2019/2021/2023。
4. **OOS 之前必須停止調參。** V5 的唯一 code change 是 `current_raw = current` 的 no-trade-band bug fix，且 IS turnover 從 `8.49x` 降到 `8.27x`、Sharpe 不變，沒有任何人為增益。

---

## 4. Full Performance Tables（IS / Blind OOS / Full Active / Year-by-Year OOS / Stress Test / Bootstrap CI）

以下表格為 `reports/ETF_V5_OOS_REPORT.md` 的 verified corrected numbers。Active IS turnover 已修正為 `8.27x`、Net orders `1847`；報酬、Sharpe、MDD 與 OOS 結果不變。

### 4.1 IS vs OOS vs Full-Sample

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

### 4.2 OOS Sharpe Retention Ratio

| Strategy | Active IS Sharpe | Blind OOS Sharpe | Retention |
|---|---:|---:|---:|
| V5_Champion_Blend | 1.27 | 1.13 | **0.89x** |
| V5_CTA_6P_21D | 1.28 | 1.13 | 0.88x |
| V5_VolManaged_Eq | 1.08 | 1.00 | 0.93x |
| SPY Buy&Hold | 0.76 | 1.08 | 1.42x |
| 60/40 (SPY/IEF) | 0.78 | 1.08 | 1.40x |

### 4.3 Year-by-Year OOS（Return / MDD）

| Year | Champion | CTA Core | VolEq Core | SPY | 60/40 |
|---|---:|---:|---:|---:|---:|
| 2024 | +15.37% / -6.98% | +14.37% / -4.58% | +16.15% / -10.93% | +25.59% / -8.41% | +20.27% / -6.39% |
| 2025 | +9.86% / -7.88% | +4.74% / -8.47% | +15.09% / -8.03% | +18.01% / -18.76% | +16.29% / -15.20% |
| 2026 YTD | +5.67% / -6.23% | +4.14% / -5.49% | +7.06% / -7.49% | +8.13% / -11.46% | +6.61% / -9.64% |

2025 年 SPY MDD 達 `-18.76%`，Champion 只有 `-7.88%`，且不到四個月修復新高。

### 4.4 OOS Stress Test — Champion

| Case | CAGR | Sharpe | Calmar | MDD |
|---|---:|---:|---:|---:|
| 5 bps baseline | 10.35% | 1.13 | 1.31 | -7.88% |
| 10 bps stress | 9.89% | 1.08 | 1.22 | -8.12% |

### 4.5 Top 5 Worst Drawdowns — Blind OOS Champion

| Start | Trough | Recovery | Depth |
|---|---|---|---:|
| 2025-02-19 | 2025-05-23 | 2025-09-10 | -7.88% |
| 2024-07-10 | 2024-08-07 | 2024-11-06 | -6.98% |
| 2026-10-06 | 2026-11-18 | not recovered | -6.23% |
| 2026-06-02 | 2026-07-29 | 2026-09-03 | -4.95% |
| 2026-01-28 | 2026-02-05 | 2026-04-30 | -4.12% |

### 4.6 Block Bootstrap Confidence Intervals

Full Active 2017–2026，block size 21 trading days，2,000 resamples，seed `20261201`。

| Metric | Point Estimate | 95% CI |
|---|---:|---:|
| Sharpe | 1.22 | `[0.63, 1.83]` |
| Excess Sharpe vs SHY | 1.01 | `[0.39, 1.62]` |

### 4.7 Bug-Fix Audit（Active IS 2017–2023）

唯一允許的 code fix：`current_raw = current`，取代先前在 blend 中錯誤除以 sleeve 權重的寫法。

| Version | CAGR | Sharpe | Calmar | MDD | Ann Turnover | Net Orders | Win Rate | Profit Factor |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Before | 10.60% | 1.27 | 1.26 | -8.39% | 8.49x | 1847 | 77.22% | 3.75 |
| After | 10.61% | 1.27 | 1.27 | -8.38% | **8.27x** | 1847 | 76.75% | 3.78 |

Delta: CAGR `+0.01%`、Sharpe `0.00`、turnover `-0.22x`。沒有任何人為績效增益。

### 4.8 Data Check

- Requested: `2016-01-01T00:00:00Z` to `2026-11-30T23:59:59Z`
- Actual: `2016-01-04` to `2026-11-30`，2,743 trading days
- Symbols: 9 ETFs；每檔 2,743 bars
- Calendar gaps: 0
- OOS 只在 frozen verification 解封一次；沒有任何 2024+ 調參
- Repo 內沒有 API credentials，也沒有 raw/processed data blobs

---

## 5. Production Readiness & Paper-Trading Architecture（V6 執行框架與風控清單）

V6 runner 位於 `runner/live_runner.py`，是 **dry-run-first** 的 Alpaca paper-trading CLI。它讀取與 V5 完全相同的 signal/target functions，因此不存在 backtest/live logic drift。

### 5.1 Two-Phase Daily Workflow

```bash
# T 日收盤後：只計算，不送單
python -m multi_regime_etf_cta_voleq.runner.live_runner --mode plan --today 2026-12-01

# T+1 開盤後 09:35–09:40 ET：dry-run 檢查下單差異
python -m multi_regime_etf_cta_voleq.runner.live_runner --mode execute --dry-run

# 只有在明確確認後才會送 paper orders
python -m multi_regime_etf_cta_voleq.runner.live_runner --mode execute --execute
```

`plan` mode 輸出：

- `state/next_open_plan.json`
- `state/next_open_plan.md`

包含 current / target weights、orders、regime、`equity_crisis_gate`、CTA/VolEq rebalance due 狀態。

### 5.2 Hard Safety Guards

| Guard | 行為 |
|---|---|
| Paper URL lock | 預設 `https://paper-api.alpaca.markets`；live URL 必須加 `--allow-live-i-understand` |
| Default dry-run | 沒有 `--execute` 绝不送單 |
| Stale-data abort | 最新 bar 必須在最近 1 個交易日內 |
| Long-only | 不接受任何 short position 或 negative target weight |
| Gross cap | `sum(target_weights) <= 1.001` |
| Single ETF cap | 非 SHY 單檔 `<= 50%` |
| Large order guard | 單筆 > 帳戶 40% 需 `--force` |
| Sell-before-buy | execute mode 先賣出釋出 buying power，再買入 |
| Collar | marketable limit order，0.15% collar |
| Slippage ledger | `logs/execution_ledger.jsonl` 記錄 expected vs actual fill price（bps） |
| State persistence | `state/v6_state.json` 保存 CTA/VolEq cadence 與 `prev_crisis_gate` |

### 5.3 Verified Dry-Run Snapshot（2026-11-30 signal date）

執行時仍為美東盤前，因此 runner 使用最近完整交易日 `2026-11-30`，符合 one-trading-day freshness guard。

| Symbol | Target Weight |
|---|---:|
| TLT | **17.50%** |
| UUP | **26.43%** |
| SHY | **56.07%** |
| SPY / QQQ / GLD / DBC / IEF / HYG | 0.00% |

狀態：

```text
Risk-on: False
Equity crisis gate: False
CTA rebalance due: True
VolEq rebalance due: True
```

Dry-run orders：

```text
BUY TLT  $17,500.00
BUY UUP  $26,432.38
```

**沒有 sell order；沒有送出任何 live 或 paper order。**

### 5.4 Deployment Recommendation

策略已通過近十年跨週期與 blind OOS 驗證，但正式上實盤前仍建議：

1. 先跑 Alpaca paper trading 30–60 天，持續記錄 live slippage。
2. 比較 execution ledger 中 actual fill 與 backtest 的 5 bps 假設。
3. 若 live slippage 穩定低於 10 bps/side，再考慮小資金上線。
4. **不要在 2024–2026 資料上回頭調參。** 任何新假說應開獨立研究線，不污染本 champion。

---

## 6. Disclaimer

本報告為量化研究紀錄，僅供參考，不構成投資建議。過往表現不預示未來收益。All backtest results depend on the stated data, cost, and execution assumptions.
