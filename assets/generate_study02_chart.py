"""Generate the Study 02 equity / drawdown showcase chart.

Run from the repository root:

    python assets/generate_study02_chart.py

Market data is read from studies/02_multi_regime_etf_cta_voleq/data/etf_v5_processed,
which is fetched on demand by `python -m backtest.data` and is never committed.
"""
from __future__ import annotations

import sys
from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd

REPO = Path(__file__).resolve().parents[1]
STUDY = REPO / "studies" / "02_multi_regime_etf_cta_voleq"
OUTPUT = REPO / "assets" / "study02_equity_drawdown.png"
if str(STUDY) not in sys.path:
    sys.path.insert(0, str(STUDY))

from backtest.engine import run_fixed, run_portfolio  # noqa: E402
from backtest.signals import build_signals, load_panel  # noqa: E402

START = pd.Timestamp("2017-01-01")
END = pd.Timestamp("2026-11-30")
OOS = pd.Timestamp("2024-01-01")
CALLOUT = "CAGR 10.54%  |  Sharpe 1.22  |  MDD -8.38%  |  OOS Retention 0.89x"


def slice_index(series: pd.Series) -> pd.Series:
    return series.loc[(series.index >= START) & (series.index <= END)]


def main() -> None:
    _, opens, closes = load_panel()
    sig = build_signals(opens, closes)
    returns = {
        "V5_Champion_Blend": run_portfolio("V5_Champion_Blend", sig, opens, closes)["returns"],
        "SPY Buy&Hold": run_fixed("SPY Buy&Hold", {"SPY": 1.0}, opens, closes)["returns"],
        "60/40 (SPY/IEF)": run_fixed("60/40 (SPY/IEF)", {"SPY": 0.6, "IEF": 0.4}, opens, closes)["returns"],
    }
    # Match report.py exactly: compound the sliced daily returns from $100k.
    equity = {
        name: 100_000.0 * (1.0 + slice_index(series)).cumprod()
        for name, series in returns.items()
    }

    plt.rcParams.update({
        "figure.facecolor": "white",
        "axes.facecolor": "white",
        "axes.edgecolor": "#cbd5e1",
        "axes.grid": True,
        "grid.color": "#e2e8f0",
        "grid.linewidth": 0.8,
        "text.color": "#0f172a",
        "axes.labelcolor": "#334155",
        "xtick.color": "#475569",
        "ytick.color": "#475569",
        "font.size": 10,
    })

    fig, (ax_top, ax_bottom) = plt.subplots(
        2, 1, figsize=(12, 7), sharex=True,
        gridspec_kw={"height_ratios": [2.2, 1.0]},
    )

    colors = {
        "V5_Champion_Blend": "#0f766e",
        "SPY Buy&Hold": "#2563eb",
        "60/40 (SPY/IEF)": "#f59e0b",
    }
    widths = {"V5_Champion_Blend": 2.6, "SPY Buy&Hold": 1.6, "60/40 (SPY/IEF)": 1.6}
    for name, series in equity.items():
        ax_top.plot(series.index, series.values, label=name,
                    color=colors[name], linewidth=widths[name])

    ax_top.set_yscale("log")
    ax_top.set_ylabel("Growth of $100k (log scale)")
    ax_top.set_title("Study 02 — V5 Champion Blend vs Benchmarks (2017–2026)")
    ax_top.legend(loc="upper left", frameon=True, framealpha=0.95, fontsize=9)
    ax_top.text(
        0.985, 0.06, CALLOUT, transform=ax_top.transAxes, ha="right", va="bottom",
        fontsize=9.5, color="#0f172a",
        bbox=dict(boxstyle="round,pad=0.45", facecolor="#f8fafc", edgecolor="#94a3b8"),
    )

    for ax in (ax_top, ax_bottom):
        ax.axvline(OOS, color="#dc2626", linestyle="--", linewidth=1.4, alpha=0.9)
    ax_top.text(
        0.32, 0.78, "In-Sample  2017–2023", transform=ax_top.transAxes,
        color="#475569", fontsize=9, ha="center",
    )
    ax_top.text(
        0.76, 0.78, "Blind OOS  2024–2026", transform=ax_top.transAxes,
        color="#b91c1c", fontsize=9, ha="center",
    )
    ax_top.text(OOS, 0.68, "  2024-01-01", transform=ax_top.get_xaxis_transform(),
                color="#b91c1c", fontsize=8.5, va="center")

    for name in ("V5_Champion_Blend", "SPY Buy&Hold"):
        dd = (equity[name] / equity[name].cummax() - 1.0) * 100.0
        color = colors[name]
        ax_bottom.fill_between(dd.index, dd.values, 0.0, color=color, alpha=0.18)
        verified = "-8.38%" if name == "V5_Champion_Blend" else "-33.80%"
        ax_bottom.plot(dd.index, dd.values, color=color,
                       linewidth=widths[name], label=f"{name}  verified MDD {verified}")
    ax_bottom.axhline(0.0, color="#64748b", linewidth=0.8)
    ax_bottom.set_ylabel("Drawdown (%)")
    ax_bottom.legend(loc="lower left", frameon=True, framealpha=0.95, fontsize=9)
    ax_bottom.set_xlim(START, END)

    fig.tight_layout()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(OUTPUT, dpi=200, bbox_inches="tight")
    plt.close(fig)
    print(f"Saved {OUTPUT}")


if __name__ == "__main__":
    main()
