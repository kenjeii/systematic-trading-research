"""Frozen V4.0 champion targets. Do not tune."""
from __future__ import annotations

import pandas as pd

from .universe import CASH_PROXY, CTA_PILLARS, SINGLE_CAP_CTA, VOL_EQ, VOL_FLOOR_EQ, VOL_TARGET_EQ


def _with_shy(weights: dict[str, float]) -> dict[str, float]:
    out = {k: max(0.0, float(v)) for k, v in weights.items() if k != CASH_PROXY and float(v) > 1e-12}
    out[CASH_PROXY] = max(0.0, 1.0 - sum(out.values()))
    return out


def _cap(weights: dict[str, float], single_cap: float = SINGLE_CAP_CTA) -> dict[str, float]:
    weights = dict(weights)
    for _ in range(20):
        total = sum(weights.values())
        if total > 1.0:
            weights = {k: v / total for k, v in weights.items()}
        heavy = [k for k, v in weights.items() if v > single_cap]
        if not heavy:
            break
        excess = sum(weights[k] - single_cap for k in heavy)
        for k in heavy:
            weights[k] = single_cap
        candidates = [k for k in weights if k not in heavy and weights[k] > 0]
        if not candidates:
            weights[CASH_PROXY] = weights.get(CASH_PROXY, 0.0) + excess
            break
        pool = sum(weights[k] for k in candidates)
        for k in candidates:
            weights[k] += excess * weights[k] / pool
    return _with_shy(weights)


def cta_target(sig: pd.DataFrame, i: int) -> dict[str, float]:
    row = sig.iloc[i]
    gate = bool(row["equity_crisis_gate"])
    raw: dict[str, float] = {}
    for symbol in CTA_PILLARS:
        hits = sum(1 for p in (20, 60, 120) if bool(row[f"{symbol}_above_sma{p}"]))
        trend = hits / 3.0
        if gate and symbol in ("SPY", "QQQ"):
            trend = 0.0
        vol = max(float(row[f"{symbol}_vol_smooth"]), 0.06)
        raw[symbol] = 0.035 / vol * trend
    total = sum(raw.values())
    if total > 1.0:
        raw = {k: v / total for k, v in raw.items()}
    return _cap(raw)


def vol_eq_target(sig: pd.DataFrame, i: int) -> dict[str, float]:
    row = sig.iloc[i]
    weights: dict[str, float] = {}
    for symbol in VOL_EQ:
        if bool(row[f"{symbol}_above_sma100"]):
            vol = max(float(row[f"{symbol}_vol20"]), VOL_FLOOR_EQ)
            weights[symbol] = 0.5 * min(1.0, VOL_TARGET_EQ / vol)
    return _with_shy(weights)
