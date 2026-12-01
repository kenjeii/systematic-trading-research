"""Self-contained fixtures for the packaged strategy tests.

These tests do not require committed raw/processed market data.  A deterministic
synthetic OHLC panel is used only to verify signal lag, target caps, ledger
accounting, and V5/V6 parity.  All reported production metrics live in
``reports/ETF_V5_OOS_REPORT.md`` and were produced from the separately fetched
Alpaca SIP dataset.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from multi_regime_etf_cta_voleq.backtest.universe import SYMBOLS  # noqa: E402


@pytest.fixture(scope="session")
def synthetic_panel() -> tuple[pd.DataFrame, pd.DataFrame]:
    """Deterministic 320-session panel, enough for the 200D warm-up."""
    dates = pd.bdate_range("2016-01-04", periods=320)
    rng = np.random.default_rng(20261201)
    opens = pd.DataFrame(index=dates)
    closes = pd.DataFrame(index=dates)
    base_prices = {
        "SPY": 200.0, "QQQ": 160.0, "TLT": 110.0, "GLD": 120.0,
        "DBC": 25.0, "UUP": 25.0, "SHY": 52.0, "IEF": 105.0, "HYG": 78.0,
    }
    for n, symbol in enumerate(SYMBOLS):
        drift = 0.00035 + 0.00012 * np.sin((n + 1) * 0.7)
        vol = 0.006 + 0.0015 * (n % 3)
        shocks = rng.normal(drift, vol, len(dates))
        close = base_prices[symbol] * np.exp(np.cumsum(shocks))
        open_ = close * np.exp(rng.normal(0.0, 0.0004, len(dates)))
        closes[symbol] = close
        opens[symbol] = open_
    return opens, closes
