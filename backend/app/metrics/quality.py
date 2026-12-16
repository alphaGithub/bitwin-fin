"""Business-quality metrics in the Buffett tradition, computed deterministically.

All inputs are normalized fiscal-year dicts (see data/yf_provider.FIELD_MAP), oldest first.
Every metric copes with missing fields and short histories: non-US companies often
have only 4-5 years from free sources.
"""

from __future__ import annotations

import statistics
from typing import Any

Year = dict[str, Any]


def _g(y: Year, k: str) -> float | None:
    v = y.get(k)
    return float(v) if isinstance(v, (int, float)) else None


def _div(a: float | None, b: float | None) -> float | None:
    if a is None or b is None or b == 0:
        return None
    return a / b


def _avg(xs: list[float | None]) -> float | None:
    vals = [x for x in xs if x is not None]
    return sum(vals) / len(vals) if vals else None


def _stdev(xs: list[float | None]) -> float | None:
    vals = [x for x in xs if x is not None]
    return statistics.pstdev(vals) if len(vals) >= 3 else None


def cagr(first: float | None, last: float | None, years: int) -> float | None:
    if first is None or last is None or years <= 0 or first <= 0 or last <= 0:
        return None
    return (last / first) ** (1 / years) - 1


def tax_rate(y: Year) -> float:
    t = _div(_g(y, "tax_provision"), _g(y, "pretax_income"))
    return min(max(t, 0.0), 0.5) if t is not None else 0.25


def owner_earnings(y: Year) -> float | None:
    """Buffett (1986): NI + D&A − maintenance capex. Maintenance capex is not disclosed, so we
    treat all capex as maintenance (conservative) unless it is well above D&A
    (|capex| > 1.5×D&A), in which case the excess is assumed to be growth spend and
    maintenance ≈ D&A."""
    ni, da, capex = _g(y, "net_income"), _g(y, "d_and_a"), _g(y, "capex")
    if ni is None:
        return None
    if da is None or capex is None:
        fcf = _g(y, "fcf")
        return fcf if fcf is not None else ni
    capex = abs(capex)
    maintenance = min(capex, da) if capex > 1.5 * da else capex
    return ni + da - maintenance


def roic(y: Year) -> float | None:
    ebit = _g(y, "ebit")
    ic = _g(y, "invested_capital")
    if ic is None:
        eq, debt, cash = _g(y, "equity"), _g(y, "total_debt") or 0.0, _g(y, "cash") or 0.0
        ic = eq + debt - cash if eq is not None else None
    if ebit is None or ic is None or ic <= 0:
        return None
    return ebit * (1 - tax_rate(y)) / ic


def per_year(years: list[Year]) -> list[dict[str, Any]]:
    rows = []
    for y in years:
        rev = _g(y, "revenue")
        ni = _g(y, "net_income")
        eq = _g(y, "equity")
        shares = _g(y, "diluted_shares") or _g(y, "shares")
        oe = owner_earnings(y)
        rows.append({
            "year": y["fiscal_year"],
            "revenue": rev,
            "net_income": ni,
            "owner_earnings": oe,
            "fcf": _g(y, "fcf"),
            "eps": _g(y, "diluted_eps") or _div(ni, shares),
            "owner_earnings_per_share": _div(oe, shares),
            "shares": shares,
            "roe": _div(ni, eq) if eq and eq > 0 else None,
            "roic": roic(y),
            "gross_margin": _div(_g(y, "gross_profit"), rev),
            "operating_margin": _div(_g(y, "operating_income"), rev),
            "net_margin": _div(ni, rev),
            "fcf_conversion": _div(_g(y, "fcf"), ni) if ni and ni > 0 else None,
            "capex_to_ni": _div(abs(_g(y, "capex") or 0), ni) if ni and ni > 0 else None,
            "debt_to_equity": _div(_g(y, "total_debt"), eq) if eq and eq > 0 else None,
            "net_debt_to_owner_earnings": _div((_g(y, "total_debt") or 0) - (_g(y, "cash") or 0), oe)
            if oe and oe > 0 else None,
            "interest_coverage": _div(_g(y, "ebit"), abs(_g(y, "interest_expense") or 0) or None),
            "current_ratio": _div(_g(y, "current_assets"), _g(y, "current_liabilities")),
            "dividends_paid": abs(_g(y, "dividends_paid") or 0) or None,
            "buybacks": abs(_g(y, "buybacks") or 0) or None,
            "sbc_to_ni": _div(_g(y, "sbc"), ni) if ni and ni > 0 else None,
            "year_end_price": _g(y, "year_end_price"),
        })
    return rows


def retained_earnings_test(years: list[Year]) -> dict[str, Any] | None:
    """Buffett's '$1 test': has every $1 retained created at least $1 of market value?"""
    usable = [y for y in years if _g(y, "year_end_price") and (_g(y, "shares") or _g(y, "diluted_shares"))]
    if len(usable) < 3:
        return None
    first, last = usable[0], usable[-1]
    span = [y for y in years if first["fiscal_year"] < y["fiscal_year"] <= last["fiscal_year"]]
    retained = sum((_g(y, "net_income") or 0) - abs(_g(y, "dividends_paid") or 0) for y in span)
    mcap = lambda y: _g(y, "year_end_price") * (_g(y, "shares") or _g(y, "diluted_shares"))  # noqa: E731
    created = mcap(last) - mcap(first)
    return {
        "from_year": first["fiscal_year"],
        "to_year": last["fiscal_year"],
        "retained": retained,
        "market_value_created": created,
        "ratio": _div(created, retained) if retained > 0 else None,
        "note": "Market caps use the trading currency, while earnings use the reporting currency; "
                "the ratio is only indicative when they differ.",
    }


def is_financial(sector: str, industry: str = "") -> bool:
    text = f"{sector} {industry}".lower()
    return any(w in text for w in ("financial", "bank", "insurance", "capital markets", "credit services"))


def summarize(years: list[Year], sector: str = "", industry: str = "") -> dict[str, Any]:
    financial = is_financial(sector, industry)
    rows = per_year(years)
    n = len(rows)
    if n == 0:
        return {"years_of_data": 0, "per_year": [], "flags": ["No financial statements available"]}

    def series(k: str) -> list[float | None]:
        return [r[k] for r in rows]

    roe, roic_s = series("roe"), series("roic")
    first, last = rows[0], rows[-1]
    span = last["year"] - first["year"]

    s: dict[str, Any] = {
        "years_of_data": n,
        "first_year": first["year"],
        "last_year": last["year"],
        "avg_roe": _avg(roe),
        "avg_roic": _avg(roic_s),
        "years_roe_above_15": sum(1 for x in roe if x is not None and x >= 0.15),
        "years_roic_above_12": sum(1 for x in roic_s if x is not None and x >= 0.12),
        "avg_gross_margin": _avg(series("gross_margin")),
        "gross_margin_stdev": _stdev(series("gross_margin")),
        "avg_operating_margin": _avg(series("operating_margin")),
        "operating_margin_stdev": _stdev(series("operating_margin")),
        "avg_net_margin": _avg(series("net_margin")),
        "revenue_cagr": cagr(first["revenue"], last["revenue"], span),
        "eps_cagr": cagr(first["eps"], last["eps"], span),
        "owner_earnings_cagr": cagr(first["owner_earnings"], last["owner_earnings"], span),
        "avg_fcf_conversion": _avg(series("fcf_conversion")),
        "avg_capex_to_ni": _avg(series("capex_to_ni")),
        "loss_years": sum(1 for x in series("net_income") if x is not None and x < 0),
        "latest_debt_to_equity": last["debt_to_equity"],
        "latest_net_debt_to_owner_earnings": last["net_debt_to_owner_earnings"],
        "latest_interest_coverage": last["interest_coverage"],
        "latest_current_ratio": last["current_ratio"],
        "share_count_cagr": cagr(first["shares"], last["shares"], span),
        "avg_sbc_to_ni": _avg(series("sbc_to_ni")),
        "retained_earnings_test": retained_earnings_test(years),
        "is_financial": financial,
        "per_year": rows,
    }
    if financial:
        # Leverage, ROIC, FCF and margins mean different things for banks/insurers.
        for k in ("avg_roic", "latest_net_debt_to_owner_earnings", "latest_interest_coverage",
                  "avg_fcf_conversion", "avg_gross_margin", "gross_margin_stdev", "latest_debt_to_equity"):
            s[k] = None
    s["flags"] = red_flags(s)
    s["strength_score"] = strength_score(s)
    return s


def red_flags(s: dict[str, Any]) -> list[str]:
    flags = []
    if s.get("is_financial"):
        flags.append("Financial company: leverage and cash-flow metrics are skipped; judge by ROE, "
                     "underwriting/credit quality and book value growth instead")
    if s["loss_years"] >= 2:
        flags.append(f"Net losses in {s['loss_years']} of {s['years_of_data']} years")
    nd = s.get("latest_net_debt_to_owner_earnings")
    if nd is not None and nd > 4:
        flags.append(f"Net debt is {nd:.1f}× owner earnings (over 4 years to repay)")
    ic = s.get("latest_interest_coverage")
    if ic is not None and ic < 3:
        flags.append(f"Thin interest coverage ({ic:.1f}×)")
    sc = s.get("share_count_cagr")
    if sc is not None and sc > 0.02:
        flags.append(f"Share count growing {sc:.1%}/yr (dilution)")
    fc = s.get("avg_fcf_conversion")
    if fc is not None and fc < 0.6:
        flags.append(f"Weak cash conversion: FCF averages {fc:.0%} of net income")
    sbc = s.get("avg_sbc_to_ni")
    if sbc is not None and sbc > 0.2:
        flags.append(f"Stock comp averages {sbc:.0%} of net income")
    om = s.get("operating_margin_stdev")
    if om is not None and om > 0.08:
        flags.append("Volatile operating margins (unpredictable economics)")
    if s["years_of_data"] < 5:
        flags.append(f"Only {s['years_of_data']} years of statements available; judge the long-term record cautiously")
    return flags


def _band(x: float | None, bad: float, good: float) -> float:
    """Linear 0..1 score between `bad` and `good` (works for either direction)."""
    if x is None:
        return 0.5  # unknown: neutral
    if good == bad:
        return 1.0 if x >= good else 0.0
    t = (x - bad) / (good - bad)
    return max(0.0, min(1.0, t))


def strength_score(s: dict[str, Any]) -> float:
    """0-100 financial strength / economics score."""
    n = max(s["years_of_data"], 1)
    parts = [
        (0.20, _band(s.get("avg_roe"), 0.08, 0.20)),
        (0.20, _band(s.get("avg_roic"), 0.06, 0.18)),
        (0.10, s["years_roe_above_15"] / n),
        (0.10, _band(s.get("avg_operating_margin"), 0.05, 0.25)),
        (0.05, _band(-(s.get("operating_margin_stdev") or 0.04), -0.10, -0.02)),
        (0.10, _band(s.get("avg_fcf_conversion"), 0.5, 1.0)),
        (0.10, _band(-(s.get("latest_net_debt_to_owner_earnings") or 0), -5, -1)),
        (0.05, _band(s.get("revenue_cagr"), 0.0, 0.10)),
        (0.05, _band(-(s.get("share_count_cagr") or 0), -0.03, 0.01)),
        (0.05, 1.0 - min(s["loss_years"] / n * 3, 1.0)),
    ]
    return round(100 * sum(w * v for w, v in parts), 1)
