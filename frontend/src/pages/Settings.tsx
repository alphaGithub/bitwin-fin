import { Badge, Card, Text } from '@bitwin/ui'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { DataTable } from '../components/DataTable'
import { PageHeader } from '../components/PageHeader'
import { Term } from '../components/Term'
import { flag, pct } from '../lib/format'

const ROLE_BLURB: Record<string, string> = {
  business: 'Do we understand how it makes money, and can we predict it 10 years out?',
  moat: 'Brand, switching costs, network effects, cost advantage: and is the moat widening?',
  management: 'Candour, capital allocation, incentives, governance.',
  devils_advocate: 'Invert, always invert: how could we permanently lose money?',
  committee: 'Weighs the file, decides Buy / Watch / Avoid / Too hard, writes the memo.',
  monitor: 'Reads news against the thesis breakers for watchlist names.',
  scout: 'Searches each market for promising new listings.',
}

export function Settings() {
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta })
  const m = meta.data
  return (
    <>
      <PageHeader title="The firm" subtitle="Who does the work, the rules they follow, and when they run." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card padding="md">
          <Card.Header title="Analysts" description="LLM analysts run through your local Claude Code CLI (claude -p). The Data Clerk and Quant Analyst are deterministic code." />
          <div className="mt-3 flex flex-col divide-y divide-border">
            <Row title="Data Clerk" model="code" blurb="Yahoo Finance statements and prices; SEC EDGAR for 10+ years of US history." />
            <Row title="Quant Analyst" model="code" blurb="Crunches the numbers: returns on capital, real cash profit (owner earnings), debt, and a conservative estimate of what the business is worth. See the Glossary for terms." />
            {m?.analysts.map((a) => <Row key={a.key} title={a.title} model={a.model} tools={a.tools} blurb={ROLE_BLURB[a.key]} />)}
          </div>
        </Card>
        <div className="flex flex-col gap-6">
          <Card padding="md">
            <Card.Header title="Rules" description="Change these with BITWIN_* environment variables on the backend." />
            <dl className="mt-3 grid grid-cols-2 gap-y-2 text-body-sm">
              <dt className="text-foreground-muted"><Term k="mos">Required margin of safety</Term></dt><dd>{pct(m?.settings.required_margin_of_safety as number)}</dd>
              <dt className="text-foreground-muted"><Term k="claude_calls">Concurrent Claude calls</Term></dt><dd>{String(m?.settings.llm_concurrency ?? '—')}</dd>
              <dt className="text-foreground-muted"><Term k="monitor">Auto re-research on material news</Term></dt><dd>{m?.settings.monitor_auto_research ? 'On' : 'Off'}</dd>
              <dt className="text-foreground-muted"><Term k="quant_screen">Scout batch per market</Term></dt><dd>{String(m?.settings.scout_batch_per_market ?? '—')}</dd>
              <dt className="text-foreground-muted"><Term k="years_of_data">SEC EDGAR (10y US history)</Term></dt><dd>{m?.settings.sec_edgar_enabled ? 'Enabled' : 'Off (set BITWIN_SEC_USER_AGENT)'}</dd>
              <dt className="text-foreground-muted">Claude calls so far</dt><dd>{m?.llm_calls_total ?? '—'}</dd>
            </dl>
          </Card>
          <Card padding="md">
            <Card.Header title="Schedule" />
            <div className="mt-3 flex flex-col gap-1 text-body-sm">
              {m?.schedule.length === 0 && <Text size="sm" tone="muted">Scheduler disabled.</Text>}
              {m?.schedule.map((j) => (
                <div key={j.id} className="flex justify-between"><span className="capitalize">{j.id}</span>
                  <span className="text-foreground-muted">{j.next_run ? new Date(j.next_run).toLocaleString() : '—'}</span></div>
              ))}
            </div>
          </Card>
          <Card padding="md">
            <Card.Header title={<Term k="grade">Grading rubric</Term>} />
            <Text size="sm" className="mt-2 flex flex-wrap gap-x-3 gap-y-1" as="div"><Term k="understandability">Understandability 10%</Term><Term k="moat_score">Moat 25%</Term><Term k="management">Management 15%</Term><Term k="financial_strength">Financial strength 25%</Term><Term k="valuation_score">Valuation 25%</Term></Text>
            <Text size="sm" tone="muted" className="mt-1">
              Hard gates: losses in 3+ years, net debt over 4× owner earnings, or no moat cap the grade at C.
              An integrity concern or fatal flaw caps it at D. The committee can tighten a decision, never loosen it.
            </Text>
          </Card>
        </div>
      </div>
      <div className="mt-6">
        <Text weight="semibold" className="mb-2">Markets covered</Text>
        <DataTable rows={m?.markets} loading={meta.isLoading} rowKey={(r) => r.code} columns={[
          { key: 'name', header: 'Economy', cell: (r) => <span>{flag(r.code)} {r.name}</span> },
          { key: 'ex', header: 'Exchanges (Yahoo suffix)', cell: (r) => (
            <div className="flex flex-wrap gap-1">{Object.entries(r.exchanges).map(([n, s]) => <Badge key={n} size="sm">{n} {s || '(none)'}</Badge>)}</div>) },
          { key: 'ccy', header: 'Currency', cell: (r) => r.currency },
          { key: 'hurdle', header: <Term k="discount_rate" />, align: 'right', cell: (r) => pct(Math.max(r.hurdle_rate, 0.09), 1) },
        ]} />
      </div>
    </>
  )
}

function Row({ title, model, tools, blurb }: { title: string; model: string; tools?: string[]; blurb?: string }) {
  return (
    <div className="py-2.5">
      <div className="flex items-center gap-2">
        <Text weight="medium" size="sm">{title}</Text>
        <Badge size="sm" tone={model === 'code' ? 'neutral' : 'primary'}>{model}</Badge>
        {tools?.includes('WebSearch') && <Badge size="sm" tone="info">web</Badge>}
      </div>
      {blurb && <Text size="xs" tone="muted" className="mt-0.5">{blurb}</Text>}
    </div>
  )
}
