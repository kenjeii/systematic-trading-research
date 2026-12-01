"""Fetch and clean V5 OOS ETF data from Alpaca SIP adjustment=all."""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from .paths import PROCESSED, RAW
from .universe import FETCH_END, FETCH_START, SYMBOLS

BASE_URL = "https://data.alpaca.markets/v2/stocks/bars"


def _load_env(path: Path) -> dict[str, str]:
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


def _credentials() -> tuple[str, str]:
    env = _load_env(PROCESSED.parents[1] / ".env")
    key = os.environ.get("APCA_API_KEY_ID") or env.get("APCA_API_KEY_ID")
    secret = os.environ.get("APCA_API_SECRET_KEY") or env.get("APCA_API_SECRET_KEY")
    if not key or not secret:
        raise RuntimeError("Missing APCA_API_KEY_ID / APCA_API_SECRET_KEY in environment or .env")
    return key, secret


def _get_json(url: str, params: dict, headers: dict, attempts: int = 4) -> dict:
    request = urllib.request.Request(f"{url}?{urllib.parse.urlencode(params)}", headers=headers)
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if (exc.code == 429 or 500 <= exc.code < 600) and attempt < attempts - 1:
                time.sleep(2.0 * (2 ** attempt))
                continue
            raise RuntimeError(f"HTTP {exc.code} while fetching {urllib.parse.urlsplit(url).path}") from exc
        except urllib.error.URLError as exc:
            if attempt < attempts - 1:
                time.sleep(2.0 * (2 ** attempt))
                continue
            raise RuntimeError(f"Network error fetching {urllib.parse.urlsplit(url).path}: {exc.reason}") from exc
    raise RuntimeError(f"Unreachable state fetching {url}")


def _fetch(symbol: str, headers: dict) -> list[dict]:
    params = {
        "symbols": symbol, "timeframe": "1Day", "start": FETCH_START, "end": FETCH_END,
        "feed": "sip", "adjustment": "all", "limit": 10000, "sort": "asc",
    }
    bars: list[dict] = []
    token: str | None = None
    while True:
        req = dict(params)
        if token:
            req["page_token"] = token
        payload = _get_json(BASE_URL, req, headers)
        bars.extend(payload.get("bars", {}).get(symbol, []))
        time.sleep(0.25)
        token = payload.get("next_page_token")
        if not token:
            break
    return bars


def _write_csv(symbol: str, bars: list[dict]) -> pd.DataFrame:
    frame = pd.DataFrame(bars)
    if frame.empty:
        raise RuntimeError(f"No bars for {symbol}")
    keep = {"t": "date", "o": "open", "h": "high", "l": "low", "c": "close", "v": "volume"}
    frame = frame[list(keep)].rename(columns=keep)
    stamp = pd.to_datetime(frame["date"], utc=True).dt.tz_convert("America/New_York")
    frame["date"] = stamp.dt.strftime("%Y-%m-%d")
    frame = frame.drop_duplicates(subset=["date"], keep="last").sort_values("date").reset_index(drop=True)
    frame = frame[["date", "open", "high", "low", "close", "volume"]]
    frame.to_csv(PROCESSED / f"{symbol}_daily.csv", index=False)
    return frame


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    PROCESSED.mkdir(parents=True, exist_ok=True)
    key, secret = _credentials()
    headers = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret}
    quality: dict = {
        "source": "Alpaca SIP 1Day adjustment=all",
        "requested_start": FETCH_START,
        "requested_end": FETCH_END,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "symbols": {},
        "note": "No credentials are stored in this manifest.",
    }
    for symbol in SYMBOLS:
        path = RAW / f"{symbol}_1d_all.json"
        if path.exists():
            bars = json.loads(path.read_text(encoding="utf-8")).get("bars", [])
            source = "cached"
        else:
            bars = _fetch(symbol, headers)
            source = "downloaded"
            path.write_text(json.dumps({
                "symbol": symbol, "timeframe": "1Day", "feed": "sip",
                "adjustment": "all", "start": FETCH_START, "end": FETCH_END, "bars": bars,
            }), encoding="utf-8")
        frame = _write_csv(symbol, bars)
        dates = pd.to_datetime(frame["date"])
        quality["symbols"][symbol] = {
            "bars": int(len(frame)),
            "first_date": str(dates.iloc[0].date()),
            "last_date": str(dates.iloc[-1].date()),
            "source": source,
        }
        print(f"{symbol:4s} bars={len(frame):5d} {dates.iloc[0].date()}..{dates.iloc[-1].date()} ({source})", flush=True)

    master = set(pd.read_csv(PROCESSED / "SPY_daily.csv", parse_dates=["date"])["date"])
    quality["calendar"] = {
        "master": "SPY_daily.csv",
        "days": len(master),
        "first_date": str(min(master).date()),
        "last_date": str(max(master).date()),
        "gaps": {},
    }
    for symbol in SYMBOLS:
        dates = set(pd.read_csv(PROCESSED / f"{symbol}_daily.csv", parse_dates=["date"])["date"])
        quality["calendar"]["gaps"][symbol] = len(dates ^ master)
    (PROCESSED / "data_quality.json").write_text(json.dumps(quality, indent=2), encoding="utf-8")
    print(f"manifest: {PROCESSED / 'data_quality.json'}")


if __name__ == "__main__":
    main()
