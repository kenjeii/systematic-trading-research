"""Paths for Study 02 V6 runner state, plans, and logs."""
from __future__ import annotations

from pathlib import Path

_THIS = Path(__file__).resolve()


def _find_repo_root() -> Path:
    for parent in _THIS.parents:
        if (parent / "pytest.ini").exists():
            return parent
    raise RuntimeError(f"Repo root not found above {_THIS}")


REPO = _find_repo_root()
ROOT = REPO  # backward-compatible alias used by live_runner
HERE = _THIS.parent
STATE_DIR = REPO / "state"
LOGS_DIR = REPO / "logs"
STATE_FILE = STATE_DIR / "v6_state.json"
PLAN_FILE = STATE_DIR / "next_open_plan.json"
PLAN_MD = STATE_DIR / "next_open_plan.md"
LEDGER = LOGS_DIR / "execution_ledger.jsonl"
