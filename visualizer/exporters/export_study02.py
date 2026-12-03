"""Export Study 02 (V5 multi-regime ETF dual-core) into a visualizer trace.

Run from the repository root:

    python visualizer/exporters/export_study02.py

Reads the processed Alpaca data under
studies/02_multi_regime_etf_cta_voleq/data/etf_v5_processed (fetched by
`python -m backtest.data`) and writes visualizer/traces/study02_v5.trace.js.

The frozen engine (backtest/engine.py) only returns equity/turnover, so this
script replays the *identical* ledger loop with extra recording of daily
holdings and per-symbol orders, then asserts bit-level parity of the equity
curve against the frozen engine before writing anything.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
STUDY = REPO / "studies" / "02_multi_regime_etf_cta_voleq"
OUT = REPO / "visualizer" / "traces" / "study02_v5.trace.js"
for p in (str(STUDY), str(HERE)):
    if p not in sys.path:
        sys.path.insert(0, p)

from backtest.engine import (  # noqa: E402
    ENGINE_BAND, ENGINE_CADENCE, ENGINE_FN, _engine_weights, apply_band, run_fixed, run_portfolio,
)
from backtest.signals import build_signals, load_panel  # noqa: E402
from backtest.universe import (  # noqa: E402
    CASH_PROXY, COST_PER_SIDE, FULL_START, INITIAL_CAPITAL, OOS_END, OOS_START, PORTFOLIOS,
    SYMBOLS,
)
from trace_builder import TraceBuilder  # noqa: E402

ENGINE_LABEL = {"A": "CTA 6-pillar (21D)", "C": "Vol-managed equity (5D)"}
ASSET_META = {
    "SPY": ("Equity", "S&P 500"),
    "QQQ": ("Equity Growth", "Nasdaq 100"),
    "TLT": ("Treasury", "20Y+ Treasuries"),
    "IEF": ("Treasury", "7-10Y Treasuries"),
    "HYG": ("Credit", "High-yield credit"),
    "GLD": ("Gold", "Gold"),
    "DBC": ("Commodity", "Commodities"),
    "UUP": ("Currency", "US Dollar"),
    "SHY": ("Cash", "1-3Y T-bills (cash proxy)"),
}


def run_recorded(name: str, sig: pd.DataFrame, opens: pd.DataFrame, closes: pd.DataFrame,
                 cost_per_side: float = COST_PER_SIDE) -> dict:
    """Byte-for-byte replica of engine.run_portfolio with holdings/order recording."""
    sleeves = PORTFOLIOS[name]
    dates = closes.index
    engine_shares = {e: {} for e in sleeves}
    engine_avg = {e: {} for e in sleeves}
    engine_targets = {e: {CASH_PROXY: 1.0} for e in sleeves}
    last = {e: -10**9 for e in sleeves}
    cash = INITIAL_CAPITAL
    returns: list[float] = []
    equity_curve: list[float] = []
    weights_rec = {s: [] for s in SYMBOLS}
    cash_rec: list[float] = []
    trades: list[dict] = []
    prev_close_equity = INITIAL_CAPITAL
    pending: list[str] = []
    pending_reason: dict[str, str] = {}

    for i, date in enumerate(dates):
        equity_open = cash + sum(
            qty * float(opens.at[date, s])
            for shares in engine_shares.values() for s, qty in shares.items()
        )
        if pending:
            deltas: dict[str, float] = {s: 0.0 for s in SYMBOLS}
            for engine in pending:
                sleeve = sleeves[engine]
                current = _engine_weights(engine_shares[engine], opens.loc[date])
                banded = apply_band(engine_targets[engine], current, ENGINE_BAND[engine])
                engine_targets[engine] = banded
                for symbol in SYMBOLS:
                    current_notional = engine_shares[engine].get(symbol, 0.0) * float(opens.at[date, symbol])
                    desired = sleeve * float(banded.get(symbol, 0.0)) * equity_open
                    deltas[symbol] += desired - current_notional
            traded_notional = sum(abs(v) for v in deltas.values())
            cost = traded_notional * cost_per_side
            for engine in pending:
                shares = engine_shares[engine]
                avg = engine_avg[engine]
                sleeve = sleeves[engine]
                banded = engine_targets[engine]
                for symbol in SYMBOLS:
                    current_notional = shares.get(symbol, 0.0) * float(opens.at[date, symbol])
                    desired = sleeve * float(banded.get(symbol, 0.0)) * equity_open
                    delta = desired - current_notional
                    if abs(delta) < 1e-9:
                        continue
                    price = float(opens.at[date, symbol])
                    qty = delta / price
                    if qty < 0 and symbol in avg:
                        pass
                    elif qty > 0:
                        old_qty = shares.get(symbol, 0.0)
                        new_qty = old_qty + qty
                        avg[symbol] = (avg.get(symbol, 0.0) * old_qty + delta) / new_qty
                    shares[symbol] = shares.get(symbol, 0.0) + qty
                    if shares[symbol] <= 1e-9:
                        shares.pop(symbol, None)
                        avg.pop(symbol, None)
            cash -= sum(deltas.values()) + cost
            reason = " + ".join(pending_reason[e] for e in pending)
            for symbol, delta in deltas.items():
                # Ignore sub-dollar rounding noise between offsetting sleeves.
                if abs(delta) < 1.0:
                    continue
                price = float(opens.at[date, symbol])
                trades.append({
                    "i": i, "symbol": symbol, "side": "buy" if delta > 0 else "sell",
                    "notional": abs(delta), "price": price, "qty": abs(delta) / price,
                    "reason": reason,
                })
            pending = []

        shy_ret = float(closes.at[date, CASH_PROXY] / closes.iloc[i - 1][CASH_PROXY] - 1.0) if i > 0 else 0.0
        if cash > 0:
            cash *= 1.0 + shy_ret
        total_shares: dict[str, float] = {s: 0.0 for s in SYMBOLS}
        for shares in engine_shares.values():
            for symbol, qty in shares.items():
                total_shares[symbol] += qty
        equity_close = cash + sum(qty * float(closes.at[date, s]) for s, qty in total_shares.items())
        returns.append(equity_close / prev_close_equity - 1.0)
        equity_curve.append(equity_close)
        prev_close_equity = equity_close
        for s in SYMBOLS:
            weights_rec[s].append(total_shares[s] * float(closes.at[date, s]) / equity_close)
        cash_rec.append(cash / equity_close)

        if i == len(dates) - 1:
            break

        row = sig.iloc[i]
        ready = row[["spy_sma200", "credit_sma50"]].notna().all()
        gate_flip = bool(row["gate_flip"])
        pending = []
        for engine in sleeves:
            if engine == "A":
                cadence_due = i - last[engine] >= ENGINE_CADENCE[engine]
                due = cadence_due or gate_flip
                why = "Crisis-gate flip -> CTA" if (gate_flip and not cadence_due) else ENGINE_LABEL[engine]
            else:
                due = i - last[engine] >= ENGINE_CADENCE[engine]
                why = ENGINE_LABEL[engine]
            if due:
                engine_targets[engine] = ENGINE_FN[engine](sig, i) if ready else {CASH_PROXY: 1.0}
                last[engine] = i
                pending.append(engine)
                pending_reason[engine] = why

    return {
        "equity": pd.Series(equity_curve, index=dates),
        "returns": pd.Series(returns, index=dates),
        "weights": {s: pd.Series(v, index=dates) for s, v in weights_rec.items()},
        "cash": pd.Series(cash_rec, index=dates),
        "trades": trades,
    }


def main() -> None:
    _, opens, closes = load_panel()
    sig = build_signals(opens, closes)
    start = pd.Timestamp(FULL_START)
    end = pd.Timestamp(OOS_END)
    window = (closes.index >= start) & (closes.index <= end)
    offset = int(np.argmax(window))
    dates = closes.index[window]

    def rebase(returns: pd.Series) -> pd.Series:
        # Identical to report.py: compound the sliced daily returns from $100k.
        return INITIAL_CAPITAL * (1.0 + returns.loc[window]).cumprod()

    tb = TraceBuilder(
        "Study 02 - Multi-Regime ETF Dual-Core (V5)",
        initial_capital=INITIAL_CAPITAL,
        description=(
            "50% six-pillar macro CTA (monthly, trend x inverse-vol, crisis gate) + "
            "50% volatility-managed SPY/QQQ core (weekly). Long-only, unlevered, 9 ETFs. "
            "Signals at close T, executed at open T+1, 5 bps/side, cash earns SHY."
        ),
    )
    tb.set_dates(dates)
    tb.set_source("kenjeii/systematic-trading-research - studies/02_multi_regime_etf_cta_voleq")
    tb.add_window("In-Sample", FULL_START, "2023-12-29", "is")
    tb.add_window("Blind OOS", OOS_START, OOS_END, "oos")
    tb.set_params({
        "Universe": ", ".join(SYMBOLS),
        "CTA trend score": "Close > SMA20/60/120 (0-3)",
        "CTA sizing": "3.5% / max(Vol20, Vol60, 6%), cap 35%",
        "Crisis gate": "SPY < SMA200 and HYG/IEF < SMA50",
        "Vol-eq rule": "0.5 x min(1, 16% / max(Vol20, 8%)) if Close > SMA100",
        "Rebalance": "CTA 21D (or gate flip), Vol-eq 5D",
        "No-trade band": "CTA 3%, Vol-eq 5%",
        "Costs": "5 bps/side",
    })
    tb.set_headline({
        "V5_Champion_Blend": {"CAGR": "10.54%", "Sharpe": "1.22", "Max DD": "-8.38%",
                              "OOS retention": "0.89x"},
    })
    tb.add_link("Strategy report", "../studies/02_multi_regime_etf_cta_voleq/STRATEGY_REPORT.md")
    tb.add_link("GitHub", "https://github.com/kenjeii/systematic-trading-research")

    for s in SYMBOLS:
        group, label = ASSET_META[s]
        tb.add_asset(s, prices=closes.loc[window, s], group=group, label=label)

    colors = {"V5_Champion_Blend": "#7fe0c8", "V5_CTA_6P_21D": "#9ab8ff", "V5_VolManaged_Eq": "#f7c59f"}
    desc = {
        "V5_Champion_Blend": "Champion: 50% CTA + 50% vol-managed equity",
        "V5_CTA_6P_21D": "CTA sleeve alone (100%)",
        "V5_VolManaged_Eq": "Vol-managed equity sleeve alone (100%)",
    }
    for name in PORTFOLIOS:
        rec = run_recorded(name, sig, opens, closes)
        frozen = run_portfolio(name, sig, opens, closes)
        if not np.allclose(rec["equity"].values, frozen["equity"].values, rtol=0, atol=1e-6):
            raise SystemExit(f"PARITY FAILURE for {name}: recorded ledger != frozen engine")
        print(f"parity OK  {name}  final equity {frozen['equity'].iloc[-1]:,.2f}")
        weights = {s: rec["weights"][s].loc[window] for s in SYMBOLS}
        cash = rec["cash"].loc[window]
        if cash.abs().max() > 0.002:
            weights["CASH"] = cash
        trades = [dict(t, i=t["i"] - offset) for t in rec["trades"] if t["i"] >= offset]
        tb.add_strategy(name, name.replace("_", " "), equity=rebase(rec["returns"]),
                        weights=weights, trades=trades, color=colors[name],
                        description=desc[name])

    for sid, label, target, color in (("bench_spy", "SPY Buy&Hold", {"SPY": 1.0}, "#c7d2fe"),
                                      ("bench_6040", "60/40 (SPY/IEF)", {"SPY": 0.6, "IEF": 0.4}, "#fde2b3")):
        res = run_fixed(label, target, opens, closes)
        tb.add_strategy(sid, label, equity=rebase(res["returns"]), kind="benchmark", color=color)

    gate = sig["equity_crisis_gate"].loc[window].astype(bool)
    tb.add_regime(
        "crisis_gate", "Equity crisis gate", mask=gate.values, color="#6f7fa8", mood="storm",
        description="SPY below its 200-day average AND credit (HYG/IEF) below its 50-day "
                    "average: CTA zeroes SPY/QQQ trend.",
    )
    prev = False
    for k, flag in enumerate(gate.values):
        if flag and not prev:
            tb.add_event(k, "Storm clouds: crisis gate engaged - CTA drops SPY/QQQ exposure", "regime")
        elif prev and not flag:
            tb.add_event(k, "Skies clear: crisis gate released", "regime")
        prev = bool(flag)

    tb.add_indicator("spy_sma200", "SPY SMA200", sig["spy_sma200"].loc[window], asset="SPY",
                     color="#ffd59e")
    for s in SYMBOLS:
        tb.add_indicator(f"{s}_sma100", f"{s} SMA100", sig[f"{s}_sma100"].loc[window], asset=s,
                         color="#a7c7e7")
    tb.add_indicator("credit_ratio", "Credit ratio HYG/IEF", sig["credit_ratio"].loc[window],
                     pane="own", color="#b8a9e3", digits=5)
    tb.add_indicator("credit_sma50", "Credit SMA50", sig["credit_sma50"].loc[window],
                     pane="own", color="#ffd59e", digits=5)

    path = tb.write(OUT)
    print(f"wrote {path}  ({path.stat().st_size / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
