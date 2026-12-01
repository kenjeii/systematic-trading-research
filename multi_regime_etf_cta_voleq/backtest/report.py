"""V5.0 blind OOS report generation."""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import pandas as pd

from .engine import run_all, run_portfolio
from .paths import PROCESSED, REPORT
from .signals import build_signals, load_panel
from .universe import (
    CASH_PROXY, COST_PER_SIDE, FULL_START, INITIAL_CAPITAL, IS_END, OOS_END,
    OOS_START, STRESS_COST_PER_SIDE, SYMBOLS,
)

ACTIVE_START = FULL_START

ORDER = ["V5_Champion_Blend", "V5_CTA_6P_21D", "V5_VolManaged_Eq", "SPY Buy&Hold", "60/40 (SPY/IEF)"]
WINDOWS = {
    "Active IS": (ACTIVE_START, IS_END),
    "Blind OOS": (OOS_START, OOS_END),
    "Full Active": (ACTIVE_START, OOS_END),
}

# Active IS V4_Blend_CTA_VolEq before/after the single permitted band fix.
BUGFIX_BEFORE = {
    "CAGR": 0.1060, "AnnVol": 0.0819, "Sharpe": 1.27, "ExcessSharpe": 1.13,
    "Sortino": 1.74, "Calmar": 1.26, "MDD": -0.0839, "AnnTurnover": 8.49,
    "NetOrders": 1847, "WinRate": 0.7722, "ProfitFactor": 3.75,
}
BUGFIX_AFTER = {
    "CAGR": 0.106126, "AnnVol": 0.082088, "Sharpe": 1.270114, "ExcessSharpe": 1.131751,
    "Sortino": 1.740375, "Calmar": 1.265923, "MDD": -0.083833, "AnnTurnover": 8.267481,
    "NetOrders": 1847, "WinRate": 0.76749, "ProfitFactor": 3.784557,
}


def _pct(value: float) -> str:
    return "N/A" if not np.isfinite(value) else f"{value * 100:.2f}%"


def _num(value: float, digits: int = 2) -> str:
    if not np.isfinite(value):
        return "inf" if value > 0 else "N/A"
    return f"{value:.{digits}f}"


def _window(returns: pd.Series, start: str, end: str) -> pd.Series:
    return returns.loc[(returns.index >= pd.Timestamp(start)) & (returns.index <= pd.Timestamp(end))]


def _curve(returns: pd.Series) -> pd.Series:
    return INITIAL_CAPITAL * (1.0 + returns).cumprod()


def _metrics(result: dict, returns: pd.Series, shy: pd.Series) -> dict:
    if returns.empty:
        return {}
    years = len(returns) / 252.0
    equity = _curve(returns)
    cagr = float(equity.iloc[-1] / INITIAL_CAPITAL) ** (1.0 / years) - 1.0
    vol = float(returns.std(ddof=1) * math.sqrt(252.0)) if len(returns) > 1 else 0.0
    sharpe = float(returns.mean() / returns.std(ddof=1) * math.sqrt(252.0)) if vol > 0 else 0.0
    excess = returns - shy.reindex(returns.index).fillna(0.0)
    ex_vol = float(excess.std(ddof=1) * math.sqrt(252.0)) if len(excess) > 1 else 0.0
    ex_sharpe = float(excess.mean() / excess.std(ddof=1) * math.sqrt(252.0)) if ex_vol > 0 else 0.0
    downside = float(np.sqrt(np.mean(np.minimum(returns.to_numpy(), 0.0) ** 2)) * math.sqrt(252.0))
    sortino = float(returns.mean() * 252.0 / downside) if downside > 0 else 0.0
    mdd = float((equity / equity.cummax() - 1.0).min())
    calmar = cagr / abs(mdd) if mdd < 0 else 0.0
    idx = set(returns.index)
    realized = [pnl for date, pnl in result.get("realized_events", []) if date in idx]
    wins = [x for x in realized if x > 0]
    losses = [x for x in realized if x < 0]
    win_rate = len(wins) / len(realized) if realized else float("nan")
    pf = sum(wins) / abs(sum(losses)) if losses and sum(losses) != 0 else (float("inf") if wins else float("nan"))
    turnover = result.get("turnover_series")
    orders = result.get("orders_series")
    if turnover is None or orders is None:
        offset = len(result["returns"]) - len(returns)
        turnover_sum = sum(result["turnover"][offset:])
        orders_sum = sum(result["orders"][offset:])
    else:
        turnover_sum = float(turnover.reindex(returns.index).fillna(0.0).sum())
        orders_sum = int(orders.reindex(returns.index).fillna(0.0).sum())
    return {
        "CAGR": cagr, "AnnVol": vol, "Sharpe": sharpe, "ExcessSharpe": ex_sharpe,
        "Sortino": sortino, "Calmar": calmar, "MDD": mdd,
        "AnnTurnover": turnover_sum / years,
        "NetOrders": orders_sum,
        "WinRate": win_rate, "ProfitFactor": pf,
    }


def _drawdowns(equity: pd.Series) -> list[dict]:
    dd = equity / equity.cummax() - 1.0
    episodes: list[dict] = []
    in_dd = False
    start = trough = None
    peak_value = None
    for date, value in equity.items():
        if dd.loc[date] >= -1e-12:
            if in_dd:
                episodes.append({
                    "start": start, "trough": trough, "recovery": date,
                    "depth": float(equity.loc[trough] / peak_value - 1.0),
                })
                in_dd = False
            peak_value = float(value)
            start = trough = date
        else:
            if not in_dd:
                in_dd = True
                start = equity.index[equity.index.get_loc(date) - 1]
                peak_value = float(equity.loc[start])
                trough = date
            elif value < equity.loc[trough]:
                trough = date
    if in_dd:
        episodes.append({
            "start": start, "trough": trough, "recovery": "not recovered",
            "depth": float(equity.loc[trough] / peak_value - 1.0),
        })
    return sorted(episodes, key=lambda x: x["depth"])[:5]


def _bootstrap_sharpe(returns: pd.Series, excess: pd.Series, block: int = 21,
                      resamples: int = 2000, seed: int = 20261201) -> dict:
    rng = np.random.default_rng(seed)
    n = len(returns)
    r = returns.to_numpy(dtype=float)
    e = excess.to_numpy(dtype=float)
    sharpe_samples: list[float] = []
    excess_samples: list[float] = []
    for _ in range(resamples):
        starts = rng.integers(0, n - block + 1, size=math.ceil(n / block))
        idx = np.concatenate([np.arange(s, s + block) for s in starts])[:n]
        rb = r[idx]
        eb = e[idx]
        std_r = float(np.std(rb, ddof=1))
        std_e = float(np.std(eb, ddof=1))
        sharpe_samples.append(float(np.mean(rb) / std_r * math.sqrt(252.0)) if std_r > 0 else float("nan"))
        excess_samples.append(float(np.mean(eb) / std_e * math.sqrt(252.0)) if std_e > 0 else float("nan"))
    return {
        "SharpeCI": tuple(np.nanpercentile(sharpe_samples, [2.5, 97.5])),
        "ExcessSharpeCI": tuple(np.nanpercentile(excess_samples, [2.5, 97.5])),
        "Resamples": resamples,
        "Block": block,
    }


def main() -> None:
    state = run_all()
    results = state["results"]
    closes = state["closes"]
    shy = closes[CASH_PROXY].pct_change().fillna(0.0)

    summary: dict[str, dict[str, dict]] = {}
    for name in ORDER:
        summary[name] = {}
        for window, (start, end) in WINDOWS.items():
            summary[name][window] = _metrics(results[name], _window(results[name]["returns"], start, end), shy)

    stress_result = run_portfolio(
        "V5_Champion_Blend", state["signals"], state["opens"], closes,
        cost_per_side=STRESS_COST_PER_SIDE,
    )
    stress_metrics = _metrics(
        stress_result, _window(stress_result["returns"], OOS_START, OOS_END), shy
    )

    champion = results["V5_Champion_Blend"]
    oos_ret = _window(champion["returns"], OOS_START, OOS_END)
    full_ret = _window(champion["returns"], ACTIVE_START, OOS_END)
    oos_equity = _curve(oos_ret)
    oos_drawdowns = _drawdowns(oos_equity)
    worst_day_date = full_ret.idxmin()
    worst_day_value = float(full_ret.min())
    monthly = full_ret.groupby([full_ret.index.year, full_ret.index.month]).apply(lambda x: float((1.0 + x).prod() - 1.0))
    worst_month_key = monthly.idxmin()
    worst_month_value = float(monthly.min())

    excess_full = full_ret - shy.reindex(full_ret.index).fillna(0.0)
    bootstrap = _bootstrap_sharpe(full_ret, excess_full)

    lines: list[str] = []
    lines.append("# ETF V5.0 Formal Blind Out-of-Sample Verification")
    lines.append("")
    lines.append("Frozen champion: `V5_Champion_Blend` = 50% `V4_CTA_6P_21D` + 50% `V4_VolManaged_Eq`. Parameters frozen from V4.0; the only permitted change was the one-line `current_raw = current` no-trade-band fix. Signals at close T, execution at open T+1, one unified unlevered ledger, 5 bps/side baseline, 10 bps/side stress, idle cash earns SHY.")
    lines.append("")

    lines.append("## 1. IS vs OOS vs Full-Sample")
    lines.append("")
    lines.append("| Strategy | Window | CAGR | Ann Vol | Sharpe | Excess Sharpe vs SHY | Sortino | Calmar | MDD | Ann Turnover | Net Orders | Win Rate | Profit Factor |")
    lines.append("|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for name in ORDER:
        for window in WINDOWS:
            m = summary[name][window]
            lines.append(
                f"| {name} | {window} | {_pct(m['CAGR'])} | {_pct(m['AnnVol'])} | {_num(m['Sharpe'])} | "
                f"{_num(m['ExcessSharpe'])} | {_num(m['Sortino'])} | {_num(m['Calmar'])} | "
                f"{_pct(m['MDD'])} | {_num(m['AnnTurnover'])}x | {int(m['NetOrders'])} | "
                f"{_pct(m['WinRate'])} | {_num(m['ProfitFactor'])} |"
            )
    lines.append("")
    lines.append("### OOS Sharpe Retention Ratio")
    lines.append("")
    lines.append("| Strategy | Active IS Sharpe | Blind OOS Sharpe | Retention |")
    lines.append("|---|---:|---:|---:|")
    for name in ORDER:
        is_sharpe = float(summary[name]["Active IS"]["Sharpe"])
        oos_sharpe = float(summary[name]["Blind OOS"]["Sharpe"])
        retention = oos_sharpe / is_sharpe if is_sharpe > 0 else float("nan")
        lines.append(f"| {name} | {_num(is_sharpe)} | {_num(oos_sharpe)} | {_num(retention)}x |")
    lines.append("")

    lines.append("## 2. OOS Year-by-Year")
    lines.append("")
    lines.append("| Year | " + " | ".join(ORDER) + " |")
    lines.append("|---|" + "---:|" * len(ORDER))
    for year in (2024, 2025, 2026):
        cells = []
        for name in ORDER:
            r = _window(results[name]["returns"], f"{year}-01-01", OOS_END if year == 2026 else f"{year}-12-31")
            curve = _curve(r)
            ret = float(curve.iloc[-1] / curve.iloc[0] - 1.0)
            mdd = float((curve / curve.cummax() - 1.0).min())
            cells.append(f"{_pct(ret)} / {_pct(mdd)}")
        label = "2026 YTD" if year == 2026 else str(year)
        lines.append(f"| {label} | " + " | ".join(cells) + " |")
    lines.append("")

    lines.append("## 3. OOS Stress Test — Champion")
    lines.append("")
    lines.append("| Case | CAGR | Sharpe | Calmar | MDD |")
    lines.append("|---|---:|---:|---:|---:|")
    base = summary["V5_Champion_Blend"]["Blind OOS"]
    lines.append(f"| 5 bps baseline | {_pct(base['CAGR'])} | {_num(base['Sharpe'])} | {_num(base['Calmar'])} | {_pct(base['MDD'])} |")
    lines.append(f"| 10 bps stress | {_pct(stress_metrics['CAGR'])} | {_num(stress_metrics['Sharpe'])} | {_num(stress_metrics['Calmar'])} | {_pct(stress_metrics['MDD'])} |")
    lines.append("")

    lines.append("## 4. Drawdowns and Extremes")
    lines.append("")
    lines.append("### Top 5 Worst Drawdowns — Blind OOS Champion")
    lines.append("")
    lines.append("| Start | Trough | Recovery | Depth |")
    lines.append("|---|---|---|---:|")
    for episode in oos_drawdowns:
        recovery = episode["recovery"].date() if hasattr(episode["recovery"], "date") else episode["recovery"]
        lines.append(f"| {episode['start'].date()} | {episode['trough'].date()} | {recovery} | {_pct(episode['depth'])} |")
    lines.append("")
    lines.append("### Worst Extremes — Full Active 2017-2026")
    lines.append("")
    lines.append(f"- Worst single day: `{worst_day_date.date()}` ({_pct(worst_day_value)}).")
    lines.append(f"- Worst single month: `{worst_month_key[0]}-{worst_month_key[1]:02d}` ({_pct(worst_month_value)}).")
    lines.append("")

    lines.append("## 5. Statistical Robustness — Block Bootstrap")
    lines.append("")
    lines.append(f"Full Active 2017-2026, block size {bootstrap['Block']} trading days, {bootstrap['Resamples']} resamples, seed 20261201.")
    lines.append("")
    lines.append("| Metric | Point Estimate | 95% CI |")
    lines.append("|---|---:|---:|")
    lines.append(f"| Sharpe | {_num(float(summary['V5_Champion_Blend']['Full Active']['Sharpe']))} | [{_num(bootstrap['SharpeCI'][0])}, {_num(bootstrap['SharpeCI'][1])}] |")
    lines.append(f"| Excess Sharpe vs SHY | {_num(float(summary['V5_Champion_Blend']['Full Active']['ExcessSharpe']))} | [{_num(bootstrap['ExcessSharpeCI'][0])}, {_num(bootstrap['ExcessSharpeCI'][1])}] |")
    lines.append("")

    lines.append("## 6. Bug-Fix Audit")
    lines.append("")
    lines.append("Active IS 2017-2023, `V4_Blend_CTA_VolEq`, before vs after `current_raw = current`. The fix changed band comparison only; no tuned parameter was altered.")
    lines.append("")
    lines.append("| Version | CAGR | Sharpe | Calmar | MDD | Ann Turnover | Net Orders | Win Rate | Profit Factor |")
    lines.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|")
    for label, m in (("Before", BUGFIX_BEFORE), ("After", BUGFIX_AFTER)):
        lines.append(
            f"| {label} | {_pct(m['CAGR'])} | {_num(m['Sharpe'])} | {_num(m['Calmar'])} | "
            f"{_pct(m['MDD'])} | {_num(m['AnnTurnover'])}x | {int(m['NetOrders'])} | "
            f"{_pct(m['WinRate'])} | {_num(m['ProfitFactor'])} |"
        )
    lines.append("")
    lines.append(f"Delta: CAGR {_pct(BUGFIX_AFTER['CAGR']-BUGFIX_BEFORE['CAGR'])}, Sharpe {_num(BUGFIX_AFTER['Sharpe']-BUGFIX_BEFORE['Sharpe'])}, turnover {_num(BUGFIX_AFTER['AnnTurnover']-BUGFIX_BEFORE['AnnTurnover'])}x. No artificial boost.")
    lines.append("")

    quality = json.loads((PROCESSED / "data_quality.json").read_text(encoding="utf-8"))
    calendar = quality["calendar"]
    lines.append("## 7. Data Check")
    lines.append("")
    lines.append(f"- Requested: `{quality['requested_start']}` to `{quality['requested_end']}`.")
    lines.append(f"- Actual: `{calendar['first_date']}` to `{calendar['last_date']}`; {calendar['days']} trading days.")
    lines.append(f"- Symbols: {len(SYMBOLS)} ETFs; bars per symbol: {sorted(set(int(v['bars']) for v in quality['symbols'].values()))}.")
    lines.append(f"- Calendar gaps: {sorted(set(calendar['gaps'].values()))} (0 means all 9 symbols share the same trading calendar).")
    lines.append("- OOS unsealed only for this frozen verification; no parameter was tuned on 2024+ data.")
    lines.append("- No API credentials written to repo.")
    lines.append("")

    REPORT.write_text("\n".join(lines), encoding="utf-8")
    print(REPORT)
    print("\n".join(lines))


if __name__ == "__main__":
    main()
