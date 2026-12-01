"""V6.0 production paper-trading runner for the frozen V5 champion.

Default is dry-run. No order is submitted unless --execute is explicitly passed.
The effective trading base URL defaults to Alpaca paper and refuses live URLs
unless --allow-live-i-understand is supplied.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd

from multi_regime_etf_cta_voleq.backtest.signals import build_signals
from multi_regime_etf_cta_voleq.backtest.targets import cta_target, vol_eq_target

from .paths import (
    LEDGER, LOGS_DIR, PLAN_FILE, PLAN_MD, ROOT, STATE_DIR, STATE_FILE,
)
from .universe import (
    CASH_PROXY, CTA_PILLARS, COLLAR, DATA_BASE_URL, LOOKBACK_DAYS,
    MAX_ORDER_FRACTION, MAX_SINGLE_ETF_WEIGHT, MAX_TOTAL_WEIGHT,
    PAPER_BASE_URL, SLEEP_BETWEEN_REQUESTS, SYMBOLS, VOL_EQ,
)


def load_env() -> dict[str, str]:
    path = ROOT / ".env"
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def credentials(env: dict[str, str] | None = None) -> tuple[str, str]:
    env = env if env is not None else load_env()
    key = os.environ.get("APCA_API_KEY_ID") or env.get("APCA_API_KEY_ID")
    secret = os.environ.get("APCA_API_SECRET_KEY") or env.get("APCA_API_SECRET_KEY")
    if not key or not secret:
        raise RuntimeError("Missing APCA_API_KEY_ID / APCA_API_SECRET_KEY")
    return key, secret


def resolve_base_url(env: dict[str, str] | None = None, allow_live: bool = False) -> str:
    env = env if env is not None else load_env()
    base = (os.environ.get("APCA_API_BASE_URL") or env.get("APCA_API_BASE_URL") or PAPER_BASE_URL).rstrip("/")
    if "paper-api.alpaca.markets" not in base and not allow_live:
        raise RuntimeError(f"Refusing non-paper Alpaca base URL: {base}")
    return base


def _headers(key: str, secret: str) -> dict[str, str]:
    return {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, "Content-Type": "application/json"}


def request_json(url: str, headers: dict[str, str], method: str = "GET",
                 payload: dict | None = None, attempts: int = 4) -> dict | list:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(req, timeout=60) as response:
                body = response.read().decode("utf-8")
                return json.loads(body) if body else {}
        except urllib.error.HTTPError as exc:
            if (exc.code == 429 or 500 <= exc.code < 600) and attempt < attempts - 1:
                time.sleep(2.0 * (2 ** attempt))
                continue
            detail = exc.read().decode("utf-8", errors="ignore")
            raise RuntimeError(f"HTTP {exc.code} {urllib.parse.urlsplit(url).path}: {detail}") from exc
        except urllib.error.URLError as exc:
            if attempt < attempts - 1:
                time.sleep(2.0 * (2 ** attempt))
                continue
            raise RuntimeError(f"Network error {urllib.parse.urlsplit(url).path}: {exc.reason}") from exc
    raise RuntimeError(f"Unreachable state: {url}")


def fetch_bars(headers: dict[str, str], today: str | None = None) -> tuple[pd.DataFrame, pd.DataFrame, pd.Timestamp]:
    now_et = datetime.now(ZoneInfo("America/New_York"))
    today_ts = pd.Timestamp(today) if today else pd.Timestamp(now_et.date())
    # Daily bars are only complete after the 16:00 ET close. During the live
    # pre-market/regular session, the last completed session is yesterday.
    if today_ts.date() >= now_et.date() and now_et.hour < 16:
        end_date = pd.Timestamp(pd.bdate_range(end=today_ts - pd.Timedelta(days=1), periods=1)[0]).date()
    else:
        end_date = today_ts.date()
    start = (today_ts - timedelta(days=400)).strftime("%Y-%m-%dT00:00:00Z")
    end = f"{end_date}T23:59:59Z"
    frames = []
    latest = None
    for symbol in SYMBOLS:
        params = {
            "symbols": symbol, "timeframe": "1Day", "start": start, "end": end,
            "feed": "sip", "adjustment": "all", "limit": 10000, "sort": "asc",
        }
        bars: list[dict] = []
        token = None
        while True:
            req = dict(params)
            if token:
                req["page_token"] = token
            payload = request_json(f"{DATA_BASE_URL}?{urllib.parse.urlencode(req)}", headers)
            bars.extend(payload.get("bars", {}).get(symbol, []))
            time.sleep(SLEEP_BETWEEN_REQUESTS)
            token = payload.get("next_page_token")
            if not token:
                break
        if not bars:
            raise RuntimeError(f"No bars returned for {symbol}")
        frame = pd.DataFrame(bars)[["t", "o", "c"]].rename(columns={"t": "date", "o": "open", "c": "close"})
        stamp = pd.to_datetime(frame["date"], utc=True).dt.tz_convert("America/New_York")
        frame["date"] = stamp.dt.normalize()
        frame = frame.drop_duplicates("date").set_index("date").sort_index()
        frames.append(frame[["open", "close"]].add_prefix(f"{symbol}_"))
        latest = frame.index.max() if latest is None else max(latest, frame.index.max())
    panel = pd.concat(frames, axis=1).sort_index().dropna(how="any").tail(LOOKBACK_DAYS)
    opens = panel[[f"{s}_open" for s in SYMBOLS]].rename(columns=lambda c: c[:-5])
    closes = panel[[f"{s}_close" for s in SYMBOLS]].rename(columns=lambda c: c[:-6])
    return opens, closes, latest


def assert_fresh(latest_bar: pd.Timestamp, today: str | None = None) -> None:
    today_ts = pd.Timestamp(today) if today else pd.Timestamp(datetime.now(ZoneInfo("America/New_York")).date())
    allowed = set(pd.bdate_range(end=today_ts, periods=2).date)
    if latest_bar.date() not in allowed:
        raise RuntimeError(f"Stale data: latest bar {latest_bar.date()} not in {sorted(allowed)}")


def get_account(base_url: str, headers: dict[str, str]) -> dict:
    return request_json(f"{base_url}/v2/account", headers)


def get_positions(base_url: str, headers: dict[str, str]) -> list[dict]:
    return request_json(f"{base_url}/v2/positions", headers)


def current_exposure(account: dict, positions: list[dict]) -> tuple[dict[str, float], dict[str, float], float]:
    equity = float(account["equity"])
    if equity <= 0:
        raise RuntimeError("Account equity must be positive")
    weights = {s: 0.0 for s in SYMBOLS}
    shares = {s: 0.0 for s in SYMBOLS}
    for position in positions:
        symbol = position["symbol"]
        if symbol not in SYMBOLS:
            continue
        qty = float(position["qty"])
        if qty < 0:
            raise RuntimeError(f"Long-only guard: existing short position in {symbol}")
        shares[symbol] = qty
        weights[symbol] += float(position.get("market_value", qty * float(position.get("current_price", 0.0)))) / equity
    cash = max(0.0, float(account.get("cash", 0.0)))
    weights[CASH_PROXY] += cash / equity
    return weights, shares, equity


def load_state() -> dict:
    if not STATE_FILE.exists():
        return {
            "version": "v6.0", "last_signal_date": None,
            "last_cta_rebalance_date": None, "last_voleq_rebalance_date": None,
            "prev_crisis_gate": False, "last_targets": {},
        }
    return json.loads(STATE_FILE.read_text(encoding="utf-8"))


def save_state(state: dict) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(state, indent=2, sort_keys=True), encoding="utf-8")


def apply_band(target: dict[str, float], current: dict[str, float], band: float) -> dict[str, float]:
    out: dict[str, float] = {}
    for symbol, weight in target.items():
        current_weight = current.get(symbol, 0.0)
        if symbol != CASH_PROXY and weight > 0 and current_weight > 0 and abs(weight - current_weight) < band:
            out[symbol] = current_weight
        else:
            out[symbol] = float(weight)
    return _normalize(out)


def _normalize(weights: dict[str, float]) -> dict[str, float]:
    weights = {k: max(0.0, float(v)) for k, v in weights.items() if float(v) > 1e-12}
    total = sum(weights.values())
    if total <= 0:
        return {CASH_PROXY: 1.0}
    return {k: v / total for k, v in weights.items()}


def _trading_days_since(dates: pd.DatetimeIndex, latest: pd.Timestamp, last: str | None) -> int | None:
    if not last:
        return None
    last_ts = pd.Timestamp(last)
    if last_ts not in dates or latest not in dates:
        return None
    return int(dates.get_loc(latest) - dates.get_loc(last_ts))


def compute_plan(sig: pd.DataFrame, closes: pd.DataFrame, current_weights: dict[str, float],
                 state: dict, force_cadence: bool = False) -> dict:
    latest = closes.index[-1]
    row = sig.iloc[-1]
    gate = bool(row["equity_crisis_gate"])
    prev_gate = bool(state.get("prev_crisis_gate", False))
    gate_flip = gate and not prev_gate

    if state.get("last_signal_date") == str(latest.date()) and not force_cadence:
        cta_target_weights = state["last_targets"]["A"]
        vol_target_weights = state["last_targets"]["C"]
        cta_due = False
        vol_due = False
    else:
        cta_since = _trading_days_since(closes.index, latest, state.get("last_cta_rebalance_date"))
        vol_since = _trading_days_since(closes.index, latest, state.get("last_voleq_rebalance_date"))
        cta_due = cta_since is None or cta_since >= 21 or gate_flip
        vol_due = vol_since is None or vol_since >= 5
        if cta_due:
            raw_cta = cta_target(sig, len(sig) - 1)
            cta_target_weights = apply_band(raw_cta, current_weights, 0.03) if state.get("last_signal_date") else raw_cta
        else:
            cta_target_weights = state.get("last_targets", {}).get("A", {CASH_PROXY: 1.0})
        if vol_due:
            raw_vol = vol_eq_target(sig, len(sig) - 1)
            vol_target_weights = apply_band(raw_vol, current_weights, 0.05) if state.get("last_signal_date") else raw_vol
        else:
            vol_target_weights = state.get("last_targets", {}).get("C", {CASH_PROXY: 1.0})

    combined: dict[str, float] = {}
    for symbol, weight in cta_target_weights.items():
        combined[symbol] = combined.get(symbol, 0.0) + 0.5 * float(weight)
    for symbol, weight in vol_target_weights.items():
        combined[symbol] = combined.get(symbol, 0.0) + 0.5 * float(weight)
    combined = _normalize(combined)
    guard_weights(combined)

    return {
        "signal_date": str(latest.date()),
        "risk_on": bool(closes["SPY"].iloc[-1] > row["spy_sma200"])
        and bool(row["credit_ratio"] > row["credit_sma50"]),
        "equity_crisis_gate": gate,
        "crisis_flip": gate_flip,
        "cta_due": cta_due,
        "vol_eq_due": vol_due,
        "cta_target": {k: float(v) for k, v in cta_target_weights.items()},
        "vol_eq_target": {k: float(v) for k, v in vol_target_weights.items()},
        "target_weights": {k: float(v) for k, v in combined.items()},
    }


def guard_weights(weights: dict[str, float]) -> None:
    if any(v < 0 for v in weights.values()):
        raise RuntimeError("Long-only guard: negative target weight")
    total = sum(weights.values())
    if total > MAX_TOTAL_WEIGHT:
        raise RuntimeError(f"Gross guard: target sum {total:.6f} > {MAX_TOTAL_WEIGHT}")
    for symbol, weight in weights.items():
        if symbol != CASH_PROXY and weight > MAX_SINGLE_ETF_WEIGHT:
            raise RuntimeError(f"Single-ETF guard: {symbol} {weight:.4f} > {MAX_SINGLE_ETF_WEIGHT}")


def build_orders(target: dict[str, float], current: dict[str, float], shares: dict[str, float],
                 equity: float, closes: pd.DataFrame, force: bool = False) -> list[dict]:
    orders: list[dict] = []
    last_close = closes.iloc[-1]
    deltas = {s: float(target.get(s, 0.0) - current.get(s, 0.0)) * equity for s in SYMBOLS}
    for phase in ("sell", "buy"):
        for symbol in SYMBOLS:
            delta = deltas[symbol]
            if (phase == "sell" and delta >= -1.0) or (phase == "buy" and delta <= 1.0):
                continue
            if symbol == CASH_PROXY and phase == "sell":
                available = shares.get(symbol, 0.0) * float(last_close[symbol])
                delta = max(delta, -available)
                if delta >= -1.0:
                    continue
            side = "sell" if delta < 0 else "buy"
            notional = abs(delta)
            if notional > equity * MAX_ORDER_FRACTION and not force:
                raise RuntimeError(
                    f"Order guard: {symbol} {side} {notional / equity:.1%} equity; use --force"
                )
            price = float(last_close[symbol])
            qty = notional / price
            if abs(qty - round(qty)) < 1e-9 and qty >= 1:
                order_type = "limit"
                limit_price = price * (1.0 + COLLAR) if side == "buy" else price * (1.0 - COLLAR)
                payload = {
                    "symbol": symbol, "side": side, "qty": int(round(qty)),
                    "type": order_type, "time_in_force": "day", "limit_price": round(limit_price, 4),
                }
            else:
                order_type = "market"
                payload = {
                    "symbol": symbol, "side": side, "type": order_type, "time_in_force": "day",
                    "notional" if side == "buy" else "qty": round(notional, 2) if side == "buy" else round(qty, 8),
                }
            orders.append({
                "phase": phase, "symbol": symbol, "side": side,
                "delta_weight": float(delta / equity), "delta_notional": float(delta),
                "qty": float(qty), "order_type": order_type,
                "expected_price": price, "payload": payload,
            })
    return orders


def log_ledger(entry: dict) -> None:
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    with LEDGER.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry, sort_keys=True) + "\n")


def submit_and_wait(base_url: str, headers: dict[str, str], order: dict) -> dict:
    payload = request_json(f"{base_url}/v2/orders", headers, method="POST", payload=order["payload"])
    order_id = payload["id"]
    status = "pending"
    for _ in range(30):
        status_obj = request_json(f"{base_url}/v2/orders/{order_id}", headers)
        status = status_obj.get("status", "pending")
        if status in {"filled", "canceled", "rejected", "expired", "partially_filled"}:
            fill_price = float(status_obj.get("filled_avg_price") or order["expected_price"])
            slippage_bps = (fill_price / order["expected_price"] - 1.0) * 10000.0
            if order["side"] == "sell":
                slippage_bps = -slippage_bps
            return {"status": status, "order_id": order_id, "fill_price": fill_price, "slippage_bps": slippage_bps}
        time.sleep(1.0)
    return {"status": status, "order_id": order_id, "fill_price": None, "slippage_bps": None}


def write_plan(plan: dict) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    PLAN_FILE.write_text(json.dumps(plan, indent=2, sort_keys=True), encoding="utf-8")
    lines = [
        "# V6 Next-Open Plan", "",
        f"- Signal date: `{plan['signal_date']}`",
        f"- Risk-on: `{plan['risk_on']}`",
        f"- Equity crisis gate: `{plan['equity_crisis_gate']}`",
        f"- CTA rebalance due: `{plan['cta_due']}`",
        f"- VolEq rebalance due: `{plan['vol_eq_due']}`", "",
        "## Target Weights", "", "| Symbol | Current | Target | Delta |", "|---|---:|---:|---:|",
    ]
    for symbol in SYMBOLS:
        current = plan["current_weights"].get(symbol, 0.0)
        target = plan["target_weights"].get(symbol, 0.0)
        lines.append(f"| {symbol} | {current:.2%} | {target:.2%} | {target-current:+.2%} |")
    lines += ["", "## Planned Orders", "", "| Phase | Symbol | Side | Notional | Order |", "|---|---|---|---:|---|"]
    for order in plan["orders"]:
        lines.append(
            f"| {order['phase']} | {order['symbol']} | {order['side']} | "
            f"${order['delta_notional']:,.2f} | {order['order_type']} |"
        )
    PLAN_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")


def run(mode: str, dry_run: bool, allow_live: bool, force: bool, today: str | None) -> dict:
    env = load_env()
    key, secret = credentials(env)
    base_url = resolve_base_url(env, allow_live)
    headers = _headers(key, secret)
    opens, closes, latest = fetch_bars(headers, today)
    assert_fresh(latest, today)
    sig = build_signals(opens, closes)

    account = get_account(base_url, headers)
    positions = get_positions(base_url, headers)
    current_weights, shares, equity = current_exposure(account, positions)

    state = load_state()
    plan = compute_plan(sig, closes, current_weights, state)
    orders = build_orders(plan["target_weights"], current_weights, shares, equity, closes, force)
    plan.update({
        "account_equity": equity,
        "current_weights": current_weights,
        "planned_orders": orders,
        "orders": orders,
        "dry_run": dry_run,
        "base_url": base_url,
        "generated_at": datetime.now(ZoneInfo("America/New_York")).isoformat(),
    })
    write_plan(plan)

    new_state = dict(state)
    new_state.update({
        "version": "v6.0",
        "last_signal_date": plan["signal_date"],
        "last_cta_rebalance_date": plan["signal_date"] if plan["cta_due"] else state.get("last_cta_rebalance_date"),
        "last_voleq_rebalance_date": plan["signal_date"] if plan["vol_eq_due"] else state.get("last_voleq_rebalance_date"),
        "prev_crisis_gate": plan["equity_crisis_gate"],
        "last_targets": {"A": plan["cta_target"], "C": plan["vol_eq_target"]},
    })
    if mode == "plan" or dry_run:
        save_state(new_state)
        for order in orders:
            log_ledger({
                "timestamp": plan["generated_at"], "mode": mode,
                "status": "dry_run", "symbol": order["symbol"], "side": order["side"],
                "notional": order["delta_notional"], "expected_price": order["expected_price"],
                "order_type": order["order_type"], "payload": order["payload"],
            })
        return plan

    executed = []
    for order in orders:
        if order["phase"] == "sell":
            result = submit_and_wait(base_url, headers, order)
            log_ledger({
                "timestamp": datetime.now(ZoneInfo("America/New_York")).isoformat(),
                "status": result["status"], "symbol": order["symbol"], "side": order["side"],
                "notional": order["delta_notional"], "expected_price": order["expected_price"],
                "fill_price": result["fill_price"], "slippage_bps": result["slippage_bps"],
                "order_id": result["order_id"],
            })
            executed.append(result)
    for order in [o for o in orders if o["phase"] == "buy"]:
        result = submit_and_wait(base_url, headers, order)
        log_ledger({
            "timestamp": datetime.now(ZoneInfo("America/New_York")).isoformat(),
            "status": result["status"], "symbol": order["symbol"], "side": order["side"],
            "notional": order["delta_notional"], "expected_price": order["expected_price"],
            "fill_price": result["fill_price"], "slippage_bps": result["slippage_bps"],
            "order_id": result["order_id"],
        })
        executed.append(result)
    save_state(new_state)
    plan["executions"] = executed
    return plan


def main() -> None:
    parser = argparse.ArgumentParser(description="V6 paper-trading runner for frozen V5 champion")
    parser.add_argument("--mode", choices=["plan", "execute"], default="plan")
    parser.add_argument("--dry-run", action="store_true", help="Force dry-run (default)")
    parser.add_argument("--execute", action="store_true", help="Actually submit orders (paper by default)")
    parser.add_argument("--allow-live-i-understand", action="store_true")
    parser.add_argument("--force", action="store_true", help="Allow single order > 40% equity")
    parser.add_argument("--today", default=None, help="Override latest data date, e.g. 2026-12-01")
    args = parser.parse_args()
    if args.dry_run and args.execute:
        raise SystemExit("Use either --dry-run or --execute, not both")
    dry_run = not args.execute
    plan = run(args.mode, dry_run, args.allow_live_i_understand, args.force, args.today)
    print(json.dumps({
        "signal_date": plan["signal_date"],
        "dry_run": plan["dry_run"],
        "risk_on": plan["risk_on"],
        "equity_crisis_gate": plan["equity_crisis_gate"],
        "target_weights": plan["target_weights"],
        "orders": [{k: o[k] for k in ("phase", "symbol", "side", "delta_notional")} for o in plan["orders"]],
    }, indent=2))


if __name__ == "__main__":
    main()
