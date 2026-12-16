"""SEC EDGAR XBRL 'companyfacts' adapter: extends US companies' history to roughly 10+ years.

Only used when BITWIN_SEC_USER_AGENT is set (SEC requires a descriptive User-Agent
with contact info: https://www.sec.gov/os/accessing-edgar-data).
"""

from __future__ import annotations

import json
import logging
import re
import time
from typing import Any

import httpx

from app.config import settings

log = logging.getLogger(__name__)

TICKER_MAP_URL = "https://www.sec.gov/files/company_tickers.json"
FACTS_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json"
SUBMISSIONS_URL = "https://data.sec.gov/submissions/CIK{cik:010d}.json"

# normalized field -> (us-gaap tags in priority order, sign multiplier)
TAGS: dict[str, tuple[list[str], int]] = {
    "revenue": (["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet",
                 "RevenueFromContractWithCustomerIncludingAssessedTax"], 1),
    "gross_profit": (["GrossProfit"], 1),
    "operating_income": (["OperatingIncomeLoss"], 1),
    "net_income": (["NetIncomeLoss", "NetIncomeLossAvailableToCommonStockholdersBasic"], 1),
    "pretax_income": (["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"], 1),
    "tax_provision": (["IncomeTaxExpenseBenefit"], 1),
    "interest_expense": (["InterestExpense", "InterestExpenseNonoperating"], 1),
    "diluted_eps": (["EarningsPerShareDiluted"], 1),
    "diluted_shares": (["WeightedAverageNumberOfDilutedSharesOutstanding"], 1),
    "total_assets": (["Assets"], 1),
    "total_liabilities": (["Liabilities"], 1),
    "equity": (["StockholdersEquity"], 1),
    "cash": (["CashAndCashEquivalentsAtCarryingValue"], 1),
    "current_assets": (["AssetsCurrent"], 1),
    "current_liabilities": (["LiabilitiesCurrent"], 1),
    "retained_earnings": (["RetainedEarningsAccumulatedDeficit"], 1),
    "ocf": (["NetCashProvidedByUsedInOperatingActivities"], 1),
    "capex": (["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"], -1),
    "d_and_a": (["DepreciationDepletionAndAmortization", "DepreciationAndAmortization", "Depreciation"], 1),
    "dividends_paid": (["PaymentsOfDividends", "PaymentsOfDividendsCommonStock"], -1),
    "buybacks": (["PaymentsForRepurchaseOfCommonStock"], -1),
    "sbc": (["ShareBasedCompensation"], 1),
    "long_term_debt": (["LongTermDebtNoncurrent", "LongTermDebt"], 1),
}

INSTANT_FIELDS = {"total_assets", "total_liabilities", "equity", "cash", "current_assets",
                  "current_liabilities", "retained_earnings", "long_term_debt"}


def enabled() -> bool:
    return bool(settings.sec_user_agent)


def _client() -> httpx.Client:
    return httpx.Client(headers={"User-Agent": settings.sec_user_agent}, timeout=30)


_cik_cache: dict[str, int] = {}


def _cik_for(ticker: str, client: httpx.Client) -> int | None:
    if not _cik_cache:
        cache_file = settings.cache_dir / "sec_company_tickers.json"
        if cache_file.exists() and time.time() - cache_file.stat().st_mtime < 7 * 86400:
            data = json.loads(cache_file.read_text())
        else:
            data = client.get(TICKER_MAP_URL).raise_for_status().json()
            cache_file.write_text(json.dumps(data))
        for row in data.values():
            _cik_cache[row["ticker"].upper().replace(".", "-")] = int(row["cik_str"])
    return _cik_cache.get(ticker.upper())


def _annual_values(units: dict[str, list[dict[str, Any]]], instant: bool) -> dict[int, float]:
    out: dict[int, float] = {}
    for unit_rows in units.values():
        for row in unit_rows:
            frame = row.get("frame", "")
            if row.get("form") not in ("10-K", "10-K/A", "20-F", "40-F"):
                continue
            pattern = r"^CY(\d{4})Q4I$" if instant else r"^CY(\d{4})$"
            m = re.match(pattern, frame)
            if m:
                out[int(m.group(1))] = float(row["val"])
        if out:
            break  # first unit (USD / USD/shares / shares) wins
    return out


def fetch_financials(ticker: str) -> dict[int, dict[str, float]]:
    """{calendar_year: {field: value}} from XBRL facts. Empty when disabled or not found."""
    if not enabled() or "." in ticker:
        return {}
    try:
        with _client() as client:
            cik = _cik_for(ticker, client)
            if cik is None:
                return {}
            facts = client.get(FACTS_URL.format(cik=cik)).raise_for_status().json()
    except Exception as exc:  # noqa: BLE001
        log.warning("edgar %s failed: %s", ticker, exc)
        return {}

    gaap = facts.get("facts", {}).get("us-gaap", {})
    years: dict[int, dict[str, float]] = {}
    for field_name, (tags, sign) in TAGS.items():
        for tag in tags:
            if tag not in gaap:
                continue
            vals = _annual_values(gaap[tag].get("units", {}), field_name in INSTANT_FIELDS)
            if vals:
                for y, v in vals.items():
                    years.setdefault(y, {}).setdefault(field_name, v * sign)
                break
    for rec in years.values():
        if "ocf" in rec and "capex" in rec:
            rec.setdefault("fcf", rec["ocf"] + rec["capex"])
        if "operating_income" in rec:
            rec.setdefault("ebit", rec["operating_income"])
        if "long_term_debt" in rec:
            rec.setdefault("total_debt", rec.pop("long_term_debt"))
    return {y: r for y, r in years.items() if len(r) >= 5}


def latest_annual_report_url(ticker: str) -> str | None:
    if not enabled() or "." in ticker:
        return None
    try:
        with _client() as client:
            cik = _cik_for(ticker, client)
            if cik is None:
                return None
            sub = client.get(SUBMISSIONS_URL.format(cik=cik)).raise_for_status().json()
    except Exception as exc:  # noqa: BLE001
        log.warning("edgar submissions %s failed: %s", ticker, exc)
        return None
    recent = sub.get("filings", {}).get("recent", {})
    for form, acc, doc in zip(recent.get("form", []), recent.get("accessionNumber", []),
                              recent.get("primaryDocument", []), strict=False):
        if form in ("10-K", "20-F"):
            return f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}/{doc}"
    return None
