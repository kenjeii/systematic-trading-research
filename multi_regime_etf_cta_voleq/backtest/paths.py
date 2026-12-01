"""Path anchors for V5.0 blind OOS verification."""
from __future__ import annotations

from pathlib import Path

_THIS = Path(__file__).resolve()


def _find_root() -> Path:
    for parent in _THIS.parents:
        if (parent / "config.yaml").exists():
            return parent
    raise RuntimeError(f"config.yaml not found above {_THIS}")


ROOT = _find_root()
HERE = _THIS.parent
STRATEGY = HERE.parent
RAW = ROOT / "data" / "etf_v5_raw"
PROCESSED = ROOT / "data" / "etf_v5_processed"
REPORT = STRATEGY / "reports" / "ETF_V5_OOS_REPORT.md"
