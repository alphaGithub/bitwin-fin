"""Builds the 'research file' text handed to the LLM analysts."""

from __future__ import annotations

from typing import Any

from app.data.clerk import CompanyData
from app.data.universe import MARKETS


def _fmt(v: Any, pct: bool = False, money: bool = False) -> str:
    if v is None:
        return "n/a"
    if pct:
        return f"{v:.1%}"
    if money:
        a = abs(v)
        for div, suf in ((1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "K")):
            if a >= div:
                return f"{v / div:,.2f}{suf}"
        return f"{v:,.2f}"
    if isinstance(v, float):
        return f"{v:,.2f}"
    return str(v)


PCT_KEYS = {"roe", "roic", "gross_margin", "operating_margin", "net_margin", "fcf_conversion"}
TABLE_COLS = ["revenue", "net_income", "owner_earnings", "fcf", "eps", "roe", "roic",
              "gross_margin", "operating_margin", "debt_to_equity", "shares"]


def company_brief(cd: CompanyData, quant: dict[str, Any], val: dict[str, Any]) -> str:
    c = cd.company
    market = MARKETS.get(c.country)
    lines = [
        f"# Research file: {c.name} ({c.ticker})",
        f"- Country/market: {market.name if market else c.country}; exchange {c.exchange}",
        f"- Sector / industry: {c.sector} / {c.industry}",
        f"- Trading currency: {c.currency}; reporting currency: {c.financial_currency}",
        f"- Price: {_fmt(c.price)} {c.currency}; market cap: {_fmt(c.market_cap, money=True)} {c.currency}"
        + (f" (≈ {_fmt(c.market_cap_usd, money=True)} USD)" if c.market_cap_usd else ""),
        f"- Website: {c.website or 'n/a'}",
    ]
    if cd.annual_report_url:
        lines.append(f"- Latest annual report (SEC): {cd.annual_report_url}")
    lines += ["", "## Business description (from data provider)", c.summary or "n/a", ""]

    lines += [f"## Financial history (reporting currency: {c.financial_currency}; ratios as %)",
              "| Year | " + " | ".join(TABLE_COLS) + " |",
              "|" + "---|" * (len(TABLE_COLS) + 1)]
    for r in quant.get("per_year", []):
        lines.append(f"| {r['year']} | " + " | ".join(
            _fmt(r.get(k), pct=k in PCT_KEYS, money=k in {"revenue", "net_income", "owner_earnings", "fcf", "shares"})
            for k in TABLE_COLS) + " |")

    summary_keys = [
        ("years_of_data", False), ("avg_roe", True), ("avg_roic", True), ("years_roe_above_15", False),
        ("avg_gross_margin", True), ("avg_operating_margin", True), ("operating_margin_stdev", True),
        ("revenue_cagr", True), ("eps_cagr", True), ("owner_earnings_cagr", True),
        ("avg_fcf_conversion", True), ("avg_capex_to_ni", True), ("loss_years", False),
        ("latest_net_debt_to_owner_earnings", False), ("latest_interest_coverage", False),
        ("share_count_cagr", True), ("avg_sbc_to_ni", True), ("strength_score", False),
    ]
    lines += ["", "## Quant Analyst summary"]
    lines += [f"- {k}: {_fmt(quant.get(k), pct=p)}" for k, p in summary_keys]
    ret = quant.get("retained_earnings_test")
    if ret:
        lines.append(f"- $1 retained-earnings test {ret['from_year']}–{ret['to_year']}: ratio {_fmt(ret.get('ratio'))} "
                     f"(retained {_fmt(ret['retained'], money=True)}, market value created "
                     f"{_fmt(ret['market_value_created'], money=True)}). {ret['note']}")
    if quant.get("flags"):
        lines += ["- Quant red flags:"] + [f"  - {f}" for f in quant["flags"]]

    lines += ["", f"## Valuation ({val.get('method')}; values per share in {c.currency})",
              f"- Base owner earnings/share (3y avg, {c.financial_currency}): {_fmt(val.get('base_per_share_fin_ccy'))}",
              f"- Growth assumption: {_fmt(val.get('growth'), pct=True)} ({val.get('growth_note', '')}); "
              f"terminal {_fmt(val.get('terminal_growth'), pct=True)}; discount rate {_fmt(val.get('discount_rate'), pct=True)}"]
    if val.get("scenarios"):
        s = val["scenarios"]
        lines.append(f"- Intrinsic value: bear {_fmt(s['bear'])} / base {_fmt(s['base'])} / bull {_fmt(s['bull'])}")
    lines += [f"- Margin of safety at current price: {_fmt(val.get('margin_of_safety'), pct=True)}",
              f"- Earnings yield on owner earnings: {_fmt(val.get('earnings_yield'), pct=True)}",
              f"- Note: {val['note']}" if val.get("note") else ""]
    return "\n".join(lines)


def reports_section(reports: dict[str, dict[str, Any]]) -> str:
    from app.agents.roles import ROLES, as_json

    parts = []
    for key, out in reports.items():
        title = ROLES[key].title if key in ROLES else key
        parts.append(f"## {title} report\n```json\n{as_json(out)}\n```")
    return "\n\n".join(parts)
