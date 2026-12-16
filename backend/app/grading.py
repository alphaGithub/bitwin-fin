"""Turn analyst scores into a letter grade and a decision.

The grade is computed by code from the analysts' structured scores, so it is consistent
and auditable. The LLM committee may make the decision *stricter* (e.g. BUY → WATCH), never
more lenient. Rule No. 1: never lose money.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

from app.config import settings

WEIGHTS = {
    "understandability": 0.10,
    "moat": 0.25,
    "management": 0.15,
    "financial_strength": 0.25,
    "valuation": 0.25,
}

LETTERS = [(90, "A+"), (85, "A"), (80, "A-"), (75, "B+"), (70, "B"), (65, "B-"),
           (60, "C+"), (55, "C"), (50, "C-"), (40, "D"), (0, "F")]
LETTER_ORDER = [lbl for _, lbl in LETTERS]  # best -> worst

DECISION_STRICTNESS = {"BUY": 0, "WATCH": 1, "AVOID": 2, "TOO_HARD": 2}


def letter_for(score: float) -> str:
    for threshold, letter in LETTERS:
        if score >= threshold:
            return letter
    return "F"


def cap_letter(letter: str, cap: str) -> str:
    return letter if LETTER_ORDER.index(letter) >= LETTER_ORDER.index(cap) else cap


@dataclass
class GradeResult:
    score: float
    quality_score: float
    letter: str
    decision: str
    components: dict[str, float]
    gates: list[str] = field(default_factory=list)
    margin_of_safety: float | None = None
    intrinsic_value: float | None = None
    buy_below: float | None = None

    def dict(self) -> dict[str, Any]:
        return asdict(self)


def grade(
    *,
    quant: dict[str, Any],
    valuation: dict[str, Any],
    business: dict[str, Any],
    moat: dict[str, Any],
    management: dict[str, Any],
    devils_advocate: dict[str, Any],
    committee: dict[str, Any] | None = None,
) -> GradeResult:
    fin_adj = float(devils_advocate.get("financial_strength_adjustment", 0) or 0)
    components = {
        "understandability": float(business.get("understandability_score", 50)),
        "moat": float(moat.get("moat_score", 0)),
        "management": float(management.get("management_score", 50)),
        "financial_strength": max(0.0, min(100.0, float(quant.get("strength_score", 0)) + max(-30.0, min(10.0, fin_adj)))),
        "valuation": float(valuation.get("valuation_score", 0)),
    }
    score = round(sum(WEIGHTS[k] * v for k, v in components.items()), 1)
    q_weights = {k: w for k, w in WEIGHTS.items() if k != "valuation"}
    quality = round(sum(w * components[k] for k, w in q_weights.items()) / sum(q_weights.values()), 1)

    letter = letter_for(score)
    gates: list[str] = []

    def cap(to: str, why: str) -> None:
        nonlocal letter
        new = cap_letter(letter, to)
        if new != letter:
            gates.append(f"Capped at {to}: {why}")
        else:
            gates.append(f"Gate ({to} max): {why}")
        letter = new

    if quant.get("loss_years", 0) >= 3:
        cap("C", f"losses in {quant['loss_years']} years")
    nd = quant.get("latest_net_debt_to_owner_earnings")
    if nd is not None and nd > 4:
        cap("C", f"net debt {nd:.1f}× owner earnings")
    if moat.get("moat_type") == "none" or components["moat"] < 30:
        cap("C", "no durable competitive advantage")
    if management.get("integrity_concern"):
        cap("D", "management integrity concern: " + str(management.get("integrity_concern_detail", "")))
    if devils_advocate.get("fatal_flaw"):
        cap("D", "fatal flaw: " + str(devils_advocate.get("fatal_flaw_detail", "")))

    mos = valuation.get("margin_of_safety")
    if business.get("too_hard"):
        decision = "TOO_HARD"
    elif LETTER_ORDER.index(letter) >= LETTER_ORDER.index("D") or quality < 55:
        decision = "AVOID"
    elif quality >= 70 and mos is not None and mos >= settings.required_margin_of_safety:
        decision = "BUY"
    elif quality >= 65:
        decision = "WATCH"
    else:
        decision = "AVOID"

    buy_below = valuation.get("buy_below")
    if committee:
        c_dec = str(committee.get("decision", "")).upper()
        if c_dec in DECISION_STRICTNESS and DECISION_STRICTNESS[c_dec] > DECISION_STRICTNESS[decision]:
            gates.append(f"Committee tightened decision {decision} → {c_dec}")
            decision = c_dec
        c_buy = committee.get("buy_below_price")
        if isinstance(c_buy, (int, float)) and c_buy > 0:
            buy_below = min(buy_below, c_buy) if buy_below else c_buy

    return GradeResult(
        score=score,
        quality_score=quality,
        letter=letter,
        decision=decision,
        components=components,
        gates=gates,
        margin_of_safety=mos,
        intrinsic_value=valuation.get("intrinsic_value"),
        buy_below=buy_below,
    )
