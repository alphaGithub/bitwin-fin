"""yfinance adapter: company profile, normalized annual statements, prices and FX."""

from __future__ import annotations

import logging
import math
from functools import lru_cache
from typing import Any

import pandas as pd
import yfinance as yf

log = logging.getLogger(__name__)

# normalized field -> (statement, [yfinance row names in priority order])
FIELD_MAP: dict[str, tuple[str, list[str]]] = {
    "revenue": ("income", ["Total Revenue", "Operating Revenue"]),
    "gross_profit": ("income", ["Gross Profit"]),
    "operating_income": ("income", ["Operating Income", "Total Operating Income As Reported"]),
    "ebit": ("income", ["EBIT"]),
    "net_income": ("income", ["Net Income Common Stockholders", "Net Income"]),
    "pretax_income": ("income", ["Pretax Income"]),
    "tax_provision": ("income", ["Tax Provision"]),
    "interest_expense": ("income", ["Interest Expense", "Interest Expense Non Operating"]),
    "diluted_eps": ("income", ["Diluted EPS"]),
    "diluted_shares": ("income", ["Diluted Average Shares"]),
    "total_assets": ("balance", ["Total Assets"]),
    "total_liabilities": ("balance", ["Total Liabilities Net Minority Interest"]),
    "equity": ("balance", ["Stockholders Equity", "Common Stock Equity"]),
    "total_debt": ("balance", ["Total Debt"]),
    "cash": ("balance", ["Cash Cash Equivalents And Short Term Investments", "Cash And Cash Equivalents"]),
    "current_assets": ("balance", ["Current Assets"]),
    "current_liabilities": ("balance", ["Current Liabilities"]),
    "retained_earnings": ("balance", ["Retained Earnings"]),
    "invested_capital": ("balance", ["Invested Capital"]),
    "goodwill_intangibles": ("balance", ["Goodwill And Other Intangible Assets"]),
    "shares": ("balance", ["Ordinary Shares Number", "Share Issued"]),
    "ocf": ("cashflow", ["Operating Cash Flow"]),
    "capex": ("cashflow", ["Capital Expenditure"]),
    "fcf": ("cashflow", ["Free Cash Flow"]),
    "d_and_a": ("cashflow", ["Depreciation And Amortization", "Depreciation Amortization Depletion"]),
    "dividends_paid": ("cashflow", ["Cash Dividends Paid", "Common Stock Dividend Paid"]),
    "buybacks": ("cashflow", ["Repurchase Of Capital Stock", "Common Stock Payments"]),
    "sbc": ("cashflow", ["Stock Based Compensation"]),
}


def _num(v: Any) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def _statements(t: yf.Ticker) -> dict[str, pd.DataFrame]:
    out = {}
    for key, attr in (("income", "income_stmt"), ("balance", "balance_sheet"), ("cashflow", "cashflow")):
        try:
            df = getattr(t, attr)
            out[key] = df if isinstance(df, pd.DataFrame) else pd.DataFrame()
        except Exception as exc:  # noqa: BLE001
            log.warning("yfinance %s %s failed: %s", t.ticker, attr, exc)
            out[key] = pd.DataFrame()
    return out


def normalize_statements(stmts: dict[str, pd.DataFrame]) -> dict[int, dict[str, float | None]]:
    """Merge the three statements into {fiscal_year: {field: value}}."""
    years: dict[int, dict[str, float | None]] = {}
    for field_name, (stmt_key, rows) in FIELD_MAP.items():
        df = stmts.get(stmt_key)
        if df is None or df.empty:
            continue
        for col in df.columns:
            year = pd.Timestamp(col).year
            rec = years.setdefault(year, {"period_end": pd.Timestamp(col).strftime("%Y-%m-%d")})
            if rec.get(field_name) is not None:
                continue
            for row in rows:
                if row in df.index:
                    val = _num(df.at[row, col])
                    if val is not None:
                        rec[field_name] = val
                        break
    # Fill derivable gaps
    for rec in years.values():
        if rec.get("fcf") is None and rec.get("ocf") is not None and rec.get("capex") is not None:
            rec["fcf"] = rec["ocf"] + rec["capex"]
        if rec.get("ebit") is None and rec.get("operating_income") is not None:
            rec["ebit"] = rec["operating_income"]
    # Drop years that are basically empty (yfinance sometimes returns a stub column)
    return {y: r for y, r in years.items() if sum(v is not None for k, v in r.items() if k != "period_end") >= 5}


def fetch_profile(ticker: str) -> dict[str, Any]:
    t = yf.Ticker(ticker)
    info: dict[str, Any] = {}
    try:
        info = t.info or {}
    except Exception as exc:  # noqa: BLE001
        log.warning("yfinance info %s failed: %s", ticker, exc)
    price = _num(info.get("currentPrice")) or _num(info.get("regularMarketPrice"))
    if price is None:
        try:
            price = _num(t.fast_info.get("lastPrice"))
        except Exception:  # noqa: BLE001
            price = None
    return {
        "name": info.get("longName") or info.get("shortName") or ticker,
        "exchange": info.get("exchange") or "",
        "sector": info.get("sector") or "",
        "industry": info.get("industry") or "",
        "currency": info.get("currency") or "",
        "financial_currency": info.get("financialCurrency") or info.get("currency") or "",
        "summary": info.get("longBusinessSummary") or "",
        "website": info.get("website") or "",
        "market_cap": _num(info.get("marketCap")),
        "price": price,
        "shares_outstanding": _num(info.get("sharesOutstanding")),
        "country_name": info.get("country") or "",
        "trailing_pe": _num(info.get("trailingPE")),
        "dividend_yield": _num(info.get("dividendYield")),
    }


def fetch_financials(ticker: str) -> dict[int, dict[str, float | None]]:
    return normalize_statements(_statements(yf.Ticker(ticker)))


def fetch_year_end_prices(ticker: str, years: list[int]) -> dict[int, float]:
    """Closing price on/just before Dec 31 of each year (for the retained-earnings test)."""
    if not years:
        return {}
    try:
        hist = yf.Ticker(ticker).history(start=f"{min(years)}-01-01", interval="1mo", auto_adjust=False)
    except Exception as exc:  # noqa: BLE001
        log.warning("yfinance history %s failed: %s", ticker, exc)
        return {}
    if hist.empty:
        return {}
    out: dict[int, float] = {}
    for y in years:
        sub = hist[hist.index.year == y]
        if not sub.empty:
            out[y] = float(sub["Close"].iloc[-1])
    return out


def fetch_price_history(ticker: str, period: str = "10y", interval: str = "1wk") -> list[dict[str, Any]]:
    try:
        hist = yf.Ticker(ticker).history(period=period, interval=interval)
    except Exception as exc:  # noqa: BLE001
        log.warning("yfinance history %s failed: %s", ticker, exc)
        return []
    return [
        {"date": idx.strftime("%Y-%m-%d"), "close": round(float(row["Close"]), 4)}
        for idx, row in hist.iterrows()
        if not math.isnan(row["Close"])
    ]


def fetch_news(ticker: str, limit: int = 15) -> list[dict[str, str]]:
    try:
        items = yf.Ticker(ticker).news or []
    except Exception:  # noqa: BLE001
        return []
    out = []
    for it in items[:limit]:
        c = it.get("content", it)
        out.append({
            "title": c.get("title", ""),
            "summary": c.get("summary", "") or c.get("description", ""),
            "published": c.get("pubDate", "") or str(c.get("providerPublishTime", "")),
            "url": (c.get("canonicalUrl") or {}).get("url", "") if isinstance(c.get("canonicalUrl"), dict) else c.get("link", ""),
        })
    return out


# ---------------------------------------------------------------------------
# Currency
# ---------------------------------------------------------------------------

def _base_ccy(ccy: str) -> tuple[str, float]:
    """LSE quotes in pence ("GBp"/"GBX"); ZAc etc. Return (ISO code, multiplier to ISO units)."""
    if ccy in ("GBp", "GBX"):
        return "GBP", 0.01
    if ccy == "ILA":
        return "ILS", 0.01
    if ccy == "ZAc":
        return "ZAR", 0.01
    return ccy.upper(), 1.0


@lru_cache(maxsize=256)
def _fx_pair(src: str, dst: str) -> float | None:
    if src == dst:
        return 1.0
    try:
        hist = yf.Ticker(f"{src}{dst}=X").history(period="5d")
        if not hist.empty:
            return float(hist["Close"].iloc[-1])
    except Exception as exc:  # noqa: BLE001
        log.warning("fx %s->%s failed: %s", src, dst, exc)
    return None


def fx_rate(src: str, dst: str) -> float | None:
    """Multiply an amount in `src` by this to get `dst`. Handles minor units (GBp)."""
    if not src or not dst:
        return None
    s, sm = _base_ccy(src)
    d, dm = _base_ccy(dst)
    pair = _fx_pair(s, d)
    return None if pair is None else pair * sm / dm
