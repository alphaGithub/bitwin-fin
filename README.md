# Bitwin Fin: a Buffett/Munger research firm in a box

A web app that researches stocks across the **10 largest economies** the way Berkshire Hathaway
would: as a firm of analysts that understand the business, judge its moat and management,
check the numbers, invert, and only then decide, with a margin of safety.

## The firm

| Analyst | What they do | Engine |
|---|---|---|
| Data Clerk | Statements, prices and FX from Yahoo Finance; 10+ years of US history from SEC EDGAR | code |
| Quant Analyst | ROE/ROIC consistency, owner earnings, cash conversion, debt, the $1 retained-earnings test, a conservative owner-earnings DCF | code |
| Business Analyst | Circle of competence: how it makes money, predictability, "too hard?" | Claude + web |
| Moat Analyst | Moat type, durability, trend, the $10 billion test | Claude + web |
| Management Analyst | Candour, capital allocation, incentives, governance and integrity | Claude + web |
| Munger's Devil's Advocate | Inversion: how we could lose money; accounting smells; our biases | Claude + web |
| Investment Committee | Weighs the file, decides **Buy / Watch / Avoid / Too hard**, writes the memo and thesis breakers | Claude (Opus) |
| Monitor | Weekdays: price against buy-below, news against thesis breakers | code + Claude (Haiku) |
| Scout | Weekly quant screen of ~2,700 index constituents; optional search for new listings | code + Claude + web |

The **grade is computed by code** (`backend/app/grading.py`). The weights are understandability 10, moat 25,
management 15, financial strength 25 and valuation 25, with hard gates: losses, too much debt, no moat,
integrity concerns, fatal flaws. The committee can make a decision *stricter*, never looser.

LLM calls go through your local **Claude Code CLI** (`claude -p`), using its existing login, so
there is no API key. Answers are cached on disk, so re-runs and resumed runs don't spend quota twice.

## Markets

US · China (Shanghai, Shenzhen, Hong Kong) · Germany · Japan · India · UK · France · Italy · Canada · Brazil.
Use Yahoo symbols: `KO`, `RELIANCE.NS`, `7203.T`, `0700.HK`, `600519.SS`, `SAP.DE`, `ULVR.L`, `MC.PA`, `RACE.MI`, `CSU.TO`, `WEGE3.SA`.

## Run it

Prerequisites: `uv`, Node 20+, the `claude` CLI logged in, and SSH access to the `@bitwin/ui` repository.

```bash
(cd backend && uv sync) && (cd frontend && npm install)
./dev.sh            # API on :8000, web app on http://localhost:5173
```

Production-style: `cd frontend && npm run build`, then run only the backend; it serves `frontend/dist`.

Tests: `cd backend && uv run pytest`. The LLM and the network are mocked in the pipeline tests.

## Configuration (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `BITWIN_SEC_USER_AGENT` | *(empty)* | e.g. `"Your Name you@example.com"`. Enables SEC EDGAR, which gives 10+ years of US statements (Yahoo alone gives ~4). |
| `BITWIN_HTTP_CONTACT` | `+http://localhost` | Contact URL/email for Wikipedia's bot policy (index constituent scraping) |
| `BITWIN_MODEL_ANALYST` / `_COMMITTEE` / `_TRIAGE` | `sonnet` / `opus` / `haiku` | Models passed to `claude --model` |
| `BITWIN_LLM_CONCURRENCY` | `3` | Parallel Claude calls |
| `BITWIN_MARGIN_OF_SAFETY` | `0.25` | Required discount to intrinsic value for a Buy |
| `BITWIN_MIN_DISCOUNT_RATE` | `0.09` | Floor under every market's discount rate |
| `BITWIN_MONITOR_AUTO_RESEARCH` | `0` | Re-research automatically when the Monitor finds material news |
| `BITWIN_SCOUT_BATCH` | `60` | Tickers screened per market per Scout run (Yahoo rate-limits) |
| `BITWIN_SCHEDULER` | `1` | Monitor weekdays 07:00; Scout Saturdays 03:00 |

## Known limits

- Free data: outside the US, Yahoo gives about 4 years of annual statements. The app flags this, and the
  analysts research the longer record on the web. Yahoo also rate-limits heavy screening.
- Banks and insurers skip the leverage and cash-flow metrics; judge them on the analysts' reports.
- This is a research aid, not investment advice.
