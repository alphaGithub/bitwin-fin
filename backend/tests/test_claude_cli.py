import json

import pytest

from app.llm import claude_cli

SCHEMA = {"type": "object", "properties": {"grade": {"type": "string"}}, "required": ["grade"]}


def test_parse_structured_output():
    out = json.dumps({"type": "result", "is_error": False, "result": "ok",
                      "structured_output": {"grade": "A"}, "total_cost_usd": 0.12})
    data, cost = claude_cli.parse_output(out)
    assert data == {"grade": "A"} and cost == 0.12


def test_parse_json_in_result_text():
    out = json.dumps({"type": "result", "result": "Here:\n```json\n{\"grade\": \"B\"}\n```"})
    assert claude_cli.parse_output(out)[0] == {"grade": "B"}


def test_parse_error():
    with pytest.raises(claude_cli.LLMError):
        claude_cli.parse_output(json.dumps({"is_error": True, "result": "rate limited"}))
    with pytest.raises(claude_cli.LLMError):
        claude_cli.parse_output("not json")


def test_build_command_tools(tmp_path):
    f = tmp_path / "sys.md"
    f.write_text("x")
    cmd = claude_cli.build_command(schema=SCHEMA, model="sonnet", tools=["WebSearch", "WebFetch"], system_file=f)
    assert cmd[1] == "-p" and "--json-schema" in cmd and "--no-session-persistence" in cmd
    assert cmd[cmd.index("--tools") + 1] == "WebSearch,WebFetch"
    none = claude_cli.build_command(schema=SCHEMA, model="haiku", tools=[], system_file=f)
    assert none[none.index("--tools") + 1] == "" and "--allowedTools" not in none


class FakeProc:
    def __init__(self, stdout: bytes, rc: int = 0):
        self._out, self.returncode = stdout, rc
        self.prompt = None

    async def communicate(self, data):
        self.prompt = data
        return self._out, b""


async def test_run_uses_subprocess_and_cache(monkeypatch, tmp_path):
    calls = []
    payload = json.dumps({"structured_output": {"grade": "A"}, "total_cost_usd": 0.05}).encode()

    async def fake_exec(*cmd, **kw):
        calls.append(cmd)
        return FakeProc(payload)

    monkeypatch.setattr(claude_cli.asyncio, "create_subprocess_exec", fake_exec)
    monkeypatch.setattr(claude_cli, "CACHE_DIR", tmp_path / "llm")
    sys_file = tmp_path / "s.md"
    sys_file.write_text("role")
    r1 = await claude_cli.run("grade KO", schema=SCHEMA, system_file=sys_file, model="haiku")
    r2 = await claude_cli.run("grade KO", schema=SCHEMA, system_file=sys_file, model="haiku")
    assert r1.data == {"grade": "A"} and not r1.cached and r1.cost_usd == 0.05
    assert r2.cached and len(calls) == 1


async def test_run_retries_then_fails(monkeypatch, tmp_path):
    async def fake_exec(*cmd, **kw):
        return FakeProc(b"garbage")

    monkeypatch.setattr(claude_cli.asyncio, "create_subprocess_exec", fake_exec)
    monkeypatch.setattr(claude_cli, "CACHE_DIR", tmp_path / "llm")
    sys_file = tmp_path / "s.md"
    sys_file.write_text("role")
    with pytest.raises(claude_cli.LLMError):
        await claude_cli.run("x", schema=SCHEMA, system_file=sys_file, retries=1)
