from __future__ import annotations

import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from app.agents import monitor, scout
from app.config import settings

log = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()


def start() -> None:
    if not settings.scheduler_enabled:
        log.info("scheduler disabled")
        return
    # Weekdays: price + news check of the watchlist.
    scheduler.add_job(monitor.run_monitor, CronTrigger(day_of_week="mon-fri", hour=settings.monitor_hour),
                      id="monitor", replace_existing=True, max_instances=1, coalesce=True)
    # Weekly: quant screen across all markets (no LLM; IPO search is manual from the UI).
    scheduler.add_job(scout.run_scout, CronTrigger(day_of_week=settings.scout_weekday, hour=3),
                      id="scout", replace_existing=True, max_instances=1, coalesce=True)
    scheduler.start()


def jobs_info() -> list[dict]:
    return [{"id": j.id, "next_run": j.next_run_time.isoformat() if j.next_run_time else None}
            for j in scheduler.get_jobs()]


def shutdown() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
