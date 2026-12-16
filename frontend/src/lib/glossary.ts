// Plain-English explanations of every investing term the app shows.
// Used by <InfoTip> / <Term> tooltips and the Glossary page.

export interface GlossaryEntry {
  term: string
  short: string // one or two sentences, shown in tooltips
  more?: string // extra detail, shown on the Glossary page
  section: GlossarySection
}

export type GlossarySection =
  | 'Grades & decisions'
  | 'Price & value'
  | 'Business quality'
  | 'Profitability'
  | 'Growth'
  | 'Cash & debt'
  | 'Valuation method'
  | 'Moat'
  | 'Research process'
  | 'Data'

export const GLOSSARY = {
  // ── Grades & decisions ────────────────────────────────────────────────
  grade: {
    term: 'Grade', section: 'Grades & decisions',
    short: 'A letter from A+ (outstanding) to F (poor) summarising a 0–100 score built from five parts: understandability, moat, management, financial strength and valuation.',
    more: 'A+ ≥ 90, A ≥ 85, A- ≥ 80, B+ ≥ 75, B ≥ 70, B- ≥ 65, C+ ≥ 60, C ≥ 55, C- ≥ 50, D ≥ 40, F below 40. Serious problems ("gates") can cap the letter however high the score is.',
  },
  score: {
    term: 'Score', section: 'Grades & decisions',
    short: 'The 0–100 total behind the grade: a weighted average of the five component scores (moat 25%, financial strength 25%, valuation 25%, management 15%, understandability 10%).',
  },
  decision: {
    term: 'Decision', section: 'Grades & decisions',
    short: 'What the firm would do: Buy (great business, cheap enough), Watch (great business, wait for a lower price), Avoid (not a business we want) or Too hard (we can’t predict it well enough).',
  },
  buy: { term: 'Buy', section: 'Grades & decisions', short: 'A high-quality business trading at least 25% below our estimate of its value.' },
  watch: { term: 'Watch', section: 'Grades & decisions', short: 'A good business, but the price is too high today. Keep it on the list and wait patiently for a better price.' },
  avoid: { term: 'Avoid', section: 'Grades & decisions', short: 'The business itself doesn’t meet our standards (weak economics, no moat, poor management or too much risk) at any price.' },
  too_hard: {
    term: 'Too hard', section: 'Grades & decisions',
    short: 'Outside our “circle of competence”: we can’t confidently predict how this business will look in 10 years, so we pass. Buffett keeps a “too hard” pile and is happy to use it.',
  },
  quality: {
    term: 'Quality score', section: 'Grades & decisions',
    short: 'How good the business is, ignoring price: the average of understandability, moat, management and financial strength. Above 70 is a business Buffett might want to own.',
  },
  gates: {
    term: 'Gates', section: 'Grades & decisions',
    short: 'Hard rules that cap a grade however good the rest looks: losses in 3+ years, net debt over 4 years of earnings, or no moat cap it at C; an integrity concern or fatal flaw caps it at D.',
  },
  conviction: { term: 'Conviction', section: 'Grades & decisions', short: 'How confident the investment committee is in its decision: low, medium or high.' },

  // ── Price & value ─────────────────────────────────────────────────────
  price: { term: 'Price', section: 'Price & value', short: 'The latest market price per share, in the currency the stock trades in.' },
  intrinsic_value: {
    term: 'Intrinsic value', section: 'Price & value',
    short: 'Our estimate of what one share is really worth, based on the cash the business should produce in the future, not on what the market is paying today.',
    more: 'Buffett: “Intrinsic value is the discounted value of the cash that can be taken out of a business during its remaining life.” It is an estimate, which is why we insist on a margin of safety.',
  },
  buy_below: {
    term: 'Buy-below price', section: 'Price & value',
    short: 'The highest price we’d pay: intrinsic value minus a 25% margin of safety. If you set your own target, or the committee sets a lower price, that is used instead.',
  },
  mos: {
    term: 'Margin of safety (MoS)', section: 'Price & value',
    short: 'How far the price is below our estimate of value. +30% means you pay 70 for something worth 100; a negative number means the stock costs more than we think it’s worth.',
    more: 'Formula: 1 − price ÷ intrinsic value. Estimates can be wrong, so Buffett and Graham only buy with a cushion. We require at least 25%. Very overpriced stocks are shown as “price N× value”.',
  },
  mos_at_grading: {
    term: 'Margin of safety when graded', section: 'Price & value',
    short: 'The margin of safety at the price on the day the research was done. Today’s price, and so today’s margin, may be different.',
  },
  market_cap: {
    term: 'Market cap', section: 'Price & value',
    short: 'Market capitalisation: the price of the whole company (share price × number of shares). Shown in US dollars so companies from different countries compare easily.',
  },
  target_price: { term: 'Your target', section: 'Price & value', short: 'A buy-below price you set yourself. It overrides the firm’s price for alerts.' },

  // ── Business quality ──────────────────────────────────────────────────
  understandability: {
    term: 'Understandability', section: 'Business quality',
    short: 'How simple and predictable the business is (0–100). Buffett only invests in businesses he understands and whose next 10 years he can roughly foresee.',
  },
  circle_of_competence: {
    term: 'Circle of competence', section: 'Business quality',
    short: 'The set of businesses you genuinely understand. Knowing where its edge is matters more than how big it is: stay inside it.',
  },
  moat_score: {
    term: 'Moat score', section: 'Business quality',
    short: 'How strong and lasting the company’s protection from competitors is (0–100). 85+ is rare and world-class; below 30 means no real moat.',
  },
  management: {
    term: 'Management score', section: 'Business quality',
    short: 'How able and honest the leaders are (0–100): do they tell shareholders the truth, spend profits wisely, and own a meaningful stake themselves?',
  },
  financial_strength: {
    term: 'Financial strength', section: 'Business quality',
    short: 'A 0–100 score computed from the financial statements: returns on capital, margins, how much profit turns into cash, debt, growth and share dilution.',
  },
  valuation_score: {
    term: 'Valuation score', section: 'Business quality',
    short: 'How cheap the stock is versus our value estimate (0–100). 100 = a margin of safety of 40% or more; 0 = priced 30% or more above value.',
  },
  capital_allocation: {
    term: 'Capital allocation', section: 'Business quality',
    short: 'What management does with the profits: reinvest, buy other companies, buy back shares, pay dividends or pay down debt. Buffett sees this as a CEO’s most important job.',
  },
  insider_ownership: {
    term: 'Insider ownership', section: 'Business quality',
    short: 'How much of the company its executives and founders own. When they own a lot, their interests line up with yours.',
  },
  candor: { term: 'Candour', section: 'Business quality', short: 'Whether management tells shareholders the plain truth, including mistakes and bad news, rather than spin.' },

  // ── Profitability ─────────────────────────────────────────────────────
  roe: {
    term: 'ROE (return on equity)', section: 'Profitability',
    short: 'Yearly profit ÷ the shareholders’ money in the business. Buffett likes ROE of 15% or more, year after year, achieved without much debt.',
  },
  years_roe_15: { term: 'Years ROE ≥ 15%', section: 'Profitability', short: 'In how many of the years we have data for the company earned at least 15% on shareholders’ money. Consistency matters more than one great year.' },
  roic: {
    term: 'ROIC (return on invested capital)', section: 'Profitability',
    short: 'After-tax operating profit ÷ all the money invested in the business (shareholders’ money plus debt, minus spare cash). Shows how well it turns capital into more capital, whatever the debt level.',
  },
  gross_margin: { term: 'Gross margin', section: 'Profitability', short: 'Share of each sale left after paying the direct cost of making the product. High, stable gross margins often signal pricing power.' },
  operating_margin: { term: 'Operating margin', section: 'Profitability', short: 'Share of each sale left as profit after all running costs (production, salaries, marketing), before interest and tax.' },
  net_margin: { term: 'Net margin', section: 'Profitability', short: 'Share of each sale that ends up as final profit after every cost, interest and tax.' },
  eps: { term: 'EPS (earnings per share)', section: 'Profitability', short: 'Net profit divided by the number of shares: your slice of the yearly profit for each share you own.' },
  net_income: { term: 'Net income', section: 'Profitability', short: 'The accounting profit after all costs, interest and taxes.' },
  revenue: { term: 'Revenue', section: 'Profitability', short: 'Total sales: all the money customers paid the company during the year.' },

  // ── Growth ────────────────────────────────────────────────────────────
  cagr: { term: 'CAGR', section: 'Growth', short: 'Compound annual growth rate: the steady yearly growth that would take the first year’s number to the last year’s number.' },
  revenue_cagr: { term: 'Revenue CAGR', section: 'Growth', short: 'Average yearly growth in sales over the years we have data for.' },
  owner_earnings_cagr: { term: 'Owner earnings CAGR', section: 'Growth', short: 'Average yearly growth in owner earnings (real cash profit) over the period.' },
  share_count_change: {
    term: 'Share count change per year', section: 'Growth',
    short: 'Negative means the company is buying back its own shares, so your slice grows. Positive means it is issuing new shares (dilution), so your slice shrinks.',
  },

  // ── Cash & debt ───────────────────────────────────────────────────────
  owner_earnings: {
    term: 'Owner earnings', section: 'Cash & debt',
    short: 'Buffett’s measure of real profit: net income + depreciation − the spending needed just to keep the business running. It is the cash an owner could take out each year.',
  },
  fcf: { term: 'FCF (free cash flow)', section: 'Cash & debt', short: 'Cash generated by operations minus money spent on equipment and buildings (capex). It is what is left for dividends, buybacks, debt repayment or growth.' },
  fcf_conversion: { term: 'FCF ÷ net income', section: 'Cash & debt', short: 'How much of the reported profit shows up as real cash. Near 100% is healthy; well below that can mean profits are tied up or exaggerated.' },
  capex_to_ni: { term: 'Capex ÷ net income', section: 'Cash & debt', short: 'How much of its profit the company must spend on equipment and buildings. Low means an asset-light business that throws off cash, which Buffett loves.' },
  net_debt_to_oe: {
    term: 'Net debt ÷ owner earnings', section: 'Cash & debt',
    short: 'How many years of owner earnings it would take to repay all debt (minus cash). Under 3 is comfortable, over 4 is a red flag, and negative means the company has more cash than debt.',
  },
  interest_coverage: { term: 'Interest coverage', section: 'Cash & debt', short: 'Operating profit ÷ interest payments. 10× means profits cover the interest bill ten times over; under 3× is risky.' },
  debt_to_equity: { term: 'Debt ÷ equity', section: 'Cash & debt', short: 'Borrowed money compared with shareholders’ money. Lower is safer; Buffett prefers businesses that need little debt.' },
  shares: { term: 'Shares', section: 'Cash & debt', short: 'Number of shares outstanding. A falling count means buybacks; a rising count means dilution.' },
  retained_test: {
    term: '$1 retained-earnings test', section: 'Cash & debt',
    short: 'Buffett’s test: for every $1 of profit the company kept (instead of paying it out), did it create at least $1 of extra market value? Above 1 is good.',
  },

  // ── Valuation method ──────────────────────────────────────────────────
  dcf: {
    term: 'DCF (discounted cash flow)', section: 'Valuation method',
    short: 'A way to value a business: estimate the cash it will produce over the next 10 years and beyond, then convert those future amounts into today’s money.',
    more: 'Money in the future is worth less than money now, so each future year is “discounted” using the discount rate. We use owner earnings, conservative growth, and a growth rate that fades over 10 years.',
  },
  growth_assumption: { term: 'Growth (years 1–10)', section: 'Valuation method', short: 'How fast we assume owner earnings grow at first. We deliberately take the lowest historical growth rate and cut it, so we don’t overpay for optimism.' },
  terminal_growth: { term: 'Terminal growth', section: 'Valuation method', short: 'The slow, permanent growth we assume after year 10 (about inflation). No business grows fast forever.' },
  discount_rate: {
    term: 'Discount rate', section: 'Valuation method',
    short: 'The minimum yearly return we demand. A higher rate gives a lower, more conservative value. It is set per country (higher where inflation is high) and is never below 9%.',
  },
  earnings_yield: { term: 'Earnings yield', section: 'Valuation method', short: 'Owner earnings per share ÷ price: like the interest rate you “earn” by owning the business. Compare it with what government bonds pay.' },
  p_oe: { term: 'Price ÷ owner earnings', section: 'Valuation method', short: 'How many years of today’s owner earnings you pay for when you buy the stock. Like a P/E ratio, but using real cash profit. Lower is cheaper.' },
  scenarios: { term: 'Bear / base / bull', section: 'Valuation method', short: 'Pessimistic, middle and optimistic value estimates. Bear uses half the growth and a higher discount rate; bull uses 25% more growth.' },
  committee_view: { term: 'Committee’s valuation view', section: 'Valuation method', short: 'The investment committee’s own take on what the business is worth, and why it agrees or disagrees with the formula.' },

  // ── Moat ──────────────────────────────────────────────────────────────
  moat: {
    term: 'Moat', section: 'Moat',
    short: 'A lasting competitive advantage that protects profits from rivals, like a moat around a castle. Examples: a loved brand, high switching costs, network effects, lowest costs.',
  },
  moat_type: { term: 'Moat type', section: 'Moat', short: 'The main source of the advantage: brand, switching costs, network effects, cost advantage, intangibles (patents, licences) or efficient scale.' },
  brand: { term: 'Brand', section: 'Moat', short: 'Customers pay more, or choose it automatically, because of the name (e.g. Coca-Cola).' },
  switching_costs: { term: 'Switching costs', section: 'Moat', short: 'Leaving is painful, costly or risky for customers, so they stay (e.g. core business software).' },
  network_effects: { term: 'Network effects', section: 'Moat', short: 'The product gets more valuable as more people use it (e.g. payment networks, marketplaces).' },
  cost_advantage: { term: 'Cost advantage', section: 'Moat', short: 'The company can make or deliver the product cheaper than anyone else, through scale, location or process.' },
  intangibles: { term: 'Intangibles', section: 'Moat', short: 'Patents, licences, regulatory approvals or exclusive rights that keep competitors out.' },
  efficient_scale: { term: 'Efficient scale', section: 'Moat', short: 'The market only supports one or a few players profitably, so newcomers stay away (e.g. a railway, an airport).' },
  moat_trend: { term: 'Moat trend', section: 'Moat', short: 'Is the advantage getting stronger (widening), holding (stable) or eroding (narrowing)? Buffett wants widening moats.' },
  durability: { term: 'Durability', section: 'Moat', short: 'Roughly how many years the analyst expects the advantage to last.' },
  ten_billion_test: { term: 'The $10 billion test', section: 'Moat', short: 'Buffett’s question: if a competitor were handed $10 billion, could it seriously hurt this business? If not, the moat is real.' },

  // ── Research process ──────────────────────────────────────────────────
  thesis: { term: 'Thesis', section: 'Research process', short: 'The short, plain-language reason to own (or not own) the business.' },
  thesis_breakers: {
    term: 'Thesis breakers', section: 'Research process',
    short: 'Specific events that would prove the investment case wrong (e.g. “volumes fall 3 years running”). The Monitor watches the news for them and alerts you.',
  },
  inversion: {
    term: 'Inversion', section: 'Research process',
    short: 'Munger’s habit of solving problems backwards: instead of asking “why will this succeed?”, ask “how could this fail and lose us money?”, then avoid those things.',
  },
  fin_adjustment: { term: 'Adjustment to financial score', section: 'Research process', short: 'Points the Devil’s Advocate adds or removes (−30 to +10) from the financial strength score, for things the raw numbers miss, such as aggressive accounting.' },
  fatal_flaw: { term: 'Fatal flaw', section: 'Research process', short: 'A problem serious enough to avoid the company at any price (e.g. fraud, or a business model that is about to break).' },
  accounting_smells: { term: 'Accounting smells', section: 'Research process', short: 'Warning signs in the books: profits far above cash flow, swelling receivables, frequent “one-off” charges, auditor changes and the like.' },
  biases: { term: 'Biases', section: 'Research process', short: 'Thinking traps (overconfidence, following the crowd, falling in love with a story) that could make us too optimistic. Munger catalogued 25 of them.' },
  failure_likelihood: { term: 'Likelihood / impact', section: 'Research process', short: 'How probable a failure scenario is, and how badly it would hurt the value of the business if it happened.' },
  quant_screen: { term: 'Quant screen', section: 'Research process', short: 'An automatic filter on the numbers only: at least 3 years of data, no losses, ROE ≥ 15% in most years, modest debt, and a financial strength score of 60+.' },
  new_listing: { term: 'New listing', section: 'Research process', short: 'A company that went public recently (IPO or spin-off), found by the Scout using web search.' },
  strength_prescreen: { term: 'Strength', section: 'Research process', short: 'The financial strength score (0–100) the company got in the Scout’s quant screen.' },
  research_run: { term: 'Research run', section: 'Research process', short: 'One full pass of a company through the firm: Data Clerk → Quant → Business, Moat and Management analysts → Devil’s Advocate → Committee → Grade.' },
  claude_calls: { term: 'Claude calls', section: 'Research process', short: 'How many times the run asked Claude (your Claude subscription). Cached answers are reused for free.' },
  cached: { term: 'Cached', section: 'Research process', short: 'This step reused an earlier identical answer instead of asking Claude again, so it cost nothing.' },
  monitor: { term: 'Monitor', section: 'Research process', short: 'Runs every weekday: checks watchlist prices against buy-below prices and reads the news for thesis breakers.' },
  coverage: { term: 'Coverage', section: 'Research process', short: 'Every company the firm has researched and graded, whether or not it is on your watchlist.' },
  watchlist: { term: 'Watchlist', section: 'Research process', short: 'Companies you own or want to buy at the right price. The Monitor watches these for you.' },

  // ── Data ──────────────────────────────────────────────────────────────
  ticker: {
    term: 'Ticker', section: 'Data',
    short: 'The short code that identifies a company’s shares on an exchange, like KO for Coca-Cola. Outside the US, an ending names the exchange: RELIANCE.NS (India), 7203.T (Japan), 0700.HK (Hong Kong).',
    more: 'Endings: none = US, .NS/.BO = India, .T = Japan, .HK = Hong Kong, .SS/.SZ = Shanghai/Shenzhen, .DE = Germany, .L = UK, .PA = France, .MI = Italy, .TO = Canada, .SA = Brazil.',
  },
  exchange: { term: 'Exchange', section: 'Data', short: 'The marketplace where shares are bought and sold, e.g. the New York Stock Exchange, India’s NSE or the Tokyo Stock Exchange.' },
  reporting_currency: { term: 'Reporting vs trading currency', section: 'Data', short: 'Companies report results in one currency (e.g. Tencent in Chinese yuan) but may trade in another (Hong Kong dollars). We convert before comparing value with price.' },
  fiscal_year: { term: 'FY (fiscal year)', section: 'Data', short: 'The company’s accounting year. It doesn’t always end in December (Indian and Japanese firms often end in March).' },
  years_of_data: { term: 'Years of statements', section: 'Data', short: 'How many years of annual financial statements we have. Free sources give about 4 years outside the US; Buffett would want 10, so treat short records with care.' },
  financial_company: { term: 'Financial company', section: 'Data', short: 'Banks and insurers borrow and lend as their business, so debt and cash-flow ratios don’t mean the same thing; those metrics are skipped for them.' },
} satisfies Record<string, GlossaryEntry>

export type GlossaryKey = keyof typeof GLOSSARY

export const SECTIONS: GlossarySection[] = [
  'Grades & decisions', 'Price & value', 'Business quality', 'Profitability', 'Growth',
  'Cash & debt', 'Valuation method', 'Moat', 'Research process', 'Data',
]
