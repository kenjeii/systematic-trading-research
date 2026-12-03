"""Minimal example: visualise a brand-new strategy in ~60 lines.

A classic SPY 50/200-day moving-average trend filter (SPY when the 50-day is
above the 200-day, otherwise IEF), using the same processed Study 02 data.
Use it as a template for plugging any future strategy into the visualizer.

    python visualizer/exporters/example_sma_crossover.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
DATA = REPO / "studies" / "02_multi_regime_etf_cta_voleq" / "data" / "etf_v5_processed"
sys.path.insert(0, str(HERE))
from trace_builder import TraceBuilder  # noqa: E402

COST = 0.0005
CAPITAL = 100_000.0


def load(symbol: str) -> pd.DataFrame:
    return pd.read_csv(DATA / f"{symbol}_daily.csv", parse_dates=["date"]).set_index("date")


def main() -> None:
    spy, ief = load("SPY"), load("IEF")
    idx = spy.index.intersection(ief.index)
    spy, ief = spy.loc[idx], ief.loc[idx]
    fast, slow = spy["close"].rolling(50).mean(), spy["close"].rolling(200).mean()
    risk_on = (fast > slow)

    # Signal at close T, trade at open T+1 (same convention as the studies).
    start = idx.get_loc(idx[idx >= "2017-01-01"][0])
    dates = idx[start:]
    cash, held, held_sym = CAPITAL, 0.0, None
    equity, w_spy, w_ief, trades = [], [], [], []
    prices = {"SPY": spy, "IEF": ief}
    for k, d in enumerate(dates):
        i = start + k
        want = "SPY" if bool(risk_on.iloc[i - 1]) else "IEF"
        if want != held_sym:
            if held_sym:
                px = prices[held_sym]["open"].iloc[i]
                notional = held * px
                cash += notional * (1 - COST)
                trades.append({"i": k, "symbol": held_sym, "side": "sell", "notional": notional,
                               "price": px, "reason": "50/200 cross"})
            px = prices[want]["open"].iloc[i]
            held, held_sym = cash * (1 - COST) / px, want
            trades.append({"i": k, "symbol": want, "side": "buy", "notional": cash, "price": px,
                           "reason": "Golden cross" if want == "SPY" else "Death cross"})
            cash = 0.0
        value = held * prices[held_sym]["close"].iloc[i]
        equity.append(cash + value)
        w_spy.append(1.0 if held_sym == "SPY" else 0.0)
        w_ief.append(1.0 if held_sym == "IEF" else 0.0)

    bh = CAPITAL * spy["close"].iloc[start:] / spy["close"].iloc[start - 1]

    tb = TraceBuilder("Example - SPY 50/200 trend switch", initial_capital=CAPITAL,
                      description="Hold SPY while its 50-day average is above the 200-day, "
                                  "otherwise rotate into IEF. A template for new strategies.")
    tb.set_dates(dates)
    tb.add_window("Full sample", "2017-01-01", str(dates[-1].date()), "is")
    tb.set_params({"Fast": "SMA50", "Slow": "SMA200", "Risk-off asset": "IEF", "Costs": "5 bps/side"})
    tb.add_asset("SPY", prices=spy["close"].iloc[start:], group="Equity", label="S&P 500")
    tb.add_asset("IEF", prices=ief["close"].iloc[start:], group="Treasury", label="7-10Y Treasuries")
    tb.add_strategy("sma_switch", "50/200 switch", equity=equity,
                    weights={"SPY": w_spy, "IEF": w_ief}, trades=trades, color="#9ab8ff")
    tb.add_strategy("spy_bh", "SPY Buy&Hold", equity=bh, kind="benchmark", color="#c7d2fe")
    tb.add_regime("risk_off", "Below trend (death cross)", mask=~risk_on.iloc[start:].values,
                  color="#6f7fa8", mood="storm")
    tb.add_indicator("sma50", "SPY SMA50", fast.iloc[start:], asset="SPY")
    tb.add_indicator("sma200", "SPY SMA200", slow.iloc[start:], asset="SPY")
    out = tb.write(REPO / "visualizer" / "traces" / "example_sma_crossover.trace.js")
    print(f"wrote {out}  final equity {equity[-1]:,.0f}  trades {len(trades)}")


if __name__ == "__main__":
    main()
