"""Frozen V6 universe, endpoints, and safety limits."""
from __future__ import annotations

SYMBOLS = ("SPY", "QQQ", "TLT", "GLD", "DBC", "UUP", "SHY", "IEF", "HYG")
CTA_PILLARS = ("SPY", "QQQ", "TLT", "GLD", "DBC", "UUP")
VOL_EQ = ("SPY", "QQQ")
CASH_PROXY = "SHY"

PAPER_BASE_URL = "https://paper-api.alpaca.markets"
DATA_BASE_URL = "https://data.alpaca.markets/v2/stocks/bars"
LOOKBACK_DAYS = 260
SLEEP_BETWEEN_REQUESTS = 0.25

MAX_TOTAL_WEIGHT = 1.001
MAX_SINGLE_ETF_WEIGHT = 0.50
MAX_ORDER_FRACTION = 0.40
COLLAR = 0.0015
