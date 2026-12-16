"""End-to-end research pipeline and API with the data provider and LLM mocked."""

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.agents import orchestrator
from app.agents.roles import ROLES
from app.data import clerk
from app.db import engine, init_db
from app.llm.claude_cli import LLMResult
from app.models import AgentReport, Company, Grade
from tests.conftest import make_year

FAKE = {
    "business": {"summary_md": "Sells syrup.", "how_it_makes_money": "", "segments": [], "revenue_drivers": [],
                 "industry_structure": "", "predictability": "high", "understandability_score": 90,
                 "too_hard": False, "too_hard_reason": "", "key_questions": [], "sources": []},
    "moat": {"moat_type": "brand", "moat_sources": [], "trend": "stable", "durability_years": 20, "threats": [],
             "ten_billion_test": "", "moat_score": 85, "summary_md": "", "sources": []},
    "management": {"leaders": [], "insider_ownership": "", "capital_allocation_record": "", "candor_assessment": "",
                   "incentives": "", "governance_issues": [], "integrity_concern": False,
                   "integrity_concern_detail": "", "management_score": 75, "summary_md": "", "sources": []},
    "devils_advocate": {"failure_modes": [], "accounting_smells": [], "country_risks": [], "bias_warnings": [],
                        "financial_strength_adjustment": -5, "fatal_flaw": False, "fatal_flaw_detail": "",
                        "summary_md": "", "sources": []},
    "committee": {"decision": "BUY", "conviction": "high", "thesis": "Great brand.", "buy_below_price": None,
                  "valuation_assumptions": "", "key_strengths": [], "key_risks": [],
                  "thesis_breakers": ["Volume declines 3 years running"], "memo_md": "# Memo"},
}


def _fake_refresh(session, ticker, force=False):
    c = session.get(Company, ticker) or Company(ticker=ticker, name="Test Co", country="US", currency="USD",
                                                 financial_currency="USD", sector="Consumer Defensive", price=20.0)
    session.add(c)
    session.commit()
    session.refresh(c)
    years = [make_year(2015 + i, scale=1.08 ** i) for i in range(10)]
    return clerk.CompanyData(company=c, years=years, fx_fin_to_trading=1.0, fx_trading_to_usd=1.0)


async def test_full_pipeline(monkeypatch):
    init_db()
    prompts = {}

    async def fake_ask(role, prompt, use_cache=True):
        assert role in ROLES
        prompts[role] = prompt
        return LLMResult(data=FAKE[role], cost_usd=0.01)

    monkeypatch.setattr(clerk, "refresh_company", _fake_refresh)
    monkeypatch.setattr(orchestrator, "ask", fake_ask)

    run_id = orchestrator.create_run("TEST")
    await orchestrator.run_research(run_id)

    with Session(engine) as s:
        agents = {r.agent for r in s.exec(select(AgentReport).where(AgentReport.run_id == run_id)).all()}
        grade = s.exec(select(Grade).where(Grade.run_id == run_id)).one()
    assert agents == {"quant", "business", "moat", "management", "devils_advocate", "committee"}
    assert grade.decision in ("BUY", "WATCH") and grade.letter[0] in "AB"
    assert "Colleagues' reports" in prompts["devils_advocate"]
    assert "Provisional rule-based grade" in prompts["committee"]
    assert "Research file: Test Co" in prompts["business"]

    # API surface over the stored run
    from app.main import app
    with TestClient(app) as client:
        r = client.get("/api/reports/TEST").json()
        assert r["grade"]["letter"] == grade.letter and "committee" in r["reports"]
        assert client.get("/api/grades").json()[0]["ticker"] == "TEST"
        assert client.get(f"/api/runs/{run_id}").json()["status"] == "done"
        assert len(client.get("/api/meta").json()["markets"]) == 10


async def test_failed_run_resumes(monkeypatch):
    init_db()
    calls = {"n": 0}

    async def flaky_ask(role, prompt, use_cache=True):
        calls["n"] += 1
        if role == "committee" and calls["n"] < 6:
            raise RuntimeError("quota")
        return LLMResult(data=FAKE[role])

    monkeypatch.setattr(clerk, "refresh_company", _fake_refresh)
    monkeypatch.setattr(orchestrator, "ask", flaky_ask)
    run_id = orchestrator.create_run("TEST2")
    await orchestrator.run_research(run_id)
    from app.models import ResearchRun
    with Session(engine) as s:
        assert s.get(ResearchRun, run_id).status == "failed"
    await orchestrator.run_research(run_id)  # retry: 4 analysts skipped, only committee re-asked
    with Session(engine) as s:
        assert s.get(ResearchRun, run_id).status == "done"
    assert calls["n"] == 6
