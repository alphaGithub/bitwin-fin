import os
import tempfile

# Isolate DB/cache before app modules import settings.
_tmp = tempfile.mkdtemp(prefix="bitwin_test_")
os.environ["BITWIN_DB_PATH"] = os.path.join(_tmp, "test.db")
os.environ["BITWIN_CACHE_DIR"] = os.path.join(_tmp, "cache")
os.environ["BITWIN_SCHEDULER"] = "0"
os.environ["BITWIN_SEC_USER_AGENT"] = ""

import pytest  # noqa: E402


def make_year(year: int, scale: float = 1.0, **over):
    base = {
        "fiscal_year": year,
        "revenue": 1000 * scale, "gross_profit": 600 * scale, "operating_income": 300 * scale,
        "ebit": 300 * scale, "net_income": 220 * scale, "pretax_income": 290 * scale, "tax_provision": 70 * scale,
        "interest_expense": 20, "equity": 1000 * scale, "total_debt": 300, "cash": 200,
        "current_assets": 500, "current_liabilities": 300, "invested_capital": 1100 * scale,
        "shares": 100.0, "diluted_shares": 100.0, "ocf": 280 * scale, "capex": -60 * scale,
        "fcf": 220 * scale, "d_and_a": 50 * scale, "dividends_paid": -100 * scale, "sbc": 5,
        "year_end_price": 40 * scale,
    }
    base.update(over)
    return base


@pytest.fixture
def wonderful_years():
    # 10 years growing ~8%/yr, ROE ~22%, low debt
    return [make_year(2015 + i, scale=1.08 ** i) for i in range(10)]


@pytest.fixture
def poor_years():
    return [make_year(2015 + i, net_income=(-50 if i % 3 == 0 else 30), operating_income=40, ebit=40,
                      total_debt=3000, cash=10, ocf=20, fcf=-40, interest_expense=60, shares=100 + 10 * i, diluted_shares=100 + 10 * i)
            for i in range(10)]
