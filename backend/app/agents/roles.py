"""The firm's LLM analysts: role definitions and the shared runner."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.agents import schemas
from app.config import PROMPTS_DIR, settings
from app.llm import claude_cli

WEB = ["WebSearch", "WebFetch"]


@dataclass(frozen=True)
class Role:
    key: str
    title: str
    prompt_file: str
    schema: dict[str, Any]
    tools: tuple[str, ...] = ()
    model_setting: str = "model_analyst"

    @property
    def model(self) -> str:
        return getattr(settings, self.model_setting)

    def system_file(self) -> Path:
        """philosophy.md + role prompt, combined into one file for --system-prompt-file."""
        out_dir = settings.cache_dir / "prompts"
        out_dir.mkdir(parents=True, exist_ok=True)
        combined = (PROMPTS_DIR / "philosophy.md").read_text() + "\n\n" + (PROMPTS_DIR / self.prompt_file).read_text()
        path = out_dir / f"{self.key}.md"
        if not path.exists() or path.read_text() != combined:
            path.write_text(combined)
        return path


ROLES: dict[str, Role] = {r.key: r for r in [
    Role("business", "Business Analyst", "business.md", schemas.BUSINESS, tuple(WEB)),
    Role("moat", "Moat Analyst", "moat.md", schemas.MOAT, tuple(WEB)),
    Role("management", "Management Analyst", "management.md", schemas.MANAGEMENT, tuple(WEB)),
    Role("devils_advocate", "Munger's Devil's Advocate", "devils_advocate.md", schemas.DEVILS_ADVOCATE, tuple(WEB)),
    Role("committee", "Investment Committee", "committee.md", schemas.COMMITTEE, (), "model_committee"),
    Role("monitor", "Portfolio Monitor", "monitor.md", schemas.MONITOR, (), "model_triage"),
    Role("scout", "Scout", "scout.md", schemas.SCOUT, tuple(WEB)),
]}


async def ask(role_key: str, prompt: str, *, use_cache: bool = True) -> claude_cli.LLMResult:
    role = ROLES[role_key]
    return await claude_cli.run(
        prompt,
        schema=role.schema,
        system_file=role.system_file(),
        model=role.model,
        tools=list(role.tools),
        use_cache=use_cache,
    )


def as_json(obj: Any) -> str:
    return json.dumps(obj, indent=1, default=str, ensure_ascii=False)
