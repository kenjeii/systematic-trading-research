"""V6 paper-trading safety guards and V5 signal parity."""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd
import pytest

from multi_regime_etf_cta_voleq.backtest.signals import build_signals
from multi_regime_etf_cta_voleq.backtest.targets import cta_target, vol_eq_target
from multi_regime_etf_cta_voleq.runner import live_runner as lr
from multi_regime_etf_cta_voleq.runner.universe import SYMBOLS

STRATEGY = Path(__file__).resolve().parents[1]


def test_paper_url_guard(monkeypatch):
    monkeypatch.delenv("APCA_API_BASE_URL", raising=False)
    assert lr.resolve_base_url({"APCA_API_BASE_URL": "https://paper-api.alpaca.markets"}) == (
        "https://paper-api.alpaca.markets"
    )
    with pytest.raises(RuntimeError):
        lr.resolve_base_url({"APCA_API_BASE_URL": "https://api.alpaca.markets"})
    assert lr.resolve_base_url(
        {"APCA_API_BASE_URL": "https://api.alpaca.markets"}, allow_live=True
    ) == "https://api.alpaca.markets"


def test_stale_data_abort():
    lr.assert_fresh(pd.Timestamp("2026-11-30"), "2026-12-01")
    with pytest.raises(RuntimeError):
        lr.assert_fresh(pd.Timestamp("2026-11-20"), "2026-12-01")


def test_state_persistence(tmp_path, monkeypatch):
    monkeypatch.setattr(lr, "STATE_DIR", tmp_path)
    monkeypatch.setattr(lr, "STATE_FILE", tmp_path / "v6_state.json")
    state = {"version": "v6.0", "last_signal_date": "2026-11-30", "prev_crisis_gate": False}
    lr.save_state(state)
    assert json.loads((tmp_path / "v6_state.json").read_text(encoding="utf-8")) == state
    assert lr.load_state() == state


def test_sell_before_buy_ordering():
    closes = pd.DataFrame({s: [100.0] for s in SYMBOLS}, index=[pd.Timestamp("2026-11-30")])
    current = {s: 0.0 for s in SYMBOLS}
    current["SPY"] = 0.50
    current["SHY"] = 0.50
    target = {s: 0.0 for s in SYMBOLS}
    target["TLT"] = 0.50
    target["SHY"] = 0.50
    shares = {s: 0.0 for s in SYMBOLS}
    shares["SPY"] = 500.0
    orders = lr.build_orders(target, current, shares, 100_000.0, closes, force=True)
    assert [o["phase"] for o in orders] == ["sell", "buy"]
    assert [o["symbol"] for o in orders] == ["SPY", "TLT"]


def test_weight_guards():
    lr.guard_weights({s: 0.0 for s in SYMBOLS} | {"SHY": 1.0})
    with pytest.raises(RuntimeError):
        lr.guard_weights({"SPY": 0.60, "SHY": 0.40})
    with pytest.raises(RuntimeError):
        lr.guard_weights({"SPY": 1.10})


def test_signal_parity_with_frozen_v5(synthetic_panel):
    opens, closes = synthetic_panel
    sig = build_signals(opens, closes)
    current = {s: 0.0 for s in SYMBOLS}
    current["SHY"] = 1.0
    plan = lr.compute_plan(sig, closes, current, {"last_signal_date": None})
    expected: dict[str, float] = {}
    for symbol, weight in cta_target(sig, len(sig) - 1).items():
        expected[symbol] = expected.get(symbol, 0.0) + 0.5 * weight
    for symbol, weight in vol_eq_target(sig, len(sig) - 1).items():
        expected[symbol] = expected.get(symbol, 0.0) + 0.5 * weight
    for symbol, weight in expected.items():
        assert abs(plan["target_weights"].get(symbol, 0.0) - weight) < 1e-9


def test_sample_dry_run_plan_matches_verified_snapshot():
    text = (STRATEGY / "reports" / "next_open_plan.md").read_text(encoding="utf-8")
    assert "2026-11-30" in text
    assert "17.50%" in text
    assert "26.43%" in text
    assert "56.07%" in text
