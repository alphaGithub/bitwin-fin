"""JSON Schemas for each analyst's structured output (passed to `claude --json-schema`)."""

from __future__ import annotations

from typing import Any


def _obj(props: dict[str, Any], required: list[str] | None = None) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": props,
        "required": required if required is not None else list(props),
        "additionalProperties": False,
    }


STR = {"type": "string"}
BOOL = {"type": "boolean"}
SCORE = {"type": "integer", "minimum": 0, "maximum": 100}
STRS = {"type": "array", "items": STR}
NUM_OR_NULL = {"type": ["number", "null"]}
SOURCES = {"type": "array", "items": _obj({"title": STR, "url": STR})}
LEVEL = {"type": "string", "enum": ["low", "medium", "high"]}

BUSINESS = _obj({
    "summary_md": STR,
    "how_it_makes_money": STR,
    "segments": {"type": "array", "items": _obj({"name": STR, "share_of_revenue": STR, "notes": STR})},
    "revenue_drivers": STRS,
    "industry_structure": STR,
    "predictability": STR,
    "understandability_score": SCORE,
    "too_hard": BOOL,
    "too_hard_reason": STR,
    "key_questions": STRS,
    "sources": SOURCES,
})

MOAT = _obj({
    "moat_type": {"type": "string", "enum": ["brand", "switching_costs", "network_effects", "cost_advantage",
                                             "intangibles", "efficient_scale", "none"]},
    "moat_sources": {"type": "array", "items": _obj({"source": STR, "evidence": STR, "strength": LEVEL})},
    "trend": {"type": "string", "enum": ["widening", "stable", "narrowing"]},
    "durability_years": {"type": "integer", "minimum": 0, "maximum": 50},
    "threats": STRS,
    "ten_billion_test": STR,
    "moat_score": SCORE,
    "summary_md": STR,
    "sources": SOURCES,
})

MANAGEMENT = _obj({
    "leaders": {"type": "array", "items": _obj({"name": STR, "role": STR, "tenure": STR, "notes": STR})},
    "insider_ownership": STR,
    "capital_allocation_record": STR,
    "candor_assessment": STR,
    "incentives": STR,
    "governance_issues": STRS,
    "integrity_concern": BOOL,
    "integrity_concern_detail": STR,
    "management_score": SCORE,
    "summary_md": STR,
    "sources": SOURCES,
})

DEVILS_ADVOCATE = _obj({
    "failure_modes": {"type": "array", "items": _obj({
        "scenario": STR, "likelihood": LEVEL, "impact": LEVEL, "evidence": STR})},
    "accounting_smells": STRS,
    "country_risks": STRS,
    "bias_warnings": STRS,
    "financial_strength_adjustment": {"type": "number", "minimum": -30, "maximum": 10},
    "fatal_flaw": BOOL,
    "fatal_flaw_detail": STR,
    "summary_md": STR,
    "sources": SOURCES,
})

COMMITTEE = _obj({
    "decision": {"type": "string", "enum": ["BUY", "WATCH", "AVOID", "TOO_HARD"]},
    "conviction": LEVEL,
    "thesis": STR,
    "buy_below_price": NUM_OR_NULL,
    "valuation_assumptions": STR,
    "key_strengths": STRS,
    "key_risks": STRS,
    "thesis_breakers": STRS,
    "memo_md": STR,
})

MONITOR = _obj({
    "material": BOOL,
    "events": {"type": "array", "items": _obj({
        "headline": STR, "why_it_matters": STR,
        "severity": {"type": "string", "enum": ["info", "warning", "critical"]}})},
    "summary": STR,
})

SCOUT = _obj({
    "candidates": {"type": "array", "items": _obj({
        "ticker": STR, "name": STR, "country": STR, "listing_date": STR, "reason": STR})},
})
