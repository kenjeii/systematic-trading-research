"""Path anchors for Study 02 frozen V5 backtest."""
from __future__ import annotations

from pathlib import Path

_THIS = Path(__file__).resolve()


def _find_study_root() -> Path:
    for parent in _THIS.parents:
        if (parent / "STRATEGY_REPORT.md").exists():
            return parent
    raise RuntimeError(f"Study 02 root not found above {_THIS}")


def _find_repo_root() -> Path:
    for parent in _THIS.parents:
        if (parent / "pytest.ini").exists():
            return parent
    raise RuntimeError(f"Repo root not found above {_THIS}")


STUDY = _find_study_root()
REPO = _find_repo_root()
HERE = _THIS.parent
RAW = STUDY / "data" / "etf_v5_raw"
PROCESSED = STUDY / "data" / "etf_v5_processed"
REPORT = STUDY / "reports" / "ETF_V5_OOS_REPORT.md"
