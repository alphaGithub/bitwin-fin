"""Database tables."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


def now() -> datetime:
    return datetime.now(UTC)


class Company(SQLModel, table=True):
    ticker: str = Field(primary_key=True)  # yfinance symbol, e.g. RELIANCE.NS
    name: str = ""
    country: str = ""  # ISO-ish code from universe.MARKETS, e.g. "IN"
    exchange: str = ""
    sector: str = ""
    industry: str = ""
    currency: str = ""  # trading currency
    financial_currency: str = ""  # reporting currency
    summary: str = ""
    website: str = ""
    market_cap: float | None = None
    market_cap_usd: float | None = None
    price: float | None = None
    shares_outstanding: float | None = None
    updated_at: datetime = Field(default_factory=now)


class Financials(SQLModel, table=True):
    """One normalized fiscal year of statements for a company."""

    id: int | None = Field(default=None, primary_key=True)
    ticker: str = Field(index=True, foreign_key="company.ticker")
    fiscal_year: int = Field(index=True)
    source: str = "yfinance"
    data: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    fetched_at: datetime = Field(default_factory=now)


class PriceSnapshot(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    ticker: str = Field(index=True)
    price: float
    currency: str = ""
    taken_at: datetime = Field(default_factory=now, index=True)


class ResearchRun(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    ticker: str = Field(index=True)
    status: str = "queued"  # queued | running | done | failed
    trigger: str = "manual"  # manual | monitor | scout
    current_step: str = ""
    error: str = ""
    llm_calls: int = 0
    llm_cost_usd: float = 0.0
    started_at: datetime = Field(default_factory=now)
    finished_at: datetime | None = None


class AgentReport(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    run_id: int = Field(index=True, foreign_key="researchrun.id")
    ticker: str = Field(index=True)
    agent: str  # quant | business | moat | management | devils_advocate | committee
    status: str = "done"
    output: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=now)


class Grade(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    run_id: int = Field(index=True, foreign_key="researchrun.id")
    ticker: str = Field(index=True)
    score: float
    letter: str
    decision: str  # BUY | WATCH | AVOID | TOO_HARD
    components: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    gates: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    intrinsic_value: float | None = None  # per share, trading currency
    buy_below: float | None = None
    price_at_grade: float | None = None
    margin_of_safety: float | None = None
    currency: str = ""
    created_at: datetime = Field(default_factory=now, index=True)


class WatchlistItem(SQLModel, table=True):
    ticker: str = Field(primary_key=True)
    notes: str = ""
    target_price: float | None = None  # user override of buy-below
    added_at: datetime = Field(default_factory=now)


class Alert(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    ticker: str = Field(index=True)
    kind: str  # price_below_buy | thesis_risk | grade_change | new_candidate
    severity: str = "info"  # info | warning | critical
    message: str
    data: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    read: bool = False
    created_at: datetime = Field(default_factory=now, index=True)


class ScoutCandidate(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    ticker: str = Field(index=True)
    name: str = ""
    country: str = ""
    sector: str = ""
    source: str = "screen"  # screen | ipo_search
    prescreen_score: float = 0.0
    metrics: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    reason: str = ""
    status: str = "new"  # new | researching | researched | dismissed
    found_at: datetime = Field(default_factory=now, index=True)


class UniverseMember(SQLModel, table=True):
    ticker: str = Field(primary_key=True)
    name: str = ""
    country: str = Field(default="", index=True)
    index_name: str = ""
    updated_at: datetime = Field(default_factory=now)
