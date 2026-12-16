import { ChipGroup, SegmentedControl, Text } from '@bitwin/ui'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type CoverageRow } from '../api'
import { DecisionBadge, GradeBadge, MosBadge } from '../components/badges'
import { DataTable, type Column } from '../components/DataTable'
import { PageHeader } from '../components/PageHeader'
import { Term } from '../components/Term'
import { ago, COUNTRY, flag, money, num } from '../lib/format'

export function Coverage() {
  const navigate = useNavigate()
  const q = useQuery({ queryKey: ['coverage'], queryFn: api.coverage })
  const [decision, setDecision] = useState('all')
  const [countries, setCountries] = useState<string[]>([])

  const rows = useMemo(() => (q.data ?? []).filter((r) =>
    (decision === 'all' || r.decision === decision) && (countries.length === 0 || countries.includes(r.country))), [q.data, decision, countries])

  const present = new Set((q.data ?? []).map((r) => r.country))
  const columns: Column<CoverageRow>[] = [
    { key: 'company', header: 'Company', sortValue: (r) => r.name, cell: (r) => (
      <div><div className="font-medium">{flag(r.country)} {r.name || r.ticker}</div><Text size="xs" tone="muted">{r.ticker} · {r.sector}</Text></div>) },
    { key: 'grade', header: <Term k="grade" />, sortValue: (r) => r.score, cell: (r) => <GradeBadge letter={r.letter} score={r.score} size="sm" /> },
    { key: 'decision', header: <Term k="decision" />, cell: (r) => <DecisionBadge decision={r.decision} size="sm" /> },
    { key: 'quality', header: <Term k="quality">Quality</Term>, align: 'right', sortValue: (r) => r.components.quality, cell: (r) => num(r.components.quality, 0) },
    { key: 'moat', header: <Term k="moat_score">Moat</Term>, align: 'right', sortValue: (r) => r.components.moat, cell: (r) => num(r.components.moat, 0) },
    { key: 'mgmt', header: <Term k="management">Management</Term>, align: 'right', sortValue: (r) => r.components.management, cell: (r) => num(r.components.management, 0) },
    { key: 'fin', header: <Term k="financial_strength">Financials</Term>, align: 'right', sortValue: (r) => r.components.financial_strength, cell: (r) => num(r.components.financial_strength, 0) },
    { key: 'iv', header: <Term k="intrinsic_value" />, align: 'right', cell: (r) => money(r.intrinsic_value, r.currency) },
    { key: 'mos', header: <Term k="mos_at_grading">Margin of safety (when graded)</Term>, align: 'right', sortValue: (r) => r.margin_of_safety, cell: (r) => <MosBadge value={r.margin_of_safety} /> },
    { key: 'when', header: 'Graded', sortValue: (r) => r.created_at, cell: (r) => <Text size="xs" tone="muted">{ago(r.created_at)}</Text> },
  ]

  return (
    <>
      <PageHeader title="Coverage" subtitle="Every company the firm has researched, ranked by grade. Hover any ⓘ for a plain-English explanation." />
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <SegmentedControl value={decision} onValueChange={setDecision} options={[
          { value: 'all', label: 'All' }, { value: 'BUY', label: 'Buy' }, { value: 'WATCH', label: 'Watch' },
          { value: 'AVOID', label: 'Avoid' }, { value: 'TOO_HARD', label: 'Too hard' }]} />
        <ChipGroup type="multiple" size="sm" value={countries} onValueChange={setCountries}
          options={Object.entries(COUNTRY).filter(([c]) => present.has(c)).map(([c, v]) => ({ value: c, label: `${v.flag} ${c}` }))} />
      </div>
      <DataTable rows={rows} columns={columns} loading={q.isLoading} rowKey={(r) => r.ticker}
        onRowClick={(r) => navigate(`/company/${encodeURIComponent(r.ticker)}`)} initialSort={{ key: 'grade', dir: 'desc' }}
        empty={<Text tone="muted">No research yet. Add a stock to the watchlist or research a Scout candidate.</Text>} />
    </>
  )
}
