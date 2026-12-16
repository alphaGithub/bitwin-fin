import pytest

from app.metrics import quality, valuation


def test_owner_earnings_conservative():
    # capex below 1.5×D&A → all capex treated as maintenance
    assert quality.owner_earnings({"net_income": 100, "d_and_a": 40, "capex": -50}) == 90
    # capex far above D&A → maintenance ≈ D&A
    assert quality.owner_earnings({"net_income": 100, "d_and_a": 40, "capex": -200}) == 100


def test_cagr():
    assert quality.cagr(100, 200, 7) == pytest.approx(0.1041, abs=1e-3)
    assert quality.cagr(-1, 200, 7) is None


def test_wonderful_business_scores_high(wonderful_years):
    s = quality.summarize(wonderful_years)
    assert s["years_of_data"] == 10
    assert s["avg_roe"] == pytest.approx(0.22, abs=0.01)
    assert s["years_roe_above_15"] == 10
    assert s["revenue_cagr"] == pytest.approx(0.08, abs=0.002)
    assert s["loss_years"] == 0
    assert s["strength_score"] >= 75
    assert not [f for f in s["flags"] if "loss" in f.lower() or "debt" in f.lower()]


def test_poor_business_flags(poor_years):
    s = quality.summarize(poor_years)
    assert s["loss_years"] == 4
    assert s["strength_score"] < 40
    flags = " ".join(s["flags"]).lower()
    assert "losses" in flags and "dilution" in flags and "interest coverage" in flags


def test_financial_company_skips_leverage(wonderful_years):
    s = quality.summarize(wonderful_years, sector="Financial Services", industry="Banks - Regional")
    assert s["is_financial"] and s["avg_roic"] is None and s["latest_net_debt_to_owner_earnings"] is None


def test_short_history_flagged():
    from tests.conftest import make_year
    s = quality.summarize([make_year(2022), make_year(2023), make_year(2024)])
    assert any("Only 3 years" in f for f in s["flags"])


def test_dcf_math():
    # zero growth perpetuity ≈ base / discount
    v = valuation.dcf_per_share(10, 0.0, 0.10, 0.0)
    assert v == pytest.approx(100, rel=1e-6)


def test_valuation_margin_of_safety(wonderful_years):
    s = quality.summarize(wonderful_years)
    cheap = valuation.valuate(s, price=10, fx_fin_to_trading=1.0, hurdle_rate=0.09)
    dear = valuation.valuate(s, price=500, fx_fin_to_trading=1.0, hurdle_rate=0.09)
    assert cheap["margin_of_safety"] > 0.5 and cheap["valuation_score"] == 100
    assert dear["margin_of_safety"] < 0 and dear["valuation_score"] < cheap["valuation_score"]
    assert cheap["scenarios"]["bear"] < cheap["scenarios"]["base"] < cheap["scenarios"]["bull"]
    assert cheap["buy_below"] == pytest.approx(cheap["intrinsic_value"] * 0.75)


def test_valuation_fx_applied(wonderful_years):
    s = quality.summarize(wonderful_years)
    a = valuation.valuate(s, price=10, fx_fin_to_trading=1.0, hurdle_rate=0.09)
    b = valuation.valuate(s, price=10, fx_fin_to_trading=2.0, hurdle_rate=0.09)
    assert b["intrinsic_value"] == pytest.approx(2 * a["intrinsic_value"])


def test_valuation_negative_earnings(poor_years):
    s = quality.summarize(poor_years)
    v = valuation.valuate(s, price=10, fx_fin_to_trading=1.0, hurdle_rate=0.09)
    assert v["intrinsic_value"] is None and v["valuation_score"] == 0
