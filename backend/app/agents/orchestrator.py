"""Runs one company through the firm:

  Data Clerk → Quant Analyst → [Business ∥ Moat ∥ Management] → Devil's Advocate
  → Investment Committee → Grade

Each finished step is stored as an AgentReport. Re-running a failed run with the same id
skips completed steps; the LLM cache makes repeated prompts free.
"""

from __future__ import annotations

import asyncio
import logging
import traceback
from datetime import UTC, datetime
from typing import Any

from sqlmodel import Session, select

from app import grading
from app.agents import brief
from app.agents.roles import ROLES, ask
from app.data import clerk
from app.db import engine
from app.jobs import bus, research_slots
from app.metrics import quality, valuation
from app.models import AgentReport, Alert, Grade, ResearchRun, WatchlistItem

log = logging.getLogger(__name__)

PARALLEL_ANALYSTS = ("business", "moat", "management")


def create_run(ticker: str, trigger: str = "manual") -> int:
    with Session(engine) as s:
        run = ResearchRun(ticker=ticker.strip().upper(), trigger=trigger)
        s.add(run)
        s.commit()
        s.refresh(run)
        return run.id  # type: ignore[return-value]


def _update_run(run_id: int, **fields: Any) -> None:
    with Session(engine) as s:
        run = s.get(ResearchRun, run_id)
        if run is None:
            return
        for k, v in fields.items():
            if k in ("llm_calls", "llm_cost_usd"):
                setattr(run, k, getattr(run, k) + v)
            else:
                setattr(run, k, v)
        s.add(run)
        s.commit()


def _existing(run_id: int) -> dict[str, dict[str, Any]]:
    with Session(engine) as s:
        rows = s.exec(select(AgentReport).where(AgentReport.run_id == run_id, AgentReport.status == "done")).all()
        return {r.agent: r.output for r in rows}


def _save_report(run_id: int, ticker: str, agent: str, output: dict[str, Any], status: str = "done") -> None:
    with Session(engine) as s:
        s.add(AgentReport(run_id=run_id, ticker=ticker, agent=agent, output=output, status=status))
        s.commit()


async def _llm_step(run_id: int, ticker: str, role: str, prompt: str, done: dict[str, dict], fresh: bool) -> dict:
    if role in done:
        await bus.emit(run_id, role, "skipped", note="already completed")
        return done[role]
    await bus.emit(run_id, role, "running", title=ROLES[role].title)
    _update_run(run_id, current_step=role)
    res = await ask(role, prompt, use_cache=not fresh)
    _update_run(run_id, llm_calls=0 if res.cached else 1, llm_cost_usd=res.cost_usd)
    _save_report(run_id, ticker, role, res.data)
    await bus.emit(run_id, role, "done", cached=res.cached, duration_s=round(res.duration_s, 1))
    return res.data


async def run_research(run_id: int, fresh: bool = False) -> None:
    async with research_slots:
        await _run(run_id, fresh)


async def _run(run_id: int, fresh: bool) -> None:
    with Session(engine) as s:
        run = s.get(ResearchRun, run_id)
        if run is None:
            return
        ticker = run.ticker
    _update_run(run_id, status="running", error="", finished_at=None)
    await bus.emit(run_id, "run", "running", ticker=ticker)
    done = _existing(run_id)
    try:
        # 1. Data Clerk (blocking network IO in a worker thread)
        await bus.emit(run_id, "data_clerk", "running", title="Data Clerk")
        _update_run(run_id, current_step="data_clerk")

        def _fetch() -> clerk.CompanyData:
            with Session(engine) as s:
                cd = clerk.refresh_company(s, ticker, force=fresh)
                s.expunge(cd.company)
                return cd

        cd = await asyncio.to_thread(_fetch)
        await bus.emit(run_id, "data_clerk", "done", years=len(cd.years))

        # 2. Quant Analyst (deterministic)
        await bus.emit(run_id, "quant", "running", title="Quant Analyst")
        quant = quality.summarize(cd.years, cd.company.sector, cd.company.industry)
        val = valuation.valuate(quant, cd.company.price, cd.fx_fin_to_trading, cd.hurdle_rate)
        if "quant" not in done:
            _save_report(run_id, ticker, "quant", {"quality": quant, "valuation": val,
                                                   "currency": cd.company.currency,
                                                   "financial_currency": cd.company.financial_currency})
        await bus.emit(run_id, "quant", "done", strength=quant.get("strength_score"),
                       mos=val.get("margin_of_safety"))

        file = brief.company_brief(cd, quant, val)

        # 3. Business, Moat, Management in parallel
        tasks = {
            role: _llm_step(run_id, ticker, role,
                            f"{file}\n\n---\nWrite your {ROLES[role].title} report on {cd.company.name} ({ticker}).",
                            done, fresh)
            for role in PARALLEL_ANALYSTS
        }
        results = dict(zip(tasks, await asyncio.gather(*tasks.values()), strict=True))

        # 4. Devil's Advocate sees everyone's work
        results["devils_advocate"] = await _llm_step(
            run_id, ticker, "devils_advocate",
            f"{file}\n\n---\n# Colleagues' reports\n{brief.reports_section(results)}\n\n---\n"
            f"Now invert: how could owning {cd.company.name} ({ticker}) lose us money permanently?",
            done, fresh)

        # 5. Investment Committee
        provisional = grading.grade(quant=quant, valuation=val, business=results["business"],
                                    moat=results["moat"], management=results["management"],
                                    devils_advocate=results["devils_advocate"])
        committee = await _llm_step(
            run_id, ticker, "committee",
            f"{file}\n\n---\n# Analyst reports\n{brief.reports_section(results)}\n\n---\n"
            f"# Provisional rule-based grade\n{provisional.dict()}\n\n"
            f"Chair the committee on {cd.company.name} ({ticker}) and decide. Prices are in {cd.company.currency}.",
            done, fresh)

        # 6. Final grade
        final = grading.grade(quant=quant, valuation=val, business=results["business"],
                              moat=results["moat"], management=results["management"],
                              devils_advocate=results["devils_advocate"], committee=committee)
        _store_grade(run_id, ticker, final, cd)
        _update_run(run_id, status="done", current_step="", finished_at=datetime.now(UTC))
        await bus.emit(run_id, "grade", "done", letter=final.letter, score=final.score, decision=final.decision)
        await bus.emit(run_id, "run", "done")
    except Exception as exc:  # noqa: BLE001
        log.exception("research run %s failed", run_id)
        _update_run(run_id, status="failed", error=f"{exc}", finished_at=datetime.now(UTC))
        await bus.emit(run_id, "run", "failed", error=str(exc), trace=traceback.format_exc(limit=3))


def _store_grade(run_id: int, ticker: str, g: grading.GradeResult, cd: clerk.CompanyData) -> None:
    with Session(engine) as s:
        prev = s.exec(select(Grade).where(Grade.ticker == ticker).order_by(Grade.created_at.desc())).first()  # type: ignore[attr-defined]
        s.add(Grade(
            run_id=run_id, ticker=ticker, score=g.score, letter=g.letter, decision=g.decision,
            components={**g.components, "quality": g.quality_score}, gates=g.gates,
            intrinsic_value=g.intrinsic_value, buy_below=g.buy_below, price_at_grade=cd.company.price,
            margin_of_safety=g.margin_of_safety, currency=cd.company.currency,
        ))
        if prev and (prev.letter != g.letter or prev.decision != g.decision) and s.get(WatchlistItem, ticker):
            s.add(Alert(ticker=ticker, kind="grade_change", severity="warning",
                        message=f"{ticker}: grade {prev.letter}/{prev.decision} → {g.letter}/{g.decision}",
                        data={"run_id": run_id}))
        s.commit()
