import {
  Alert, Badge, Button, Card, Link, Progress, SegmentedControl, Skeleton, Tabs, Text, Tooltip,
} from '@bitwin/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, EyeOff, Radar, RefreshCw } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { api, type PerYear, type QuantReport, type Report, type Source } from '../api'
import { DecisionBadge, GradeBadge, MosBadge } from '../components/badges'
import { EarningsChart, PriceChart, ReturnsChart } from '../components/charts'
import { DataTable } from '../components/DataTable'
import { Markdown } from '../components/Markdown'
import { RunProgress } from '../components/RunProgress'
import { StatTile } from '../components/StatTile'
import { InfoTip, Term } from '../components/Term'
import type { GlossaryKey } from '../lib/glossary'
import { ago, compact, COUNTRY, flag, money, num, pct } from '../lib/format'

const COMPONENT_TERM: Record<string, GlossaryKey> = {
  understandability: 'understandability', moat: 'moat_score', management: 'management',
  financial_strength: 'financial_strength', valuation: 'valuation_score',
}
const COMPONENT_LABEL: Record<string, string> = {
  understandability: 'Understandability', moat: 'Moat', management: 'Management',
  financial_strength: 'Financial strength', valuation: 'Valuation',
}
const WEIGHT: Record<string, number> = { understandability: 10, moat: 25, management: 15, financial_strength: 25, valuation: 25 }

export function Company() {
  const { ticker = '' } = useParams()
  const [params] = useSearchParams()
  const runParam = params.get('run') ? Number(params.get('run')) : undefined
  const qc = useQueryClient()

  const company = useQuery({ queryKey: ['company', ticker], queryFn: () => api.company(ticker), retry: false })
  const report = useQuery({ queryKey: ['report', ticker, runParam], queryFn: () => api.report(ticker, runParam), retry: false })
  const liveQuant = useQuery({ queryKey: ['quant', ticker], queryFn: () => api.quant(ticker), enabled: report.isError, staleTime: 600_000 })
  const prices = useQuery({ queryKey: ['prices', ticker], queryFn: () => api.prices(ticker), staleTime: 3_600_000 })

  const research = useMutation({
    mutationFn: (fresh: boolean) => api.startResearch(ticker, fresh),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['company', ticker] }); qc.invalidateQueries({ queryKey: ['report', ticker] }) },
  })
  const toggleWatch = useMutation({
    mutationFn: async (): Promise<unknown> => (company.data?.in_watchlist ? api.removeFromWatchlist(ticker) : api.addToWatchlist(ticker)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['company', ticker] }); qc.invalidateQueries({ queryKey: ['watchlist'] }) },
  })

  const c = company.data
  const r = report.data
  const activeRun = research.data?.run_id
    ?? (c?.last_run && ['running', 'queued'].includes(c.last_run.status) ? c.last_run.id : undefined)
    ?? (r?.run.status === 'failed' ? r.run.id : undefined)

  if (company.isLoading) return <Skeleton height={320} />
  if (company.error) {
    return (
      <Alert tone="warning" title={`${ticker} isn't covered yet`}
        actions={<Button size="sm" onClick={() => research.mutate(false)} isLoading={research.isPending}>Research it</Button>}>
        {(company.error as Error).message}
      </Alert>
    )
  }
  if (!c) return null

  const grade = r?.grade
  const quant = r?.reports.quant ?? liveQuant.data
  const committee = r?.reports.committee

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Text size="sm" tone="muted">{flag(c.country)} {COUNTRY[c.country]?.name ?? c.country} · {c.company.exchange} · {c.sector} / {c.company.industry}</Text>
          <h1 className="text-h2 font-semibold">{c.name} <span className="text-foreground-muted">{c.ticker}</span></h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <GradeBadge letter={grade?.letter} score={grade?.score} />
            <DecisionBadge decision={grade?.decision} />
            {committee?.conviction && <Term k="conviction"><Badge size="md" appearance="outline">{committee.conviction} conviction</Badge></Term>}
            {grade && <Text size="xs" tone="muted">graded {ago(grade.created_at)}</Text>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" leftIcon={c.in_watchlist ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            onClick={() => toggleWatch.mutate()} isLoading={toggleWatch.isPending}>
            {c.in_watchlist ? 'Unwatch' : 'Watch'}
          </Button>
          <Tooltip content="Re-fetch data and re-ask every analyst (ignores cached answers)">
            <Button variant="outline" leftIcon={<RefreshCw className="h-4 w-4" />} onClick={() => research.mutate(true)} disabled={!!activeRun && !r?.run.error}>Fresh</Button>
          </Tooltip>
          <Button leftIcon={<Radar className="h-4 w-4" />} onClick={() => research.mutate(false)} isLoading={research.isPending}
            disabled={!!activeRun && r?.run.status !== 'failed'}>Research</Button>
        </div>
      </div>

      {/* Key numbers */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile label={<Term k="price" />} value={money(c.price)} hint={<>{c.currency} · <Term k="market_cap">mkt cap</Term> {compact(c.market_cap_usd, '$')}</>} />
        <StatTile label={<Term k="intrinsic_value" />} value={money(grade?.intrinsic_value ?? quant?.valuation.intrinsic_value)}
          hint={grade ? <Term k="dcf">{quant?.valuation.method}</Term> : <Term k="dcf">Formula estimate, before the committee</Term>} />
        <StatTile label={<Term k="buy_below">Buy below</Term>} value={money(c.buy_below ?? quant?.valuation.buy_below)}
          hint={c.target_price ? 'Your own target' : 'Intrinsic value minus a 25% safety cushion'} />
        <StatTile label={<Term k="mos">Margin of safety</Term>} value={<MosBadge value={c.live_margin_of_safety ?? quant?.valuation.margin_of_safety} size="md" />} hint="At today's price; negative means overpriced" />
        <StatTile label={<Term k="financial_strength" />} value={num(quant?.quality.strength_score, 0)} hint={<Term k="years_of_data">{`${quant?.quality.years_of_data ?? 0} years of statements`}</Term>} />
      </div>

      {activeRun && <RunProgress runId={activeRun} ticker={ticker} />}

      {!r && !activeRun && (
        <Alert tone="info" title="No research yet"
          actions={<Button size="sm" onClick={() => research.mutate(false)}>Start research</Button>}>
          The firm hasn't looked at {c.name} yet. A run takes a few minutes and makes about six Claude calls.
          The Quant Analyst's numbers below are free and already available.
        </Alert>
      )}

      {!r && quant && (
        <Tabs defaultValue="financials" variant="underline">
          <Tabs.List>
            <Tabs.Trigger value="financials">Financials</Tabs.Trigger>
            <Tabs.Trigger value="valuation">Valuation</Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="financials" className="pt-5"><FinancialsTab quant={quant} /></Tabs.Content>
          <Tabs.Content value="valuation" className="pt-5">
            <ValuationTab quant={quant} prices={prices.data ?? []} currency={c.currency} buyBelow={c.buy_below ?? quant.valuation.buy_below ?? null} />
          </Tabs.Content>
        </Tabs>
      )}

      {r && (
        <Tabs defaultValue="memo" variant="underline">
          <Tabs.List>
            <Tabs.Trigger value="memo">Committee memo</Tabs.Trigger>
            <Tabs.Trigger value="financials">Financials</Tabs.Trigger>
            <Tabs.Trigger value="valuation">Valuation</Tabs.Trigger>
            <Tabs.Trigger value="business">Business</Tabs.Trigger>
            <Tabs.Trigger value="moat">Moat</Tabs.Trigger>
            <Tabs.Trigger value="management">Management</Tabs.Trigger>
            <Tabs.Trigger value="devil">Devil's advocate (risks)</Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="memo" className="pt-5"><MemoTab r={r} /></Tabs.Content>
          <Tabs.Content value="financials" className="pt-5"><FinancialsTab quant={quant} /></Tabs.Content>
          <Tabs.Content value="valuation" className="pt-5">
            <ValuationTab quant={quant} prices={prices.data ?? []} currency={c.currency} buyBelow={c.buy_below} />
          </Tabs.Content>
          <Tabs.Content value="business" className="pt-5"><BusinessTab r={r} /></Tabs.Content>
          <Tabs.Content value="moat" className="pt-5"><MoatTab r={r} /></Tabs.Content>
          <Tabs.Content value="management" className="pt-5"><ManagementTab r={r} /></Tabs.Content>
          <Tabs.Content value="devil" className="pt-5"><DevilTab r={r} /></Tabs.Content>
        </Tabs>
      )}

      <Card padding="md">
        <Card.Header title="About" />
        <Text size="sm" className="mt-2 leading-relaxed">{c.company.summary || 'No description available.'}</Text>
        {c.company.website && <Link href={c.company.website} external size="sm" className="mt-2 inline-block">{c.company.website}</Link>}
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ tabs -- */

function Section({ title, children, action }: { title: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <Card padding="md">
      <Card.Header title={title} action={action} />
      <div className="mt-3">{children}</div>
    </Card>
  )
}

function Bullets({ items, empty = 'None noted.' }: { items?: string[]; empty?: string }) {
  if (!items?.length) return <Text size="sm" tone="muted">{empty}</Text>
  return <ul className="list-disc space-y-1 pl-5 text-body-sm">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
}

function Sources({ sources }: { sources?: Source[] }) {
  if (!sources?.length) return null
  return (
    <div className="mt-4 border-t border-border pt-3">
      <Text size="xs" tone="muted" weight="medium">Sources</Text>
      <ul className="mt-1 space-y-0.5">
        {sources.map((s, i) => <li key={i}><Link href={s.url} external size="sm" tone="muted">{s.title || s.url}</Link></li>)}
      </ul>
    </div>
  )
}

function ScoreLine({ label, value, weight, term }: { label: string; value: number; weight?: number; term?: GlossaryKey }) {
  const tone = value >= 70 ? 'success' : value >= 50 ? 'primary' : value >= 35 ? 'warning' : 'error'
  return (
    <div>
      <div className="mb-1 flex justify-between text-body-sm">
        <span className="inline-flex items-center gap-1">{label}{weight != null && <span className="text-foreground-muted"> · {weight}% of grade</span>}{term && <InfoTip term={term} />}</span>
        <span className="font-medium tabular-nums">{value.toFixed(0)}</span>
      </div>
      <Progress value={value} max={100} size="sm" tone={tone} aria-label={`${label} score`} />
    </div>
  )
}

function MemoTab({ r }: { r: Report }) {
  const cm = r.reports.committee
  const g = r.grade
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex flex-col gap-6">
        {cm?.thesis && <Alert tone="primary" title={<Term k="thesis" />} icon={false}><Text size="sm">{cm.thesis}</Text></Alert>}
        <Section title="Memo from the chair">{cm ? <Markdown>{cm.memo_md}</Markdown> : <Text tone="muted">The committee hasn't met yet.</Text>}</Section>
        <div className="grid gap-6 md:grid-cols-2">
          <Section title="Key strengths"><Bullets items={cm?.key_strengths} /></Section>
          <Section title="Key risks"><Bullets items={cm?.key_risks} /></Section>
        </div>
        <Section title={<Term k="thesis_breakers">Thesis breakers: the Monitor watches for these</Term>}><Bullets items={cm?.thesis_breakers} /></Section>
      </div>
      <div className="flex flex-col gap-6">
        {g && (
          <Section title={<Term k="score">Scorecard</Term>}>
            <div className="flex flex-col gap-3">
              {Object.keys(COMPONENT_LABEL).map((k) => <ScoreLine key={k} label={COMPONENT_LABEL[k]} value={g.components[k] ?? 0} weight={WEIGHT[k]} term={COMPONENT_TERM[k]} />)}
            </div>
            <div className="mt-4 flex justify-between border-t border-border pt-3 text-body-sm">
              <Term k="grade">Total score → grade</Term><span className="font-semibold">{g.score.toFixed(1)} → {g.letter}</span>
            </div>
            {g.gates.length > 0 && (
              <div className="mt-3 flex flex-col gap-1.5">
                <Text size="xs" tone="muted" as="div"><Term k="gates">Rules applied</Term></Text>
                {g.gates.map((x) => <Badge key={x} tone={x.startsWith('Capped') ? 'error' : 'warning'} size="sm" className="whitespace-normal text-left">{x}</Badge>)}
              </div>
            )}
          </Section>
        )}
        {cm?.valuation_assumptions && <Section title={<Term k="committee_view" />}><Text size="sm">{cm.valuation_assumptions}</Text></Section>}
        {r.grade_history.length > 1 && (
          <Section title="Grade history">
            <div className="flex flex-col gap-1.5 text-body-sm">
              {[...r.grade_history].reverse().map((h) => (
                <div key={h.run_id} className="flex items-center justify-between">
                  <span className="text-foreground-muted">{new Date(h.created_at).toLocaleDateString()}</span>
                  <span className="flex gap-1"><GradeBadge letter={h.letter} score={h.score} size="sm" /><DecisionBadge decision={h.decision} size="sm" /></span>
                </div>
              ))}
            </div>
          </Section>
        )}
      </div>
    </div>
  )
}

const FIN_COLS: { key: string; label: string; term?: GlossaryKey; fmt: (v: number | null) => string }[] = [
  { key: 'revenue', term: 'revenue', label: 'Revenue', fmt: (v) => compact(v) },
  { key: 'net_income', term: 'net_income', label: 'Net income', fmt: (v) => compact(v) },
  { key: 'owner_earnings', term: 'owner_earnings', label: 'Owner earnings', fmt: (v) => compact(v) },
  { key: 'fcf', term: 'fcf', label: 'FCF', fmt: (v) => compact(v) },
  { key: 'eps', term: 'eps', label: 'EPS', fmt: (v) => num(v, 2) },
  { key: 'roe', term: 'roe', label: 'ROE', fmt: (v) => pct(v, 1) },
  { key: 'roic', term: 'roic', label: 'ROIC', fmt: (v) => pct(v, 1) },
  { key: 'gross_margin', term: 'gross_margin', label: 'Gross margin', fmt: (v) => pct(v, 1) },
  { key: 'operating_margin', term: 'operating_margin', label: 'Op. margin', fmt: (v) => pct(v, 1) },
  { key: 'debt_to_equity', term: 'debt_to_equity', label: 'Debt/equity', fmt: (v) => num(v, 2) },
  { key: 'shares', term: 'shares', label: 'Shares', fmt: (v) => compact(v) },
]

function FinancialsTab({ quant: q }: { quant?: QuantReport }) {
  const [view, setView] = useState('chart')
  const rows: PerYear[] = q?.quality.per_year ?? []
  const ccy = q?.financial_currency ?? ''
  const s = q?.quality as Record<string, unknown> | undefined
  const ret = q?.quality.retained_earnings_test
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <Text size="sm" tone="muted" as="div"><Term k="reporting_currency">Reporting currency {ccy}.</Term> {q?.quality.years_of_data ?? 0} fiscal years from Yahoo Finance{q && q.quality.years_of_data > 5 ? ' / SEC EDGAR' : ''}.</Text>
        <SegmentedControl size="sm" value={view} onValueChange={setView} options={[{ value: 'chart', label: 'Charts' }, { value: 'table', label: 'Table' }]} />
      </div>
      {view === 'chart' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Section title={<Term k="owner_earnings">{`Earnings power (${ccy})`}</Term>}>{rows.length ? <EarningsChart rows={rows} currency={ccy} /> : <Text tone="muted">No data</Text>}</Section>
          <Section title={<Term k="roic">Returns on capital</Term>}>{rows.length ? <ReturnsChart rows={rows} /> : <Text tone="muted">No data</Text>}</Section>
        </div>
      ) : (
        <DataTable rows={rows} rowKey={(x) => x.year} columns={[
          { key: 'year', header: <Term k="fiscal_year">FY</Term>, cell: (x) => <span className="font-medium">{x.year}</span> },
          ...FIN_COLS.map((c) => ({ key: c.key, header: c.term ? <Term k={c.term}>{c.label}</Term> : c.label, align: 'right' as const, cell: (x: PerYear) => <span className="tabular-nums">{c.fmt(x[c.key])}</span> })),
        ]} />
      )}
      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Long-run economics">
          <dl className="grid grid-cols-2 gap-y-1.5 text-body-sm">
            {([
              ['Average ROE', 'roe', pct(s?.avg_roe as number, 1)],
              ['Years ROE ≥ 15%', 'years_roe_15', `${s?.years_roe_above_15 ?? '—'} / ${s?.years_of_data ?? '—'}`],
              ['Average ROIC', 'roic', pct(s?.avg_roic as number, 1)],
              ['Revenue growth per year', 'revenue_cagr', pct(s?.revenue_cagr as number, 1)],
              ['Owner earnings growth per year', 'owner_earnings_cagr', pct(s?.owner_earnings_cagr as number, 1)],
              ['FCF ÷ net income', 'fcf_conversion', pct(s?.avg_fcf_conversion as number)],
              ['Capex ÷ net income', 'capex_to_ni', pct(s?.avg_capex_to_ni as number)],
              ['Net debt ÷ owner earnings', 'net_debt_to_oe', num(s?.latest_net_debt_to_owner_earnings as number, 1)],
              ['Interest coverage', 'interest_coverage', s?.latest_interest_coverage != null ? `${num(s.latest_interest_coverage as number, 1)}×` : '—'],
              ['Share count change / yr', 'share_count_change', pct(s?.share_count_cagr as number, 1)],
            ] as [string, GlossaryKey, string][]).map(([k, t, v]) => <Fragment key={k}><dt className="text-foreground-muted"><Term k={t}>{k}</Term></dt><dd className="text-right tabular-nums">{v}</dd></Fragment>)}
          </dl>
          {ret && (
            <Text size="xs" tone="muted" className="mt-3">
              <Term k="retained_test">$1 test</Term> {ret.from_year}–{ret.to_year}: each $1 retained became ${num(ret.ratio, 2)} of market value. {ret.note}
            </Text>
          )}
        </Section>
        <Section title="Quant red flags"><Bullets items={q?.quality.flags} empty="No red flags in the numbers." /></Section>
      </div>
    </div>
  )
}

function ValuationTab({ quant, prices, currency, buyBelow }: { quant?: QuantReport; prices: { date: string; close: number }[]; currency: string; buyBelow: number | null }) {
  const v = quant?.valuation
  if (!v) return <Text tone="muted">No valuation.</Text>
  return (
    <div className="flex flex-col gap-6">
      <Section title={<Term k="intrinsic_value">{`Price vs intrinsic value (${currency})`}</Term>}>
        {prices.length ? <PriceChart data={prices} intrinsic={v.intrinsic_value} buyBelow={buyBelow} currency={currency} /> : <Skeleton height={280} />}
      </Section>
      {v.note && <Alert tone="warning">{v.note}</Alert>}
      {v.scenarios && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <StatTile label={<Term k="scenarios">Bear case (pessimistic)</Term>} value={money(v.scenarios.bear)} hint="Half the growth, 1 point higher discount rate" />
          <StatTile label={<Term k="scenarios">Base case (our estimate)</Term>} value={money(v.scenarios.base)} hint={<Term k="dcf">{v.method}</Term>} />
          <StatTile label={<Term k="scenarios">Bull case (optimistic)</Term>} value={money(v.scenarios.bull)} hint="25% more growth" />
        </div>
      )}
      <Section title={<Term k="dcf">Assumptions behind the value</Term>}>
        <dl className="grid grid-cols-2 gap-y-1.5 text-body-sm md:grid-cols-4">
          <dt className="text-foreground-muted"><Term k="growth_assumption">Growth (yrs 1–10)</Term></dt><dd className="tabular-nums">{pct(v.growth, 1)}</dd>
          <dt className="text-foreground-muted"><Term k="terminal_growth">Terminal growth</Term></dt><dd className="tabular-nums">{pct(v.terminal_growth, 1)}</dd>
          <dt className="text-foreground-muted"><Term k="discount_rate">Discount rate</Term></dt><dd className="tabular-nums">{pct(v.discount_rate, 1)}</dd>
          <dt className="text-foreground-muted"><Term k="earnings_yield">Earnings yield</Term></dt><dd className="tabular-nums">{pct(v.earnings_yield, 1)}</dd>
          <dt className="text-foreground-muted"><Term k="p_oe">P / owner earnings</Term></dt><dd className="tabular-nums">{num(v.pe_on_owner_earnings, 1)}</dd>
          <dt className="text-foreground-muted"><Term k="mos_at_grading">Margin of safety (when graded)</Term></dt><dd><MosBadge value={v.margin_of_safety} /></dd>
        </dl>
        {v.growth_note && <Text size="xs" tone="muted" className="mt-3">Growth: {v.growth_note}.</Text>}
      </Section>
    </div>
  )
}

function BusinessTab({ r }: { r: Report }) {
  const b = r.reports.business
  if (!b) return <Text tone="muted">Pending.</Text>
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Section title="The business">
        {b.too_hard && <Alert tone="warning" title={<Term k="too_hard" />} className="mb-4">{b.too_hard_reason}</Alert>}
        <Markdown>{b.summary_md}</Markdown>
        <Text weight="semibold" size="sm" className="mt-4">How it makes money</Text>
        <Text size="sm" className="mt-1">{b.how_it_makes_money}</Text>
        {b.segments.length > 0 && (
          <div className="mt-4"><DataTable rows={b.segments} rowKey={(s) => s.name} columns={[
            { key: 'n', header: 'Segment', cell: (s) => s.name },
            { key: 's', header: 'Share of revenue', cell: (s) => s.share_of_revenue },
            { key: 'x', header: 'Notes', cell: (s) => <Text size="xs" tone="muted">{s.notes}</Text> },
          ]} /></div>
        )}
        <Sources sources={b.sources} />
      </Section>
      <div className="flex flex-col gap-6">
        <Section title={<Term k="circle_of_competence" />}><ScoreLine label="Understandability" value={b.understandability_score} term="understandability" /><Text size="sm" className="mt-3">{b.predictability}</Text></Section>
        <Section title="Revenue drivers"><Bullets items={b.revenue_drivers} /></Section>
        <Section title="Industry structure"><Text size="sm">{b.industry_structure}</Text></Section>
        <Section title="Open questions"><Bullets items={b.key_questions} /></Section>
      </div>
    </div>
  )
}

const STRENGTH_TONE = { high: 'success', medium: 'primary', low: 'neutral' } as const
const MOAT_TERMS = { brand: 1, switching_costs: 1, network_effects: 1, cost_advantage: 1, intangibles: 1, efficient_scale: 1 }
const TREND_TONE = { widening: 'success', stable: 'primary', narrowing: 'error' } as const

function MoatTab({ r }: { r: Report }) {
  const m = r.reports.moat
  if (!m) return <Text tone="muted">Pending.</Text>
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Section title={<Term k="moat">Competitive advantage (moat)</Term>}>
        <Markdown>{m.summary_md}</Markdown>
        <div className="mt-4 flex flex-col gap-3">
          {m.moat_sources.map((s, i) => (
            <div key={i} className="rounded-md border border-border p-3">
              <div className="flex items-center gap-2"><Text weight="medium" size="sm">{s.source}</Text>
                <Badge size="sm" tone={STRENGTH_TONE[s.strength as keyof typeof STRENGTH_TONE] ?? 'neutral'}>{s.strength}</Badge></div>
              <Text size="sm" tone="muted" className="mt-1">{s.evidence}</Text>
            </div>
          ))}
        </div>
        <Sources sources={m.sources} />
      </Section>
      <div className="flex flex-col gap-6">
        <Section title="Moat">
          <ScoreLine label="Moat score" value={m.moat_score} term="moat_score" />
          <div className="mt-3 flex flex-wrap gap-2">
            <Term k={(m.moat_type in MOAT_TERMS ? m.moat_type : 'moat_type') as GlossaryKey}><Badge tone="primary">{m.moat_type.replace(/_/g, ' ')}</Badge></Term>
            <Term k="moat_trend"><Badge tone={TREND_TONE[m.trend as keyof typeof TREND_TONE] ?? 'neutral'} dot>{m.trend}</Badge></Term>
            <Term k="durability"><Badge appearance="outline">~{m.durability_years} yrs durable</Badge></Term>
          </div>
        </Section>
        <Section title={<Term k="ten_billion_test" />}><Text size="sm">{m.ten_billion_test}</Text></Section>
        <Section title="Threats"><Bullets items={m.threats} /></Section>
      </div>
    </div>
  )
}

function ManagementTab({ r }: { r: Report }) {
  const m = r.reports.management
  if (!m) return <Text tone="muted">Pending.</Text>
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex flex-col gap-6">
        {m.integrity_concern && <Alert tone="error" title="Integrity concern">{m.integrity_concern_detail}</Alert>}
        <Section title={<Term k="capital_allocation">Management & capital allocation</Term>}>
          <Markdown>{m.summary_md}</Markdown>
          <Text weight="semibold" size="sm" className="mt-4" as="div"><Term k="capital_allocation">Capital allocation record</Term></Text>
          <Text size="sm" className="mt-1">{m.capital_allocation_record}</Text>
          <Text weight="semibold" size="sm" className="mt-4" as="div"><Term k="candor" /></Text>
          <Text size="sm" className="mt-1">{m.candor_assessment}</Text>
          <Text weight="semibold" size="sm" className="mt-4">Incentives</Text>
          <Text size="sm" className="mt-1">{m.incentives}</Text>
          <Sources sources={m.sources} />
        </Section>
      </div>
      <div className="flex flex-col gap-6">
        <Section title="Score"><ScoreLine label="Management" value={m.management_score} term="management" /><Text size="sm" className="mt-3" as="div"><Term k="insider_ownership" />: {m.insider_ownership}</Text></Section>
        <Section title="Leaders">
          <div className="flex flex-col gap-2">
            {m.leaders.map((l) => <div key={l.name}><Text size="sm" weight="medium">{l.name}</Text><Text size="xs" tone="muted">{l.role} · {l.tenure}{l.notes && ` · ${l.notes}`}</Text></div>)}
          </div>
        </Section>
        <Section title="Governance issues"><Bullets items={m.governance_issues} /></Section>
      </div>
    </div>
  )
}

const LEVEL_TONE = { high: 'error', medium: 'warning', low: 'neutral' } as const

function DevilTab({ r }: { r: Report }) {
  const d = r.reports.devils_advocate
  if (!d) return <Text tone="muted">Pending.</Text>
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex flex-col gap-6">
        {d.fatal_flaw && <Alert tone="error" title={<Term k="fatal_flaw" />}>{d.fatal_flaw_detail}</Alert>}
        <Section title={<Term k="inversion">Invert, always invert</Term>}>
          <Markdown>{d.summary_md}</Markdown>
          <div className="mt-4">
            <DataTable rows={d.failure_modes} rowKey={(f) => f.scenario} columns={[
              { key: 's', header: 'How we could lose money', cell: (f) => <div><Text size="sm">{f.scenario}</Text><Text size="xs" tone="muted">{f.evidence}</Text></div> },
              { key: 'l', header: <Term k="failure_likelihood">Likelihood</Term>, cell: (f) => <Badge size="sm" tone={LEVEL_TONE[f.likelihood as keyof typeof LEVEL_TONE] ?? 'neutral'}>{f.likelihood}</Badge> },
              { key: 'i', header: <Term k="failure_likelihood">Impact</Term>, cell: (f) => <Badge size="sm" tone={LEVEL_TONE[f.impact as keyof typeof LEVEL_TONE] ?? 'neutral'}>{f.impact}</Badge> },
            ]} />
          </div>
          <Sources sources={d.sources} />
        </Section>
      </div>
      <div className="flex flex-col gap-6">
        <Section title={<Term k="fin_adjustment" />}>
          <div className="text-h3 font-semibold tabular-nums">{d.financial_strength_adjustment > 0 ? '+' : ''}{d.financial_strength_adjustment}</div>
          <Text size="xs" tone="muted">Applied to the Quant Analyst's financial strength score (−30 to +10).</Text>
        </Section>
        <Section title={<Term k="accounting_smells" />}><Bullets items={d.accounting_smells} /></Section>
        <Section title="Country & political risk"><Bullets items={d.country_risks} /></Section>
        <Section title={<Term k="biases">Biases to guard against</Term>}><Bullets items={d.bias_warnings} /></Section>
      </div>
    </div>
  )
}
