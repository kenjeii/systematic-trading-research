"""Paths for V6 live runner state, plans, and logs."""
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
STATE_DIR = ROOT / "state"
LOGS_DIR = ROOT / "logs"
STATE_FILE = STATE_DIR / "v6_state.json"
PLAN_FILE = STATE_DIR / "next_open_plan.json"
PLAN_MD = STATE_DIR / "next_open_plan.md"
LEDGER = LOGS_DIR / "execution_ledger.jsonl"
