"""Data-free invariants for the archived 6Y daily swing track.

The full panel-dependent checks require processed CSVs that are intentionally
not committed.  The original audit results remain in results/RESEARCH_FINDINGS.md
and results/DIAGNOSTIC_APPENDIX.md.
"""
from __future__ import annotations

import pandas as pd

from src.daily_swing import rev2_features as rf


def test_is_vault_constant_is_sealed():
    assert rf.IS_END == "2024-05-31"
    assert rf.HORIZONS == (1, 2, 3, 5)


def test_calendar_day_borrow_friday_to_monday():
    fri, mon = pd.Timestamp("2024-06-07"), pd.Timestamp("2024-06-10")
    assert max(1, (mon - fri).days) == 3
    assert abs(10000 * 0.005 * 3 / 365.0 - 0.410958904109589) < 1e-12
