"""The 10 largest economies, their exchanges and the seed universe of index constituents.

Constituent lists are scraped from Wikipedia (plus NSE's own Nifty 500 CSV). Every
market also has a small hard-coded seed list, so Scout still works when a page's
layout changes.
"""

from __future__ import annotations

import io
import logging
import re
from collections.abc import Callable
from dataclasses import dataclass, field

import httpx
import pandas as pd

log = logging.getLogger(__name__)

# Wikimedia blocks browser-imitating and library-default User-Agents; it wants a descriptive one.
from app.config import settings

WIKI_HEADERS = {"User-Agent": f"BitwinFin/0.1 (self-hosted stock research tool; {settings.http_contact})"}
# NSE's archive only serves browser-like clients.
BROWSER_HEADERS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"}


@dataclass(frozen=True)
class Market:
    code: str
    name: str
    exchanges: dict[str, str]  # exchange name -> yfinance suffix ("" for US)
    currency: str
    hurdle_rate: float  # nominal local-currency discount rate used in valuation
    seeds: list[str] = field(default_factory=list)


MARKETS: dict[str, Market] = {
    m.code: m
    for m in [
        Market("US", "United States", {"NYSE/NASDAQ": ""}, "USD", 0.09,
               ["KO", "AAPL", "AXP", "BRK-B", "MCO", "V", "MA", "COST", "MSFT", "GOOGL", "OXY", "KHC"]),
        Market("CN", "China", {"Shanghai": ".SS", "Shenzhen": ".SZ", "Hong Kong": ".HK"}, "CNY", 0.10,
               ["600519.SS", "000858.SZ", "000333.SZ", "600036.SS", "0700.HK", "1211.HK", "0388.HK", "2318.HK"]),
        Market("DE", "Germany", {"XETRA": ".DE"}, "EUR", 0.085,
               ["SAP.DE", "SIE.DE", "ALV.DE", "MUV2.DE", "DTE.DE", "BEI.DE", "HEN3.DE", "SY1.DE"]),
        Market("JP", "Japan", {"Tokyo": ".T"}, "JPY", 0.07,
               ["7203.T", "6861.T", "8001.T", "8058.T", "8031.T", "6758.T", "9983.T", "4063.T"]),
        Market("IN", "India", {"NSE": ".NS", "BSE": ".BO"}, "INR", 0.12,
               ["HDFCBANK.NS", "TCS.NS", "INFY.NS", "ASIANPAINT.NS", "HINDUNILVR.NS", "NESTLEIND.NS",
                "PIDILITIND.NS", "BAJFINANCE.NS", "RELIANCE.NS", "ITC.NS"]),
        Market("GB", "United Kingdom", {"LSE": ".L"}, "GBP", 0.09,
               ["ULVR.L", "DGE.L", "RKT.L", "AZN.L", "RELX.L", "LSEG.L", "EXPN.L", "HLMA.L"]),
        Market("FR", "France", {"Euronext Paris": ".PA"}, "EUR", 0.085,
               ["MC.PA", "OR.PA", "RMS.PA", "AI.PA", "SU.PA", "EL.PA", "DSY.PA", "BN.PA"]),
        Market("IT", "Italy", {"Borsa Italiana": ".MI"}, "EUR", 0.09,
               ["RACE.MI", "MONC.MI", "BC.MI", "DIA.MI", "AMP.MI", "PRY.MI", "REC.MI"]),
        Market("CA", "Canada", {"TSX": ".TO"}, "CAD", 0.09,
               ["CSU.TO", "RY.TO", "TD.TO", "CNR.TO", "CP.TO", "ATD.TO", "WCN.TO", "DOL.TO"]),
        Market("BR", "Brazil", {"B3": ".SA"}, "BRL", 0.14,
               ["WEGE3.SA", "ITUB4.SA", "ABEV3.SA", "RENT3.SA", "LREN3.SA", "TOTS3.SA", "RADL3.SA"]),
    ]
}

SUFFIX_TO_COUNTRY = {
    suffix: code for code, m in MARKETS.items() for suffix in m.exchanges.values() if suffix
}


def country_for_ticker(ticker: str) -> str:
    m = re.search(r"(\.[A-Z]{1,2})$", ticker.upper())
    if not m:
        return "US"
    return SUFFIX_TO_COUNTRY.get(m.group(1), "")


# ---------------------------------------------------------------------------
# Ticker normalizers (index page symbol -> yfinance symbol)
# ---------------------------------------------------------------------------

def _clean(sym: str) -> str:
    sym = str(sym).strip().upper()
    sym = re.sub(r"\[.*?\]", "", sym)  # wiki footnotes
    return sym.split()[0] if sym else ""


def _with_suffix(suffix: str, dot_to_dash: bool = True) -> Callable[[str], str]:
    def norm(sym: str) -> str:
        sym = _clean(sym)
        if not sym or sym == "NAN":
            return ""
        existing = re.search(r"(\.[A-Z]{1,2})$", sym)
        if existing and existing.group(1) in SUFFIX_TO_COUNTRY:
            return sym  # already a yfinance symbol (possibly a cross-listing, e.g. AIR.PA in the DAX)
        sym = re.sub(r"^(LON|EPA|BIT|ETR|FWB|TSX|BVMF|NSE|BSE|TYO|HKEX|SEHK):", "", sym)
        if dot_to_dash:
            sym = sym.replace(".", "-")
        return f"{sym}{suffix}"

    return norm


def _us(sym: str) -> str:
    sym = _clean(sym)
    return sym.replace(".", "-") if sym and sym != "NAN" else ""


def _china_a(sym: str) -> str:
    digits = re.sub(r"\D", "", str(sym))
    if len(digits) != 6:
        return ""
    return f"{digits}.SS" if digits[0] in "69" else f"{digits}.SZ"


def _hk(sym: str) -> str:
    digits = re.sub(r"\D", "", str(sym))
    return f"{int(digits):04d}.HK" if digits else ""


def _jp(sym: str) -> str:
    digits = re.sub(r"\D", "", str(sym))
    return f"{digits}.T" if len(digits) == 4 else ""


@dataclass(frozen=True)
class IndexSource:
    country: str
    index_name: str
    url: str
    symbol_cols: tuple[str, ...]
    normalizer: Callable[[str], str]
    name_cols: tuple[str, ...] = ("Company", "Security", "Name", "Constituent", "Company name")
    csv: bool = False
    # For pages that list constituents as text: groups (name, code)
    regex: str | None = None


INDEX_SOURCES: list[IndexSource] = [
    IndexSource("US", "S&P 500", "https://en.wikipedia.org/wiki/List_of_S%26P_500_companies", ("Symbol",), _us),
    IndexSource("US", "S&P 400", "https://en.wikipedia.org/wiki/List_of_S%26P_400_companies", ("Symbol", "Ticker symbol"), _us),
    IndexSource("CN", "CSI 300", "https://en.wikipedia.org/wiki/CSI_300_Index", ("Index", "Code", "Ticker", "Symbol"), _china_a),
    IndexSource("CN", "Hang Seng", "https://en.wikipedia.org/wiki/Hang_Seng_Index", ("Ticker", "Code", "Stock code", "Symbol"), _hk),
    IndexSource("DE", "DAX", "https://en.wikipedia.org/wiki/DAX", ("Ticker", "Symbol"), _with_suffix(".DE", dot_to_dash=False)),
    IndexSource("DE", "MDAX", "https://en.wikipedia.org/wiki/MDAX", ("Ticker", "Symbol"), _with_suffix(".DE", dot_to_dash=False)),
    IndexSource("JP", "Nikkei 225", "https://en.wikipedia.org/wiki/Nikkei_225", ("Code",), _jp,
                regex=r"([A-Z][^()\n]{1,60}?)\s*\(\s*(?:TYO|TSE)\s*:\s*(\d{4})\s*\)"),
    IndexSource("IN", "Nifty 500", "https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv",
                ("Symbol",), _with_suffix(".NS", dot_to_dash=False), name_cols=("Company Name",), csv=True),
    IndexSource("IN", "Nifty 50", "https://en.wikipedia.org/wiki/NIFTY_50", ("Symbol",), _with_suffix(".NS", dot_to_dash=False)),
    IndexSource("GB", "FTSE 100", "https://en.wikipedia.org/wiki/FTSE_100_Index", ("Ticker", "EPIC"), _with_suffix(".L")),
    IndexSource("GB", "FTSE 250", "https://en.wikipedia.org/wiki/FTSE_250_Index", ("Ticker", "EPIC"), _with_suffix(".L")),
    IndexSource("FR", "CAC 40", "https://en.wikipedia.org/wiki/CAC_40", ("Ticker",), _with_suffix(".PA", dot_to_dash=False)),
    IndexSource("IT", "FTSE MIB", "https://en.wikipedia.org/wiki/FTSE_MIB", ("Ticker",), _with_suffix(".MI", dot_to_dash=False)),
    IndexSource("CA", "S&P/TSX 60", "https://en.wikipedia.org/wiki/S%26P/TSX_60", ("Symbol", "Ticker"), _with_suffix(".TO")),
    IndexSource("BR", "Ibovespa", "https://en.wikipedia.org/wiki/List_of_companies_listed_on_B3", ("Ticker", "Symbol", "Code"),
                _with_suffix(".SA", dot_to_dash=False)),
]


def _pick(df: pd.DataFrame, candidates: tuple[str, ...]) -> str | None:
    cols = {str(c).strip().lower(): c for c in df.columns}
    for cand in candidates:
        if cand.lower() in cols:
            return cols[cand.lower()]
    return None


def fetch_index(source: IndexSource, client: httpx.Client) -> list[tuple[str, str]]:
    """Return [(yf_ticker, name)] for one index source. Empty list on failure."""
    try:
        headers = WIKI_HEADERS if "wikipedia.org" in source.url else BROWSER_HEADERS
        resp = client.get(source.url, headers=headers, timeout=30, follow_redirects=True)
        resp.raise_for_status()
        if source.regex:
            text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", resp.text))
            found = [(source.normalizer(code), re.sub(r"^.*\[\s*edit\s*\]\s*", "", " ".join(name.split())))
                     for name, code in re.findall(source.regex, text)]
            return list(dict.fromkeys((t, n) for t, n in found if t))
        tables = (
            [pd.read_csv(io.StringIO(resp.text))]
            if source.csv
            else pd.read_html(io.StringIO(resp.text))
        )
    except Exception as exc:  # noqa: BLE001
        log.warning("universe: %s (%s) failed: %s", source.index_name, source.url, exc)
        return []

    for df in tables:
        if isinstance(df.columns, pd.MultiIndex):
            df.columns = [" ".join(map(str, c)).strip() for c in df.columns]
        sym_col = _pick(df, source.symbol_cols)
        if sym_col is None or len(df) < 10:
            continue
        name_col = _pick(df, source.name_cols)
        out: list[tuple[str, str]] = []
        for _, row in df.iterrows():
            yf_sym = source.normalizer(str(row[sym_col]))
            if yf_sym:
                out.append((yf_sym, str(row[name_col]) if name_col is not None else ""))
        if out:
            return list(dict.fromkeys(out))
    log.warning("universe: %s had no usable table", source.index_name)
    return []


def build_universe(countries: list[str] | None = None) -> dict[str, tuple[str, str, str]]:
    """Return {ticker: (name, country, index_name)} for the requested countries."""
    wanted = set(countries or MARKETS)
    result: dict[str, tuple[str, str, str]] = {}
    with httpx.Client() as client:
        for src in INDEX_SOURCES:
            if src.country not in wanted:
                continue
            for sym, name in fetch_index(src, client):
                result.setdefault(sym, (name, src.country, src.index_name))
    for code in wanted:
        for sym in MARKETS[code].seeds:
            result.setdefault(sym, ("", code, "seed"))
    return result
