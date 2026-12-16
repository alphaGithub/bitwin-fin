"""Monitor: watches the watchlist for price opportunities and thesis-breaking news."""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlmodel import Session, select

from app.agents import orchestrator
from app.agents.roles import as_json, ask
from app.config import settings
from app.data import yf_provider
from app.db import engine
from app.jobs import spawn
from app.models import AgentReport, Alert, Company, Grade, PriceSnapshot, WatchlistItem

log = logging.getLogger(__name__)

state: dict[str, Any] = {"running": False, "last_run": None, "last_result": None}


def _recent_alert(s: Session, ticker: str, kind: str, days: int) -> bool:
    since = datetime.now(UTC) - timedelta(days=days)
    return s.exec(select(Alert).where(Alert.ticker == ticker, Alert.kind == kind, Alert.created_at >= since)).first() is not None


def _latest(s: Session, model: Any, ticker: str, **filters: Any) -> Any:
    q = select(model).where(model.ticker == ticker)
    for k, v in filters.items():
        q = q.where(getattr(model, k) == v)
    return s.exec(q.order_by(model.created_at.desc())).first()


async def check_ticker(ticker: str, use_llm: bool = True) -> dict[str, Any]:
    result: dict[str, Any] = {"ticker": ticker, "alerts": []}
    profile = await asyncio.to_thread(yf_provider.fetch_profile, ticker)
    price = profile.get("price")

    with Session(engine) as s:
        company = s.get(Company, ticker)
        if company and price:
            company.price = price
            company.updated_at = datetime.now(UTC)
            s.add(company)
            s.add(PriceSnapshot(ticker=ticker, price=price, currency=company.currency))
        item = s.get(WatchlistItem, ticker)
        grade = _latest(s, Grade, ticker)
        committee = _latest(s, AgentReport, ticker, agent="committee")
        buy_below = (item.target_price if item and item.target_price else None) or (grade.buy_below if grade else None)

        if price and buy_below and price <= buy_below and not _recent_alert(s, ticker, "price_below_buy", 7):
            msg = f"{ticker} at {price:,.2f} is below the buy-below price {buy_below:,.2f}"
            if grade:
                msg += f" (grade {grade.letter}, {grade.decision})"
            s.add(Alert(ticker=ticker, kind="price_below_buy", severity="critical", message=msg,
                        data={"price": price, "buy_below": buy_below}))
            result["alerts"].append(msg)
        if grade:
            age = datetime.now(UTC) - grade.created_at.replace(tzinfo=grade.created_at.tzinfo or UTC)
            if age > timedelta(days=120) and not _recent_alert(s, ticker, "stale_research", 30):
                s.add(Alert(ticker=ticker, kind="stale_research", severity="info",
                            message=f"{ticker}: research is {age.days} days old; consider a refresh"))
        s.commit()
        thesis = committee.output if committee else None

    if not (use_llm and thesis):
        return result
    news = await asyncio.to_thread(yf_provider.fetch_news, ticker)
    if not news:
        return result
    prompt = (
        f"# Company: {ticker}\n## Our thesis\n{thesis.get('thesis', '')}\n\n"
        f"## Thesis breakers to watch\n" + "\n".join(f"- {b}" for b in thesis.get("thesis_breakers", []))
        + f"\n\n## Recent news\n{as_json(news)}\n\nIs anything material to long-term business value?"
    )
    try:
        res = await ask("monitor", prompt)  # identical news → cache hit, so no quota spent
    except Exception as exc:  # noqa: BLE001
        log.warning("monitor LLM failed for %s: %s", ticker, exc)
        return result
    verdict = res.data
    result["news_verdict"] = verdict
    if verdict.get("material"):
        with Session(engine) as s:
            if not _recent_alert(s, ticker, "thesis_risk", 3):
                worst = max((e.get("severity", "info") for e in verdict.get("events", [])),
                            key=["info", "warning", "critical"].index, default="warning")
                s.add(Alert(ticker=ticker, kind="thesis_risk", severity=worst,
                            message=f"{ticker}: {verdict.get('summary', 'material news')}", data=verdict))
                s.commit()
                result["alerts"].append(verdict.get("summary"))
                if settings.monitor_auto_research:
                    run_id = orchestrator.create_run(ticker, trigger="monitor")
                    spawn(orchestrator.run_research(run_id), name=f"research-{ticker}")
    return result


async def run_monitor(use_llm: bool = True) -> dict[str, Any]:
    if state["running"]:
        return {"status": "already running"}
    state["running"] = True
    try:
        with Session(engine) as s:
            tickers = [w.ticker for w in s.exec(select(WatchlistItem)).all()]
        results = []
        for t in tickers:
            try:
                results.append(await check_ticker(t, use_llm=use_llm))
            except Exception as exc:  # noqa: BLE001
                log.warning("monitor %s failed: %s", t, exc)
                results.append({"ticker": t, "error": str(exc)})
        state["last_result"] = {"checked": len(tickers),
                                "alerts": sum(len(r.get("alerts", [])) for r in results)}
        return {"status": "ok", "results": results}
    finally:
        state["running"] = False
        state["last_run"] = datetime.now(UTC).isoformat()
