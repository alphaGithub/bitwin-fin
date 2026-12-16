"""In-process background jobs with a replayable event stream per research run (for SSE)."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Coroutine
from datetime import UTC, datetime
from typing import Any

log = logging.getLogger(__name__)

TERMINAL = {"done", "failed"}


class EventBus:
    def __init__(self) -> None:
        self._events: dict[int, list[dict[str, Any]]] = {}
        self._conds: dict[int, asyncio.Condition] = {}

    def _cond(self, run_id: int) -> asyncio.Condition:
        return self._conds.setdefault(run_id, asyncio.Condition())

    async def emit(self, run_id: int, step: str, status: str, **data: Any) -> None:
        ev = {"run_id": run_id, "step": step, "status": status,
              "at": datetime.now(UTC).isoformat(), **data}
        self._events.setdefault(run_id, []).append(ev)
        cond = self._cond(run_id)
        async with cond:
            cond.notify_all()

    def history(self, run_id: int) -> list[dict[str, Any]]:
        return list(self._events.get(run_id, []))

    async def subscribe(self, run_id: int) -> AsyncIterator[dict[str, Any]]:
        idx = 0
        cond = self._cond(run_id)
        while True:
            events = self._events.get(run_id, [])
            while idx < len(events):
                ev = events[idx]
                idx += 1
                yield ev
                if ev["step"] == "run" and ev["status"] in TERMINAL:
                    return
            async with cond:
                try:
                    await asyncio.wait_for(cond.wait(), timeout=15)
                except TimeoutError:
                    yield {"run_id": run_id, "step": "heartbeat", "status": "ping"}


bus = EventBus()

_tasks: set[asyncio.Task] = set()
research_slots = asyncio.Semaphore(2)  # whole research runs in flight at once


def spawn(coro: Coroutine[Any, Any, Any], name: str = "") -> asyncio.Task:
    task = asyncio.create_task(coro, name=name or None)
    _tasks.add(task)

    def _done(t: asyncio.Task) -> None:
        _tasks.discard(t)
        if not t.cancelled() and t.exception():
            log.error("background task %s failed", name, exc_info=t.exception())

    task.add_done_callback(_done)
    return task
