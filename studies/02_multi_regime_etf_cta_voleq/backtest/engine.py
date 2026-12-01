"""V5.0 frozen unified ledger. Only permitted V4 bug fix is applied."""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import pandas as pd

from .signals import build_signals, load_panel
from .targets import cta_target, vol_eq_target
from .universe import (
    CASH_PROXY, COST_PER_SIDE, INITIAL_CAPITAL, NO_TRADE_BAND_CTA,
    NO_TRADE_BAND_VOL_EQ, PORTFOLIOS, REBALANCE_MONTHLY, REBALANCE_VOL_EQ, SYMBOLS,
)

ENGINE_FN = {"A": cta_target, "C": vol_eq_target}
ENGINE_CADENCE = {"A": REBALANCE_MONTHLY, "C": REBALANCE_VOL_EQ}
ENGINE_BAND = {"A": NO_TRADE_BAND_CTA, "C": NO_TRADE_BAND_VOL_EQ}


def apply_band(target: dict[str, float], current: dict[str, float], band: float) -> dict[str, float]:
    out: dict[str, float] = {}
    for symbol, weight in target.items():
        current_weight = current.get(symbol, 0.0)
        if symbol != CASH_PROXY and weight > 0 and current_weight > 0 and abs(weight - current_weight) < band:
            out[symbol] = current_weight
        else:
            out[symbol] = float(weight)
    return out


def _engine_weights(shares: dict[str, float], prices: pd.Series) -> dict[str, float]:
    values = {s: shares.get(s, 0.0) * float(prices[s]) for s in SYMBOLS}
    total = sum(values.values())
    if total <= 0:
        return {CASH_PROXY: 1.0}
    return {s: v / total for s, v in values.items() if v > 1e-12}


def run_portfolio(
    name: str, sig: pd.DataFrame, opens: pd.DataFrame, closes: pd.DataFrame,
    cost_per_side: float = COST_PER_SIDE,
) -> dict:
    sleeves = PORTFOLIOS[name]
    dates = closes.index
    engine_shares = {e: {} for e in sleeves}
    engine_avg = {e: {} for e in sleeves}
    engine_targets = {e: {CASH_PROXY: 1.0} for e in sleeves}
    last = {e: -10**9 for e in sleeves}
    cash = INITIAL_CAPITAL
    returns: list[float] = []
    equity_curve: list[float] = []
    turnover: list[float] = []
    orders: list[int] = []
    realized_events: list[tuple[pd.Timestamp, float]] = []
    prev_close_equity = INITIAL_CAPITAL
    pending: list[str] = []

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
                current_raw = current  # V5 permitted bug fix: no sleeve division.
                banded = apply_band(engine_targets[engine], current_raw, ENGINE_BAND[engine])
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
                    alloc_cost = cost * abs(delta) / traded_notional if traded_notional > 0 else 0.0
                    if qty < 0 and symbol in avg:
                        sold = min(-qty, shares.get(symbol, 0.0))
                        realized_events.append((date, (price - avg[symbol]) * sold - alloc_cost))
                    elif qty > 0:
                        old_qty = shares.get(symbol, 0.0)
                        new_qty = old_qty + qty
                        avg[symbol] = (avg.get(symbol, 0.0) * old_qty + delta) / new_qty
                    shares[symbol] = shares.get(symbol, 0.0) + qty
                    if shares[symbol] <= 1e-9:
                        shares.pop(symbol, None)
                        avg.pop(symbol, None)
            cash -= sum(deltas.values()) + cost
            turnover.append(traded_notional / equity_open if equity_open else 0.0)
            orders.append(sum(1 for v in deltas.values() if abs(v) > 1e-9))
            pending = []
        else:
            turnover.append(0.0)
            orders.append(0)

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

        if i == len(dates) - 1:
            break

        row = sig.iloc[i]
        ready = row[["spy_sma200", "credit_sma50"]].notna().all()
        gate_flip = bool(row["gate_flip"])
        pending = []
        for engine in sleeves:
            if engine == "A":
                due = (i - last[engine] >= ENGINE_CADENCE[engine]) or gate_flip
            else:
                due = i - last[engine] >= ENGINE_CADENCE[engine]
            if due:
                engine_targets[engine] = ENGINE_FN[engine](sig, i) if ready else {CASH_PROXY: 1.0}
                last[engine] = i
                pending.append(engine)

    return {
        "name": name,
        "equity": pd.Series(equity_curve, index=dates, dtype=float),
        "returns": pd.Series(returns, index=dates, dtype=float),
        "turnover": turnover,
        "orders": orders,
        "turnover_series": pd.Series(turnover, index=dates, dtype=float),
        "orders_series": pd.Series(orders, index=dates, dtype=float),
        "realized": [pnl for _, pnl in realized_events],
        "realized_events": realized_events,
    }


def run_fixed(name: str, target: dict[str, float], opens: pd.DataFrame, closes: pd.DataFrame,
              cost_per_side: float = COST_PER_SIDE) -> dict:
    dates = closes.index
    shares: dict[str, float] = {}
    cash = INITIAL_CAPITAL
    returns: list[float] = []
    equity_curve: list[float] = []
    turnover: list[float] = []
    orders: list[int] = []
    executed = False
    prev_close_equity = INITIAL_CAPITAL
    for i, date in enumerate(dates):
        equity_open = cash + sum(shares.get(s, 0.0) * float(opens.at[date, s]) for s in SYMBOLS)
        if not executed:
            deltas = {s: target.get(s, 0.0) * equity_open for s in SYMBOLS}
            notional = sum(abs(v) for v in deltas.values())
            cost = notional * cost_per_side
            for symbol, delta in deltas.items():
                if abs(delta) > 1e-9:
                    shares[symbol] = delta / float(opens.at[date, symbol])
            cash -= sum(deltas.values()) + cost
            turnover.append(notional / equity_open if equity_open else 0.0)
            orders.append(sum(abs(v) > 1e-9 for v in deltas.values()))
            executed = True
        else:
            turnover.append(0.0)
            orders.append(0)
        shy_ret = float(closes.at[date, CASH_PROXY] / closes.iloc[i - 1][CASH_PROXY] - 1.0) if i > 0 else 0.0
        if cash > 0:
            cash *= 1.0 + shy_ret
        equity_close = cash + sum(shares.get(s, 0.0) * float(closes.at[date, s]) for s in SYMBOLS)
        returns.append(equity_close / prev_close_equity - 1.0)
        equity_curve.append(equity_close)
        prev_close_equity = equity_close
    return {
        "name": name,
        "equity": pd.Series(equity_curve, index=dates, dtype=float),
        "returns": pd.Series(returns, index=dates, dtype=float),
        "turnover": turnover,
        "orders": orders,
        "turnover_series": pd.Series(turnover, index=dates, dtype=float),
        "orders_series": pd.Series(orders, index=dates, dtype=float),
        "realized": [],
        "realized_events": [],
    }


def run_all(cost_per_side: float = COST_PER_SIDE) -> dict:
    _, opens, closes = load_panel()
    sig = build_signals(opens, closes)
    results = {
        name: run_portfolio(name, sig, opens, closes, cost_per_side) for name in PORTFOLIOS
    }
    results["SPY Buy&Hold"] = run_fixed("SPY Buy&Hold", {"SPY": 1.0}, opens, closes, cost_per_side)
    results["60/40 (SPY/IEF)"] = run_fixed("60/40 (SPY/IEF)", {"SPY": 0.6, "IEF": 0.4}, opens, closes, cost_per_side)
    return {"signals": sig, "opens": opens, "closes": closes, "results": results}
