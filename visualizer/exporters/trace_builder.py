"""Generic, strategy-agnostic trace builder for the Strategy Visualizer.

Any backtest (daily, intraday, long-only, long/short, single or multi-asset)
can be visualised by producing one *strategy trace* file.  This module only
uses the standard library; pandas objects are accepted but not required.

Typical use::

    tb = TraceBuilder("My Strategy", initial_capital=100_000)
    tb.set_dates(dates)                         # list[str | date | Timestamp]
    tb.add_asset("SPY", group="Equity", prices=closes["SPY"])
    tb.add_strategy("my_strat", "My Strategy", equity=equity_curve,
                    weights={"SPY": spy_w, "CASH": cash_w}, trades=trades)
    tb.add_strategy("bench", "SPY Buy&Hold", equity=bh_curve, kind="benchmark")
    tb.add_regime("risk_off", "Risk-off", mask=bool_series, color="#7c8db5")
    tb.add_event(i, "Gate engaged", kind="regime")
    tb.write("visualizer/traces/my_strategy.trace.js")

The ``.trace.js`` form registers itself with the web app so ``index.html``
works straight from disk (file://) with no web server.  ``.json`` output is
also supported and can be drag-and-dropped into the app.

See ``visualizer/TRACE_SCHEMA.md`` for the full format.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

SCHEMA = "strategy-trace/v1"

# Calm, harmonious default palette by asset group (overridable per asset).
GROUP_COLORS = {
    "Equity": "#f2b880",
    "Equity Growth": "#f7a399",
    "Treasury": "#8fc1e3",
    "Bonds": "#8fc1e3",
    "Credit": "#b8a9e3",
    "Gold": "#f5d68a",
    "Commodity": "#c9a27e",
    "Currency": "#9ad1b9",
    "Cash": "#b9c4cf",
    "Crypto": "#e3a9d4",
    "Other": "#cfd8dc",
}


def _to_list(values: Any) -> list:
    if values is None:
        return []
    if hasattr(values, "tolist"):
        return list(values.tolist())
    return list(values)


def _date_str(value: Any) -> str:
    if hasattr(value, "isoformat"):
        text = value.isoformat()
    else:
        text = str(value)
    # Daily data: keep YYYY-MM-DD. Intraday: keep up to minutes.
    text = text.replace("T00:00:00", "")
    if "T" in text:
        return text[:16]
    return text[:10] if len(text) >= 10 and text[4] == "-" else text


def _round(values: Iterable[Any], digits: int) -> list:
    out = []
    for v in values:
        try:
            f = float(v)
        except (TypeError, ValueError):
            out.append(None)
            continue
        out.append(None if (math.isnan(f) or math.isinf(f)) else round(f, digits))
    return out


def mask_to_spans(mask: Sequence[Any]) -> list[list[int]]:
    """Convert a boolean sequence into inclusive [start, end] index spans."""
    spans: list[list[int]] = []
    start = None
    mask = _to_list(mask)
    for i, flag in enumerate(mask):
        on = bool(flag) and not (isinstance(flag, float) and math.isnan(flag))
        if on and start is None:
            start = i
        elif not on and start is not None:
            spans.append([start, i - 1])
            start = None
    if start is not None:
        spans.append([start, len(mask) - 1])
    return spans


@dataclass
class TraceBuilder:
    name: str
    initial_capital: float = 100_000.0
    description: str = ""
    currency: str = "USD"
    frequency: str = "1D"
    dates: list[str] = field(default_factory=list)
    _assets: list[dict] = field(default_factory=list)
    _strategies: list[dict] = field(default_factory=list)
    _regimes: list[dict] = field(default_factory=list)
    _indicators: list[dict] = field(default_factory=list)
    _events: list[dict] = field(default_factory=list)
    _windows: list[dict] = field(default_factory=list)
    _params: dict = field(default_factory=dict)
    _headline: dict = field(default_factory=dict)
    _links: list[dict] = field(default_factory=list)
    _source: str = ""

    # ------------------------------------------------------------------ meta
    def set_dates(self, dates: Iterable[Any]) -> "TraceBuilder":
        self.dates = [_date_str(d) for d in _to_list(dates)]
        return self

    def add_window(self, label: str, start: str, end: str, kind: str = "is") -> "TraceBuilder":
        """kind: 'is' (in-sample), 'oos' (out-of-sample), 'live', 'warmup'."""
        self._windows.append({"label": label, "start": start, "end": end, "kind": kind})
        return self

    def set_params(self, params: Mapping[str, Any]) -> "TraceBuilder":
        self._params = {str(k): v for k, v in params.items()}
        return self

    def set_headline(self, metrics: Mapping[str, Any]) -> "TraceBuilder":
        """Officially reported metrics (shown next to the live-computed ones)."""
        self._headline = dict(metrics)
        return self

    def add_link(self, label: str, href: str) -> "TraceBuilder":
        self._links.append({"label": label, "href": href})
        return self

    def set_source(self, source: str) -> "TraceBuilder":
        self._source = source
        return self

    # ---------------------------------------------------------------- assets
    def add_asset(self, symbol: str, prices: Any = None, group: str = "Other",
                  label: str | None = None, color: str | None = None,
                  digits: int = 4) -> "TraceBuilder":
        asset = {
            "symbol": symbol,
            "label": label or symbol,
            "group": group,
            "color": color or GROUP_COLORS.get(group, GROUP_COLORS["Other"]),
        }
        if prices is not None:
            asset["prices"] = _round(_to_list(prices), digits)
        self._assets.append(asset)
        return self

    # ------------------------------------------------------------ strategies
    def add_strategy(self, sid: str, name: str, equity: Any, kind: str = "strategy",
                     weights: Mapping[str, Any] | None = None,
                     trades: Sequence[Mapping[str, Any]] | None = None,
                     color: str | None = None, description: str = "") -> "TraceBuilder":
        """
        equity  : equity value per date (same length as dates).
        weights : {symbol: per-date portfolio weight}, signed for shorts.
        trades  : [{"i": date_index, "symbol": str, "side": "buy"|"sell",
                    "notional": float, "price": float, "qty": float?,
                    "reason": str?}]
        """
        strat: dict[str, Any] = {
            "id": sid,
            "name": name,
            "kind": kind,
            "equity": _round(_to_list(equity), 2),
        }
        if color:
            strat["color"] = color
        if description:
            strat["description"] = description
        if weights:
            strat["weights"] = {s: _round(_to_list(w), 4) for s, w in weights.items()}
        if trades:
            clean = []
            for t in trades:
                row = {k: v for k, v in t.items() if v is not None}
                for key in ("notional", "price", "qty"):
                    if key in row:
                        row[key] = round(float(row[key]), 4 if key != "notional" else 2)
                clean.append(row)
            strat["trades"] = clean
        self._strategies.append(strat)
        return self

    # --------------------------------------------------------------- context
    def add_regime(self, rid: str, label: str, mask: Sequence[Any] | None = None,
                   spans: list[list[int]] | None = None, color: str = "#7c8db5",
                   mood: str = "storm", description: str = "") -> "TraceBuilder":
        """mood drives the ambience: 'storm' (rain, cooler sky), 'calm', 'warm'."""
        self._regimes.append({
            "id": rid, "label": label, "color": color, "mood": mood,
            "description": description,
            "spans": spans if spans is not None else mask_to_spans(_to_list(mask)),
        })
        return self

    def add_indicator(self, iid: str, label: str, values: Any, asset: str | None = None,
                      pane: str = "price", color: str | None = None,
                      digits: int = 4) -> "TraceBuilder":
        """pane: 'price' (overlay on the asset's price) or 'own' (separate mini chart)."""
        ind = {"id": iid, "label": label, "pane": pane,
               "values": _round(_to_list(values), digits)}
        if asset:
            ind["asset"] = asset
        if color:
            ind["color"] = color
        self._indicators.append(ind)
        return self

    def add_event(self, i: int, text: str, kind: str = "info",
                  strategy: str | None = None) -> "TraceBuilder":
        ev = {"i": int(i), "text": text, "kind": kind}
        if strategy:
            ev["strategy"] = strategy
        self._events.append(ev)
        return self

    # ---------------------------------------------------------------- output
    def validate(self) -> None:
        n = len(self.dates)
        if n == 0:
            raise ValueError("set_dates() first")
        for a in self._assets:
            if "prices" in a and len(a["prices"]) != n:
                raise ValueError(f"asset {a['symbol']}: {len(a['prices'])} prices vs {n} dates")
        for s in self._strategies:
            if len(s["equity"]) != n:
                raise ValueError(f"strategy {s['id']}: equity length mismatch")
            for sym, w in s.get("weights", {}).items():
                if len(w) != n:
                    raise ValueError(f"strategy {s['id']} weight {sym}: length mismatch")
        for ind in self._indicators:
            if len(ind["values"]) != n:
                raise ValueError(f"indicator {ind['id']}: length mismatch")
        if not any(s["kind"] == "strategy" for s in self._strategies):
            raise ValueError("at least one strategy of kind='strategy' is required")

    def to_dict(self) -> dict:
        self.validate()
        return {
            "schema": SCHEMA,
            "meta": {
                "name": self.name,
                "description": self.description,
                "currency": self.currency,
                "frequency": self.frequency,
                "initialCapital": self.initial_capital,
                "windows": self._windows,
                "params": self._params,
                "headline": self._headline,
                "links": self._links,
                "source": self._source,
            },
            "dates": self.dates,
            "assets": self._assets,
            "strategies": self._strategies,
            "regimes": self._regimes,
            "indicators": self._indicators,
            "events": sorted(self._events, key=lambda e: e["i"]),
        }

    def write(self, path: str | Path) -> Path:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(self.to_dict(), separators=(",", ":"), ensure_ascii=False)
        if path.suffix == ".js":
            text = ("/* Auto-generated strategy trace. Do not edit by hand. */\n"
                    f"(window.STRATEGY_TRACES=window.STRATEGY_TRACES||[]).push({payload});\n")
        else:
            text = payload
        path.write_text(text, encoding="utf-8")
        _update_manifest(path)
        return path


def _update_manifest(path: Path) -> None:
    """Keep traces/manifest.js listing every *.trace.js so index.html can load them."""
    if path.suffix != ".js" or not path.name.endswith(".trace.js"):
        return
    folder = path.parent
    files = sorted(p.name for p in folder.glob("*.trace.js"))
    (folder / "manifest.js").write_text(
        "/* Auto-generated list of available traces. */\n"
        f"window.STRATEGY_TRACE_FILES = {json.dumps(files)};\n",
        encoding="utf-8",
    )
