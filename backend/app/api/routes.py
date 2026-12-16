from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlmodel import Session, col, func, select
from sse_starlette.sse import EventSourceResponse

from app import scheduler
from app.agents import monitor, orchestrator, scout
from app.agents.roles import ROLES
from app.config import settings
from app.data import clerk, yf_provider
from app.data.universe import MARKETS, country_for_ticker
from app.db import get_session
from app.jobs import bus, spawn
from app.models import (AgentReport, Alert, Company, Financials, Grade, ResearchRun, ScoutCandidate,
                        UniverseMember, WatchlistItem)

router = APIRouter(prefix="/api")


def _norm(ticker: str) -> str:
    return ticker.strip().upper()


def _latest_grade(s: Session, ticker: str) -> Grade | None:
    return s.exec(select(Grade).where(Grade.ticker == ticker).order_by(col(Grade.created_at).desc())).first()


# ---------------------------------------------------------------- meta ----

@router.get("/meta")
def meta(s: Session = Depends(get_session)) -> dict[str, Any]:
    llm_calls = s.exec(select(func.sum(ResearchRun.llm_calls))).one() or 0
    return {
        "markets": [{"code": m.code, "name": m.name, "exchanges": m.exchanges, "currency": m.currency,
                     "hurdle_rate": m.hurdle_rate} for m in MARKETS.values()],
        "analysts": [{"key": r.key, "title": r.title, "model": r.model, "tools": list(r.tools)} for r in ROLES.values()],
        "settings": {
            "required_margin_of_safety": settings.required_margin_of_safety,
            "llm_concurrency": settings.llm_concurrency,
            "monitor_auto_research": settings.monitor_auto_research,
            "scout_batch_per_market": settings.scout_batch_per_market,
            "sec_edgar_enabled": bool(settings.sec_user_agent),
        },
        "schedule": scheduler.jobs_info(),
        "llm_calls_total": llm_calls,
        "monitor": monitor.state,
        "scout": scout.state,
    }


# ----------------------------------------------------------- watchlist ----

class WatchlistIn(BaseModel):
    ticker: str
    notes: str = ""
    target_price: float | None = None


def _row(s: Session, ticker: str, item: WatchlistItem | None = None) -> dict[str, Any]:
    c = s.get(Company, ticker)
    g = _latest_grade(s, ticker)
    run = s.exec(select(ResearchRun).where(ResearchRun.ticker == ticker)
                 .order_by(col(ResearchRun.started_at).desc())).first()
    price = c.price if c else None
    buy_below = (item.target_price if item and item.target_price else None) or (g.buy_below if g else None)
    return {
        "ticker": ticker,
        "name": c.name if c else "",
        "country": c.country if c else country_for_ticker(ticker),
        "sector": c.sector if c else "",
        "currency": c.currency if c else "",
        "price": price,
        "market_cap_usd": c.market_cap_usd if c else None,
        "notes": item.notes if item else "",
        "target_price": item.target_price if item else None,
        "added_at": item.added_at if item else None,
        "grade": g.model_dump() if g else None,
        "buy_below": buy_below,
        "intrinsic_value": g.intrinsic_value if g else None,
        "live_margin_of_safety": (1 - price / g.intrinsic_value) if (g and g.intrinsic_value and price) else None,
        "last_run": {"id": run.id, "status": run.status, "current_step": run.current_step,
                     "started_at": run.started_at} if run else None,
        "in_watchlist": item is not None,
    }


@router.get("/watchlist")
def list_watchlist(s: Session = Depends(get_session)) -> list[dict[str, Any]]:
    return [_row(s, w.ticker, w) for w in s.exec(select(WatchlistItem).order_by(col(WatchlistItem.added_at))).all()]


@router.post("/watchlist")
async def add_watchlist(body: WatchlistIn, research: bool = False, s: Session = Depends(get_session)) -> dict[str, Any]:
    ticker = _norm(body.ticker)
    item = s.get(WatchlistItem, ticker) or WatchlistItem(ticker=ticker)
    item.notes, item.target_price = body.notes or item.notes, body.target_price
    s.add(item)
    s.commit()
    if not s.get(Company, ticker):
        def _fetch() -> None:
            from app.db import engine
            with Session(engine) as s2:
                clerk.refresh_company(s2, ticker)
        try:
            await asyncio.to_thread(_fetch)
        except ValueError as exc:
            s.delete(item)
            s.commit()
            raise HTTPException(404, str(exc)) from exc
    run_id = None
    if research:
        run_id = orchestrator.create_run(ticker)
        spawn(orchestrator.run_research(run_id), name=f"research-{ticker}")
    return {**_row(s, ticker, item), "started_run_id": run_id}


@router.patch("/watchlist/{ticker}")
def update_watchlist(ticker: str, body: WatchlistIn, s: Session = Depends(get_session)) -> dict[str, Any]:
    item = s.get(WatchlistItem, _norm(ticker))
    if not item:
        raise HTTPException(404, "not in watchlist")
    item.notes, item.target_price = body.notes, body.target_price
    s.add(item)
    s.commit()
    return _row(s, item.ticker, item)


@router.delete("/watchlist/{ticker}")
def remove_watchlist(ticker: str, s: Session = Depends(get_session)) -> dict[str, str]:
    item = s.get(WatchlistItem, _norm(ticker))
    if item:
        s.delete(item)
        s.commit()
    return {"status": "removed"}


# ------------------------------------------------------------ companies ----

@router.get("/search")
def search(q: str = Query(min_length=1), s: Session = Depends(get_session)) -> list[dict[str, Any]]:
    like = f"%{q.upper()}%"
    out: dict[str, dict[str, Any]] = {}
    for c in s.exec(select(Company).where(col(Company.ticker).like(like) | col(Company.name).ilike(f"%{q}%")).limit(10)).all():
        out[c.ticker] = {"ticker": c.ticker, "name": c.name, "country": c.country, "source": "known"}
    for m in s.exec(select(UniverseMember).where(col(UniverseMember.ticker).like(like) | col(UniverseMember.name).ilike(f"%{q}%")).limit(15)).all():
        out.setdefault(m.ticker, {"ticker": m.ticker, "name": m.name, "country": m.country, "source": m.index_name})
    return list(out.values())[:20]


@router.get("/companies/{ticker}")
def company(ticker: str, s: Session = Depends(get_session)) -> dict[str, Any]:
    ticker = _norm(ticker)
    c = s.get(Company, ticker)
    if not c:
        raise HTTPException(404, "unknown company; add it to the watchlist or start research first")
    fin = s.exec(select(Financials).where(Financials.ticker == ticker).order_by(col(Financials.fiscal_year))).all()
    return {**_row(s, ticker, s.get(WatchlistItem, ticker)), "company": c.model_dump(),
            "financials": [{"fiscal_year": f.fiscal_year, "source": f.source, **f.data} for f in fin]}


@router.get("/companies/{ticker}/quant")
async def company_quant(ticker: str) -> dict[str, Any]:
    """Quant Analyst only: Buffett metrics and DCF on demand. No LLM, free."""
    from app.db import engine
    from app.metrics import quality, valuation

    def _compute() -> dict[str, Any]:
        with Session(engine) as s2:
            cd = clerk.refresh_company(s2, _norm(ticker))
            q = quality.summarize(cd.years, cd.company.sector, cd.company.industry)
            v = valuation.valuate(q, cd.company.price, cd.fx_fin_to_trading, cd.hurdle_rate)
            return {"quality": q, "valuation": v, "currency": cd.company.currency,
                    "financial_currency": cd.company.financial_currency}
    try:
        return await asyncio.to_thread(_compute)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc


@router.get("/companies/{ticker}/prices")
async def prices(ticker: str, period: str = "10y", interval: str = "1wk") -> list[dict[str, Any]]:
    return await asyncio.to_thread(yf_provider.fetch_price_history, _norm(ticker), period, interval)


# ------------------------------------------------------------- research ----

@router.post("/research/{ticker}")
async def start_research(ticker: str, fresh: bool = False) -> dict[str, Any]:
    run_id = orchestrator.create_run(_norm(ticker))
    spawn(orchestrator.run_research(run_id, fresh=fresh), name=f"research-{ticker}")
    return {"run_id": run_id}


@router.post("/runs/{run_id}/retry")
async def retry_run(run_id: int, s: Session = Depends(get_session)) -> dict[str, Any]:
    run = s.get(ResearchRun, run_id)
    if not run:
        raise HTTPException(404, "run not found")
    if run.status == "running":
        raise HTTPException(409, "run is still running")
    spawn(orchestrator.run_research(run_id), name=f"research-retry-{run_id}")
    return {"run_id": run_id}


@router.get("/runs")
def list_runs(limit: int = 50, s: Session = Depends(get_session)) -> list[dict[str, Any]]:
    runs = s.exec(select(ResearchRun).order_by(col(ResearchRun.started_at).desc()).limit(limit)).all()
    return [r.model_dump() for r in runs]


@router.get("/runs/{run_id}")
def get_run(run_id: int, s: Session = Depends(get_session)) -> dict[str, Any]:
    run = s.get(ResearchRun, run_id)
    if not run:
        raise HTTPException(404, "run not found")
    reports = s.exec(select(AgentReport).where(AgentReport.run_id == run_id)).all()
    return {**run.model_dump(), "events": bus.history(run_id), "agents_done": [r.agent for r in reports]}


@router.get("/runs/{run_id}/events")
async def run_events(run_id: int) -> EventSourceResponse:
    async def gen():
        async for ev in bus.subscribe(run_id):
            yield {"event": "progress", "data": json.dumps(ev, default=str)}
    return EventSourceResponse(gen())


@router.get("/reports/{ticker}")
def report(ticker: str, run_id: int | None = None, s: Session = Depends(get_session)) -> dict[str, Any]:
    ticker = _norm(ticker)
    grades = s.exec(select(Grade).where(Grade.ticker == ticker).order_by(col(Grade.created_at).desc())).all()
    if run_id is None:
        if grades:
            run_id = grades[0].run_id
        else:
            last = s.exec(select(ResearchRun).where(ResearchRun.ticker == ticker)
                          .order_by(col(ResearchRun.started_at).desc())).first()
            run_id = last.id if last else None
    if run_id is None:
        raise HTTPException(404, "no research for this ticker yet")
    reports = s.exec(select(AgentReport).where(AgentReport.run_id == run_id)).all()
    grade = next((g for g in grades if g.run_id == run_id), None)
    return {
        "ticker": ticker,
        "run": s.get(ResearchRun, run_id).model_dump(),  # type: ignore[union-attr]
        "grade": grade.model_dump() if grade else None,
        "reports": {r.agent: r.output for r in reports},
        "grade_history": [{"run_id": g.run_id, "letter": g.letter, "score": g.score, "decision": g.decision,
                           "created_at": g.created_at, "intrinsic_value": g.intrinsic_value,
                           "price": g.price_at_grade} for g in reversed(grades)],
    }


@router.get("/grades")
def latest_grades(s: Session = Depends(get_session)) -> list[dict[str, Any]]:
    """Most recent grade per researched company (the firm's coverage list)."""
    sub = select(Grade.ticker, func.max(Grade.id).label("mid")).group_by(Grade.ticker).subquery()
    rows = s.exec(select(Grade).join(sub, Grade.id == sub.c.mid).order_by(col(Grade.score).desc())).all()
    out = []
    for g in rows:
        c = s.get(Company, g.ticker)
        out.append({**g.model_dump(), "name": c.name if c else "", "country": c.country if c else "",
                    "sector": c.sector if c else "", "price": c.price if c else None,
                    "in_watchlist": s.get(WatchlistItem, g.ticker) is not None})
    return out


# ---------------------------------------------------------------- scout ----

class ScoutIn(BaseModel):
    countries: list[str] | None = None
    include_ipos: bool = False
    batch: int | None = None


@router.post("/scout/run")
async def scout_run(body: ScoutIn) -> dict[str, Any]:
    if scout.state["running"]:
        raise HTTPException(409, "scout already running")
    spawn(scout.run_scout(body.countries, body.include_ipos, body.batch), name="scout")
    return {"status": "started"}


@router.get("/scout/status")
def scout_status() -> dict[str, Any]:
    return scout.state


@router.get("/scout/candidates")
def scout_candidates(country: str | None = None, status: str | None = None,
                     s: Session = Depends(get_session)) -> list[dict[str, Any]]:
    q = select(ScoutCandidate)
    if country:
        q = q.where(ScoutCandidate.country == country)
    if status:
        q = q.where(ScoutCandidate.status == status)
    rows = s.exec(q.order_by(col(ScoutCandidate.prescreen_score).desc())).all()
    out = []
    for r in rows:
        g = _latest_grade(s, r.ticker)
        out.append({**r.model_dump(), "grade": g.model_dump() if g else None,
                    "in_watchlist": s.get(WatchlistItem, r.ticker) is not None})
    return out


@router.post("/scout/candidates/{cand_id}/dismiss")
def dismiss_candidate(cand_id: int, s: Session = Depends(get_session)) -> dict[str, str]:
    c = s.get(ScoutCandidate, cand_id)
    if not c:
        raise HTTPException(404)
    c.status = "dismissed"
    s.add(c)
    s.commit()
    return {"status": "dismissed"}


@router.get("/universe/stats")
def universe_stats(s: Session = Depends(get_session)) -> list[dict[str, Any]]:
    rows = s.exec(select(UniverseMember.country, func.count()).group_by(UniverseMember.country)).all()
    counts = dict(rows)
    return [{"country": code, "name": m.name, "members": counts.get(code, 0)} for code, m in MARKETS.items()]


# --------------------------------------------------------------- monitor ----

@router.post("/monitor/run")
async def monitor_run(use_llm: bool = True) -> dict[str, str]:
    if monitor.state["running"]:
        raise HTTPException(409, "monitor already running")
    spawn(monitor.run_monitor(use_llm=use_llm), name="monitor")
    return {"status": "started"}


@router.get("/alerts")
def alerts(unread: bool = False, limit: int = 100, s: Session = Depends(get_session)) -> list[Alert]:
    q = select(Alert)
    if unread:
        q = q.where(Alert.read == False)  # noqa: E712
    return list(s.exec(q.order_by(col(Alert.created_at).desc()).limit(limit)).all())


@router.post("/alerts/read")
def mark_alerts_read(ids: list[int] | None = None, s: Session = Depends(get_session)) -> dict[str, int]:
    q = select(Alert).where(Alert.read == False)  # noqa: E712
    if ids:
        q = q.where(col(Alert.id).in_(ids))
    n = 0
    for a in s.exec(q).all():
        a.read = True
        s.add(a)
        n += 1
    s.commit()
    return {"marked": n}


@router.get("/health")
def health() -> dict[str, Any]:
    return {"ok": True, "time": datetime.now(UTC).isoformat()}
