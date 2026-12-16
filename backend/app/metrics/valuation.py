"""Intrinsic value: owner-earnings DCF, conservative by construction.

"Intrinsic value is the discounted value of the cash that can be taken out of a business
during its remaining life." — Buffett. We discount owner earnings at a local-currency hurdle
rate rather than a CAPM WACC, cap the growth assumption, and report bear/base/bull values.
"""

from __future__ import annotations

from typing import Any

from app.config import settings

MAX_GROWTH = 0.15
YEARS = 10


def _recent_avg(rows: list[dict[str, Any]], key: str, n: int = 3) -> float | None:
    vals = [r[key] for r in rows[-n:] if r.get(key) is not None]
    return sum(vals) / len(vals) if vals else None


def dcf_per_share(base: float, growth: float, discount: float, terminal_growth: float,
                  years: int = YEARS) -> float:
    """Two-stage DCF: growth fades linearly from `growth` to `terminal_growth` over `years`."""
    value, cash = 0.0, base
    for t in range(1, years + 1):
        g = growth + (terminal_growth - growth) * (t - 1) / max(years - 1, 1)
        cash *= 1 + g
        value += cash / (1 + discount) ** t
    terminal = cash * (1 + terminal_growth) / (discount - terminal_growth)
    return value + terminal / (1 + discount) ** years


def estimate_growth(summary: dict[str, Any]) -> tuple[float, str]:
    """Conservative growth: the *lowest* of the owner-earnings, EPS and revenue CAGRs, haircut
    (by 25% with 7+ years of history, by 50% with less, because short records exaggerate
    cyclical or currency swings) and capped. The future rarely beats the past for long."""
    labels = {"owner_earnings_cagr": "owner earnings", "eps_cagr": "EPS", "revenue_cagr": "revenue"}
    found = {k: summary[k] for k in labels if summary.get(k) is not None}
    if not found:
        return 0.03, "no usable history; assumed 3%"
    key = min(found, key=found.__getitem__)
    g = found[key]
    long_history = summary.get("years_of_data", 0) >= 7
    haircut = 0.75 if long_history else 0.5
    cap = MAX_GROWTH if long_history else 0.10
    return (max(min(g * haircut, cap), -0.05),
            f"{haircut:.0%} of the lowest historical CAGR ({labels[key]} {g:.1%}), capped at {cap:.0%}"
            + ("" if long_history else f"; short record ({summary.get('years_of_data')}y)"))


def valuate(summary: dict[str, Any], price: float | None, fx_fin_to_trading: float,
            hurdle_rate: float, growth_override: float | None = None) -> dict[str, Any]:
    rows = summary.get("per_year", [])
    is_fin = summary.get("is_financial")
    base_key = "eps" if is_fin else "owner_earnings_per_share"
    base = _recent_avg(rows, base_key) or _recent_avg(rows, "eps")
    out: dict[str, Any] = {
        "method": "Owner-earnings DCF (10y two-stage)" if not is_fin else "Earnings DCF (10y two-stage)",
        "discount_rate": hurdle_rate,
        "price": price,
        "base_per_share_fin_ccy": base,
        "fx_fin_to_trading": fx_fin_to_trading,
    }
    if base is None or base <= 0:
        out.update(intrinsic_value=None, margin_of_safety=None, valuation_score=0.0,
                   note="No positive owner earnings, so the business can't be valued on earnings. "
                        "Buffett would put it in the too-hard pile.")
        return out

    growth, growth_note = (growth_override, "committee override") if growth_override is not None else estimate_growth(summary)
    terminal = min(0.03, hurdle_rate - 0.04)
    scenarios = {
        "bear": dcf_per_share(base, min(growth * 0.5, growth), hurdle_rate + 0.01, terminal - 0.01),
        "base": dcf_per_share(base, growth, hurdle_rate, terminal),
        "bull": dcf_per_share(base, min(growth * 1.25 if growth > 0 else growth, MAX_GROWTH + 0.03), hurdle_rate, terminal),
    }
    scenarios = {k: v * fx_fin_to_trading for k, v in scenarios.items()}
    iv = scenarios["base"]
    mos = (1 - price / iv) if price and iv > 0 else None
    base_trading = base * fx_fin_to_trading
    out.update(
        growth=growth,
        growth_note=growth_note,
        terminal_growth=terminal,
        scenarios=scenarios,
        intrinsic_value=iv,
        margin_of_safety=mos,
        buy_below=iv * (1 - settings.required_margin_of_safety),
        earnings_yield=base_trading / price if price else None,
        pe_on_owner_earnings=price / base_trading if price else None,
        valuation_score=valuation_score(mos),
    )
    return out


def valuation_score(mos: float | None) -> float:
    """0-100: −30% MoS (overvalued) → 0, +40% MoS → 100."""
    if mos is None:
        return 0.0
    return round(100 * max(0.0, min(1.0, (mos + 0.30) / 0.70)), 1)
