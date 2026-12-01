"""Frozen V5 backtest invariants, independent of committed market data."""
from __future__ import annotations

import numpy as np
import pandas as pd

from multi_regime_etf_cta_voleq.backtest.engine import apply_band, run_portfolio
from multi_regime_etf_cta_voleq.backtest.report import BUGFIX_AFTER, _bootstrap_sharpe
from multi_regime_etf_cta_voleq.backtest.signals import build_signals
from multi_regime_etf_cta_voleq.backtest.targets import cta_target, vol_eq_target
from multi_regime_etf_cta_voleq.backtest.universe import (
    CASH_PROXY, SINGLE_CAP_CTA, STRESS_COST_PER_SIDE, SYMBOLS,
)


def test_frozen_nine_etf_universe():
    assert len(SYMBOLS) == 9
    assert CASH_PROXY == "SHY"
    assert set(SYMBOLS) == {
        "SPY", "QQQ", "TLT", "GLD", "DBC", "UUP", "SHY", "IEF", "HYG",
    }


def test_sma200_uses_only_trailing_closes(synthetic_panel):
    _, closes = synthetic_panel
    sig = build_signals(*synthetic_panel)
    i = 300
    expected = closes["SPY"].iloc[i - 199:i + 1].mean()
    assert abs(sig["spy_sma200"].iloc[i] - expected) < 1e-9


def test_signals_are_finite_after_warmup(synthetic_panel):
    sig = build_signals(*synthetic_panel)
    row = sig.iloc[300]
    required = [
        "spy_sma200", "credit_sma50", "equity_crisis_gate", "gate_flip",
        "SPY_vol20", "SPY_vol60", "SPY_vol_smooth", "SPY_above_sma100",
    ]
    assert row[required].notna().all()


def test_targets_obey_full_deployment_and_caps(synthetic_panel):
    sig = build_signals(*synthetic_panel)
    cta = cta_target(sig, 300)
    eq = vol_eq_target(sig, 300)
    for target in (cta, eq):
        assert all(np.isfinite(v) and v >= 0 for v in target.values())
        assert abs(sum(target.values()) - 1.0) < 1e-9
    assert max(v for s, v in cta.items() if s != CASH_PROXY) <= SINGLE_CAP_CTA + 1e-9


def test_band_fix_uses_current_weight_not_sleeve_division():
    target = {"SPY": 0.205, "SHY": 0.795}
    current = {"SPY": 0.200, "SHY": 0.800}
    out = apply_band(target, current, 0.03)
    assert abs(out["SPY"] - 0.200) < 1e-9
    # Cash proxy is intentionally excluded from the no-trade band.
    assert abs(out["SHY"] - 0.795) < 1e-9


def test_bugfix_after_metrics_remain_frozen():
    assert abs(BUGFIX_AFTER["Sharpe"] - 1.270114) < 1e-5
    assert abs(BUGFIX_AFTER["AnnTurnover"] - 8.267481) < 1e-5
    assert int(BUGFIX_AFTER["NetOrders"]) == 1847


def test_frozen_ledger_is_finite_and_stress_cost_reduces_returns(synthetic_panel):
    opens, closes = synthetic_panel
    sig = build_signals(opens, closes)
    base = run_portfolio("V5_Champion_Blend", sig, opens, closes)
    stress = run_portfolio(
        "V5_Champion_Blend", sig, opens, closes,
        cost_per_side=STRESS_COST_PER_SIDE,
    )
    assert len(base["returns"]) == len(closes)
    assert np.isfinite(base["returns"]).all()
    assert np.isfinite(stress["returns"]).all()
    assert stress["returns"].mean() <= base["returns"].mean()
    assert sum(base["orders"]) > 0


def test_bootstrap_returns_ordered_ci():
    ret = pd.Series([0.01, -0.005, 0.008, 0.002, -0.003] * 20)
    excess = ret - 0.0001
    result = _bootstrap_sharpe(ret, excess, block=5, resamples=50, seed=1)
    assert len(result["SharpeCI"]) == 2
    assert result["SharpeCI"][0] <= result["SharpeCI"][1]
    assert len(result["ExcessSharpeCI"]) == 2
