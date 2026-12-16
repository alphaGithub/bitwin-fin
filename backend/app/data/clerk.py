"""Data Clerk: gathers and caches everything the analysts need about one company."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlmodel import Session, delete, select

from app.data import edgar, yf_provider
from app.data.universe import MARKETS, country_for_ticker
from app.models import Company, Financials, PriceSnapshot

log = logging.getLogger(__name__)

FINANCIALS_TTL = timedelta(days=7)


@dataclass
class CompanyData:
    company: Company
    years: list[dict[str, Any]]  # ascending by fiscal_year; values in financial currency
    fx_fin_to_trading: float  # multiply financial-currency per-share amounts by this
    fx_trading_to_usd: float | None
    annual_report_url: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)

    @property
    def hurdle_rate(self) -> float:
        from app.config import settings

        m = MARKETS.get(self.company.country)
        return max(m.hurdle_rate if m else 0.10, settings.min_discount_rate)


def _stale(rows: list[Financials]) -> bool:
    if not rows:
        return True
    newest = max(r.fetched_at for r in rows)
    if newest.tzinfo is None:
        newest = newest.replace(tzinfo=UTC)
    return datetime.now(UTC) - newest > FINANCIALS_TTL


def refresh_company(session: Session, ticker: str, force: bool = False) -> CompanyData:
    ticker = ticker.strip().upper()
    profile = yf_provider.fetch_profile(ticker)
    if not profile.get("price") and not profile.get("market_cap"):
        raise ValueError(f"No market data found for '{ticker}'. Check the symbol and exchange suffix.")

    company = session.get(Company, ticker) or Company(ticker=ticker)
    for k in ("name", "exchange", "sector", "industry", "currency", "financial_currency", "summary",
              "website", "market_cap", "price", "shares_outstanding"):
        setattr(company, k, profile.get(k) if profile.get(k) is not None else getattr(company, k))
    company.country = company.country or country_for_ticker(ticker)
    fx_usd = yf_provider.fx_rate(company.currency, "USD")
    company.market_cap_usd = company.market_cap * fx_usd if company.market_cap and fx_usd else None
    company.updated_at = datetime.now(UTC)
    session.add(company)
    if company.price:
        session.add(PriceSnapshot(ticker=ticker, price=company.price, currency=company.currency))
    session.commit()

    rows = session.exec(select(Financials).where(Financials.ticker == ticker)).all()
    if force or _stale(list(rows)):
        merged: dict[int, tuple[str, dict[str, Any]]] = {}
        for y, rec in edgar.fetch_financials(ticker).items():
            merged[y] = ("edgar", rec)
        for y, rec in yf_provider.fetch_financials(ticker).items():
            # yfinance is preferred for overlapping years; EDGAR fills in gaps and older history.
            base = dict(merged.get(y, ("", {}))[1])
            base.update({k: v for k, v in rec.items() if v is not None})
            merged[y] = ("yfinance", base)
        prices = yf_provider.fetch_year_end_prices(ticker, list(merged))
        for y, (_, rec) in merged.items():
            if y in prices:
                rec["year_end_price"] = prices[y]
        session.exec(delete(Financials).where(Financials.ticker == ticker))
        for y, (src, rec) in sorted(merged.items()):
            session.add(Financials(ticker=ticker, fiscal_year=y, source=src, data=rec))
        session.commit()
        rows = session.exec(select(Financials).where(Financials.ticker == ticker)).all()

    years = [{"fiscal_year": r.fiscal_year, **r.data} for r in sorted(rows, key=lambda r: r.fiscal_year)]
    fx_fin = yf_provider.fx_rate(company.financial_currency or company.currency, company.currency) or 1.0
    session.refresh(company)
    return CompanyData(
        company=company,
        years=years,
        fx_fin_to_trading=fx_fin,
        fx_trading_to_usd=fx_usd,
        annual_report_url=edgar.latest_annual_report_url(ticker),
        extra={"trailing_pe": profile.get("trailing_pe"), "dividend_yield": profile.get("dividend_yield")},
    )
