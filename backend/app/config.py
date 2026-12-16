"""Runtime settings, overridable with BITWIN_* environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
PROMPTS_DIR = Path(__file__).resolve().parent / "prompts"


def _env(name: str, default: str) -> str:
    return os.environ.get(f"BITWIN_{name}", default)


@dataclass
class Settings:
    db_path: Path = Path(_env("DB_PATH", str(BASE_DIR / "data" / "bitwin.db")))
    cache_dir: Path = Path(_env("CACHE_DIR", str(BASE_DIR / "data" / "cache")))

    # Claude Code CLI used as the LLM backend (uses the terminal's Claude login).
    claude_bin: str = _env("CLAUDE_BIN", "claude")
    llm_concurrency: int = int(_env("LLM_CONCURRENCY", "3"))
    llm_timeout_s: int = int(_env("LLM_TIMEOUT_S", "600"))
    model_analyst: str = _env("MODEL_ANALYST", "sonnet")
    model_committee: str = _env("MODEL_COMMITTEE", "opus")
    model_triage: str = _env("MODEL_TRIAGE", "haiku")

    # SEC EDGAR asks for a descriptive User-Agent with contact info. Left empty,
    # EDGAR enrichment is skipped and only yfinance data is used.
    sec_user_agent: str = _env("SEC_USER_AGENT", "")
    # Contact URL or email put in the User-Agent for Wikipedia scraping (Wikimedia's robot
    # policy asks for one). Set it to your own contact; the default is a neutral placeholder.
    http_contact: str = _env("HTTP_CONTACT", "+http://localhost")

    # Scheduler (cron-ish, server local time)
    monitor_hour: int = int(_env("MONITOR_HOUR", "7"))
    scout_weekday: str = _env("SCOUT_WEEKDAY", "sat")
    scheduler_enabled: bool = _env("SCHEDULER", "1") == "1"
    # When the Monitor finds material news, automatically re-run the full research (uses LLM quota).
    monitor_auto_research: bool = _env("MONITOR_AUTO_RESEARCH", "0") == "1"
    # Scout: how many universe tickers to quant-screen per market per run (yfinance is slow).
    scout_batch_per_market: int = int(_env("SCOUT_BATCH", "60"))

    # Investing rules
    required_margin_of_safety: float = float(_env("MARGIN_OF_SAFETY", "0.25"))
    # Never discount owner earnings at less than this, however low local bond yields are.
    min_discount_rate: float = float(_env("MIN_DISCOUNT_RATE", "0.09"))
    frontend_origins: list[str] = field(
        default_factory=lambda: _env("CORS", "http://localhost:5173").split(",")
    )


settings = Settings()
settings.db_path.parent.mkdir(parents=True, exist_ok=True)
settings.cache_dir.mkdir(parents=True, exist_ok=True)
