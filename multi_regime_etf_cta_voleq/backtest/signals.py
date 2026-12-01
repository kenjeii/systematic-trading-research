"""V5.0 signal panel. Frozen V4 rules, no new parameters."""
from __future__ import annotations

import math

import pandas as pd

from .paths import PROCESSED
from .universe import SYMBOLS


def load_panel() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    frames = []
    for symbol in SYMBOLS:
        frame = pd.read_csv(PROCESSED / f"{symbol}_daily.csv", parse_dates=["date"])
        frame = frame.set_index("date").sort_index()
        frames.append(frame[["open", "close", "volume"]].add_prefix(f"{symbol}_"))
    panel = pd.concat(frames, axis=1).sort_index()
    panel = panel.dropna(how="any")
    opens = panel[[f"{s}_open" for s in SYMBOLS]].rename(columns=lambda c: c[:-5])
    closes = panel[[f"{s}_close" for s in SYMBOLS]].rename(columns=lambda c: c[:-6])
    return panel, opens, closes


def build_signals(opens: pd.DataFrame, closes: pd.DataFrame) -> pd.DataFrame:
    columns: dict[str, pd.Series] = {}
    ret = closes.pct_change()
    credit = closes["HYG"] / closes["IEF"]
    columns["credit_ratio"] = credit
    columns["credit_sma50"] = credit.rolling(50).mean()
    columns["spy_sma200"] = closes["SPY"].rolling(200).mean()
    columns["equity_crisis_gate"] = (closes["SPY"] < columns["spy_sma200"]) & (credit < columns["credit_sma50"])
    prior_gate = columns["equity_crisis_gate"].shift(1).fillna(False).astype(bool)
    columns["gate_flip"] = columns["equity_crisis_gate"] & ~prior_gate
    for symbol in SYMBOLS:
        for period in (20, 60, 100, 120):
            sma = closes[symbol].rolling(period).mean()
            columns[f"{symbol}_sma{period}"] = sma
            columns[f"{symbol}_above_sma{period}"] = closes[symbol] > sma
        columns[f"{symbol}_vol20"] = ret[symbol].rolling(20).std() * math.sqrt(252.0)
        columns[f"{symbol}_vol60"] = ret[symbol].rolling(60).std() * math.sqrt(252.0)
        columns[f"{symbol}_vol_smooth"] = pd.concat(
            [columns[f"{symbol}_vol20"], columns[f"{symbol}_vol60"]], axis=1
        ).max(axis=1).clip(lower=0.06)
    return pd.DataFrame(columns, index=closes.index)
