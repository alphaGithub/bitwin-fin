"""LLM backend: the local Claude Code CLI in headless mode (`claude -p`).

It uses the terminal's existing Claude login, so no API key is needed. Every call:
  * replaces the system prompt with the analyst's role prompt (`--system-prompt-file`)
  * enables only the tools that role needs (`--tools`, e.g. WebSearch,WebFetch, or none)
  * asks for schema-validated JSON (`--output-format json --json-schema`)
  * runs in an empty scratch dir, without saving the session or loading MCP servers
Results are cached on disk by a hash of the request, so re-rendering pages or retrying
a failed run doesn't spend quota again.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.config import settings

log = logging.getLogger(__name__)

_semaphore: asyncio.Semaphore | None = None
_WORKDIR = Path(tempfile.gettempdir()) / "bitwin_fin_llm"
CACHE_DIR = settings.cache_dir / "llm"


def _sem() -> asyncio.Semaphore:
    global _semaphore
    if _semaphore is None:
        _semaphore = asyncio.Semaphore(settings.llm_concurrency)
    return _semaphore


class LLMError(RuntimeError):
    pass


@dataclass
class LLMResult:
    data: dict[str, Any]
    cost_usd: float = 0.0
    duration_s: float = 0.0
    cached: bool = False


def build_command(*, schema: dict[str, Any], model: str, tools: list[str], system_file: Path) -> list[str]:
    return [
        settings.claude_bin, "-p",
        "--output-format", "json",
        "--json-schema", json.dumps(schema),
        "--model", model,
        "--system-prompt-file", str(system_file),
        "--tools", ",".join(tools) if tools else "",
        *(["--allowedTools", *tools] if tools else []),
        "--no-session-persistence",
        "--strict-mcp-config",
    ]


def parse_output(stdout: str) -> tuple[dict[str, Any], float]:
    """Extract the structured result from `claude -p --output-format json` stdout."""
    try:
        envelope = json.loads(stdout)
    except json.JSONDecodeError as exc:
        raise LLMError(f"CLI did not return JSON: {stdout[:300]}") from exc
    if isinstance(envelope, list):  # stream-ish array of events: take the final result
        envelope = next((e for e in reversed(envelope) if isinstance(e, dict) and e.get("type") == "result"), {})
    if envelope.get("is_error"):
        raise LLMError(f"CLI reported an error: {str(envelope.get('result'))[:500]}")
    cost = float(envelope.get("total_cost_usd") or 0.0)
    structured = envelope.get("structured_output")
    if isinstance(structured, dict):
        return structured, cost
    text = envelope.get("result")
    if isinstance(text, dict):
        return text, cost
    if isinstance(text, str):
        m = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, re.S) or re.search(r"(\{.*\})", text, re.S)
        if m:
            try:
                return json.loads(m.group(1)), cost
            except json.JSONDecodeError:
                pass
    raise LLMError(f"No structured output in CLI response: {str(text)[:300]}")


def _cache_key(prompt: str, schema: dict, model: str, tools: list[str], system_file: Path) -> str:
    h = hashlib.sha256()
    for part in (prompt, json.dumps(schema, sort_keys=True), model, ",".join(tools), system_file.read_text()):
        h.update(part.encode())
        h.update(b"\0")
    return h.hexdigest()[:32]


async def run(
    prompt: str,
    *,
    schema: dict[str, Any],
    system_file: Path,
    model: str | None = None,
    tools: list[str] | None = None,
    use_cache: bool = True,
    retries: int = 1,
) -> LLMResult:
    model = model or settings.model_analyst
    tools = tools or []
    key = _cache_key(prompt, schema, model, tools, system_file)
    cache_file = CACHE_DIR / f"{key}.json"
    if use_cache and cache_file.exists():
        return LLMResult(data=json.loads(cache_file.read_text()), cached=True)

    cmd = build_command(schema=schema, model=model, tools=tools, system_file=system_file)
    _WORKDIR.mkdir(parents=True, exist_ok=True)
    last_err: Exception | None = None
    for attempt in range(retries + 1):
        async with _sem():
            started = time.monotonic()
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                cwd=_WORKDIR,
            )
            try:
                out, err = await asyncio.wait_for(proc.communicate(prompt.encode()), settings.llm_timeout_s)
            except TimeoutError:
                proc.kill()
                await proc.wait()
                last_err = LLMError(f"claude CLI timed out after {settings.llm_timeout_s}s")
                continue
        try:
            if proc.returncode != 0 and not out:
                raise LLMError(f"claude CLI exited {proc.returncode}: {err.decode()[:500]}")
            data, cost = parse_output(out.decode())
        except LLMError as exc:
            last_err = exc
            log.warning("LLM attempt %d failed: %s", attempt + 1, exc)
            continue
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(json.dumps(data))
        return LLMResult(data=data, cost_usd=cost, duration_s=time.monotonic() - started)
    raise last_err or LLMError("claude CLI failed")
