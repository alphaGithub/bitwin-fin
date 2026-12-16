"""Scout: finds candidates worth a full research run.

1. Refreshes each market's index constituents (weekly).
2. Quant-screens a rotating batch of the least recently screened tickers.
3. Optionally asks the Scout LLM (with web search) for new listings and IPOs.
"""

from __future__ import annotations

import asyncio
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlmodel import Session, select

from app.agents.roles import ask
from app.config import settings
from app.data import clerk
from app.data.universe import MARKETS, build_universe
from app.db import engine
from app.metrics import quality
from app.models import Alert, Company, ScoutCandidate, UniverseMember

log = logging.getLogger(__name__)

state: dict[str, Any] = {"running": False, "progress": "", "last_run": None, "last_result": None}

UNIVERSE_TTL = timedelta(days=7)


def passes_screen(q: dict[str, Any]) -> tuple[bool, str]:
    n = q.get("years_of_data", 0)
    if n < 3:
        return False, "too little history"
    if q.get("loss_years", 0) > 0:
        return False, "has loss years"
    if q.get("years_roe_above_15", 0) < max(3, round(0.6 * n)):
        return False, "ROE not consistently ≥15%"
    nd = q.get("latest_net_debt_to_owner_earnings")
    if nd is not None and nd > 3:
        return False, "too much debt"
    if q.get("strength_score", 0) < 60:
        return False, "strength score < 60"
    return True, (f"ROE ≥15% in {q['years_roe_above_15']}/{n} yrs, avg ROE {q.get('avg_roe') or 0:.0%}, "
                  f"strength {q['strength_score']}")


def refresh_universe(countries: list[str], force: bool = False) -> int:
    with Session(engine) as s:
        stale = []
        for c in countries:
            members = s.exec(select(UniverseMember).where(UniverseMember.country == c)).all()
            newest = max((m.updated_at for m in members), default=None)
            ts = newest.replace(tzinfo=newest.tzinfo or UTC) if newest else None
            only_seeds = len(members) <= len(MARKETS[c].seeds)  # last scrape failed; retry
            if force or only_seeds or ts is None or datetime.now(UTC) - ts > UNIVERSE_TTL:
                stale.append(c)
    if not stale:
        return 0
    members = build_universe(stale)
    with Session(engine) as s:
        for ticker, (name, country, index_name) in members.items():
            m = s.get(UniverseMember, ticker) or UniverseMember(ticker=ticker)
            m.name, m.country, m.index_name, m.updated_at = name or m.name, country, index_name, datetime.now(UTC)
            s.add(m)
        s.commit()
    return len(members)


def _pick_batch(country: str, n: int) -> list[str]:
    with Session(engine) as s:
        members = s.exec(select(UniverseMember).where(UniverseMember.country == country)).all()
        screened = {c.ticker: c.updated_at for c in s.exec(select(Company).where(Company.country == country)).all()}
    epoch = datetime(1970, 1, 1)
    members = sorted(members, key=lambda m: screened.get(m.ticker, epoch).replace(tzinfo=None))
    return [m.ticker for m in members[:n]]


def _screen_one(ticker: str) -> dict[str, Any] | None:
    time.sleep(0.5)  # be gentle with Yahoo's rate limits
    try:
        with Session(engine) as s:
            cd = clerk.refresh_company(s, ticker)
            c = cd.company
            q = quality.summarize(cd.years, c.sector, c.industry)
            ok, reason = passes_screen(q)
            if not ok:
                return None
            cand = s.exec(select(ScoutCandidate).where(ScoutCandidate.ticker == ticker)).first()
            is_new = cand is None
            cand = cand or ScoutCandidate(ticker=ticker)
            cand.name, cand.country, cand.sector = c.name, c.country, c.sector
            cand.source, cand.prescreen_score, cand.reason = "screen", q["strength_score"], reason
            cand.metrics = {k: q.get(k) for k in ("avg_roe", "avg_roic", "revenue_cagr", "avg_operating_margin",
                                                  "latest_net_debt_to_owner_earnings", "years_of_data")}
            cand.metrics["market_cap_usd"] = c.market_cap_usd
            s.add(cand)
            if is_new:
                s.add(Alert(ticker=ticker, kind="new_candidate", severity="info",
                            message=f"Scout found {c.name} ({ticker}): {reason}"))
            s.commit()
            return {"ticker": ticker, "reason": reason}
    except Exception as exc:  # noqa: BLE001
        log.info("scout screen %s skipped: %s", ticker, exc)
        return None


async def search_new_listings(country: str) -> list[dict[str, Any]]:
    market = MARKETS[country]
    res = await ask("scout", f"Market: {market.name} (exchanges: {', '.join(market.exchanges)}). "
                             f"Today is {datetime.now(UTC):%Y-%m-%d}. Find recent listings worth a look.")
    found = []
    with Session(engine) as s:
        for c in res.data.get("candidates", []):
            t = c.get("ticker", "").strip().upper()
            if not t or s.exec(select(ScoutCandidate).where(ScoutCandidate.ticker == t)).first():
                continue
            s.add(ScoutCandidate(ticker=t, name=c.get("name", ""), country=country, source="ipo_search",
                                 reason=f"Listed {c.get('listing_date', '?')}: {c.get('reason', '')}"))
            found.append(c)
        s.commit()
    return found


async def run_scout(countries: list[str] | None = None, include_ipos: bool = False,
                    batch: int | None = None) -> dict[str, Any]:
    if state["running"]:
        return {"status": "already running"}
    countries = [c for c in (countries or list(MARKETS)) if c in MARKETS]
    batch = batch or settings.scout_batch_per_market
    state.update(running=True, progress="refreshing universe")
    summary: dict[str, Any] = {"countries": countries, "passed": [], "ipos": []}
    try:
        summary["universe_refreshed"] = await asyncio.to_thread(refresh_universe, countries)
        loop = asyncio.get_running_loop()
        with ThreadPoolExecutor(max_workers=3) as pool:
            for c in countries:
                tickers = _pick_batch(c, batch)
                state["progress"] = f"screening {len(tickers)} tickers in {MARKETS[c].name}"
                results = await asyncio.gather(*(loop.run_in_executor(pool, _screen_one, t) for t in tickers))
                summary["passed"] += [r for r in results if r]
        if include_ipos:
            for c in countries:
                state["progress"] = f"searching new listings in {MARKETS[c].name}"
                try:
                    summary["ipos"] += await search_new_listings(c)
                except Exception as exc:  # noqa: BLE001
                    log.warning("scout IPO search %s failed: %s", c, exc)
        state["last_result"] = {"passed": len(summary["passed"]), "ipos": len(summary["ipos"])}
        return {"status": "ok", **summary}
    finally:
        state.update(running=False, progress="", last_run=datetime.now(UTC).isoformat())
