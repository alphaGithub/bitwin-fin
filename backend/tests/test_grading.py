from app import grading

GOOD = dict(
    quant={"strength_score": 85, "loss_years": 0, "latest_net_debt_to_owner_earnings": 0.5},
    valuation={"valuation_score": 70, "margin_of_safety": 0.30, "intrinsic_value": 100, "buy_below": 75},
    business={"understandability_score": 85, "too_hard": False},
    moat={"moat_score": 85, "moat_type": "brand"},
    management={"management_score": 80, "integrity_concern": False},
    devils_advocate={"financial_strength_adjustment": 0, "fatal_flaw": False},
)


def _with(**over):
    d = {k: dict(v) for k, v in GOOD.items()}
    for k, v in over.items():
        d[k].update(v)
    return d


def test_letters():
    assert grading.letter_for(92) == "A+"
    assert grading.letter_for(71) == "B"
    assert grading.letter_for(10) == "F"
    assert grading.cap_letter("A", "C") == "C"
    assert grading.cap_letter("D", "C") == "D"


def test_wonderful_business_at_discount_is_buy():
    g = grading.grade(**GOOD)
    assert g.letter.startswith("A") or g.letter.startswith("B")
    assert g.decision == "BUY"
    assert g.gates == []


def test_wonderful_business_at_full_price_is_watch():
    g = grading.grade(**_with(valuation={"valuation_score": 30, "margin_of_safety": -0.1}))
    assert g.decision == "WATCH"


def test_too_hard():
    g = grading.grade(**_with(business={"too_hard": True}))
    assert g.decision == "TOO_HARD"


def test_integrity_gate_caps_and_avoids():
    g = grading.grade(**_with(management={"integrity_concern": True, "integrity_concern_detail": "fraud probe"}))
    assert g.letter == "D" and g.decision == "AVOID"
    assert any("integrity" in x for x in g.gates)


def test_no_moat_caps_at_c():
    g = grading.grade(**_with(moat={"moat_score": 20, "moat_type": "none"}))
    assert grading.LETTER_ORDER.index(g.letter) >= grading.LETTER_ORDER.index("C")


def test_committee_can_only_tighten():
    g = grading.grade(**GOOD, committee={"decision": "WATCH", "buy_below_price": 60})
    assert g.decision == "WATCH" and g.buy_below == 60
    g2 = grading.grade(**_with(valuation={"valuation_score": 30, "margin_of_safety": -0.1}),
                       committee={"decision": "BUY"})
    assert g2.decision == "WATCH"  # committee cannot loosen


def test_devils_adjustment_clamped():
    g = grading.grade(**_with(devils_advocate={"financial_strength_adjustment": -100}))
    assert g.components["financial_strength"] == 55
