import { Alert, Badge, Button, Card, ChipGroup, Label, NumberInput, Switch, Text, Tooltip } from '@bitwin/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, Radar, Sparkles, Telescope, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type ScoutCandidate } from '../api'
import { DecisionBadge, GradeBadge } from '../components/badges'
import { DataTable, type Column } from '../components/DataTable'
import { PageHeader } from '../components/PageHeader'
import { Term } from '../components/Term'
import { ago, compact, COUNTRY, flag, pct } from '../lib/format'

export function Discover() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [markets, setMarkets] = useState<string[]>(['US', 'IN'])
  const [ipos, setIpos] = useState(false)
  const [batch, setBatch] = useState<number | null>(40)
  const [filter, setFilter] = useState<string[]>([])

  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, refetchInterval: (q) => (q.state.data?.scout.running ? 3000 : 30_000) })
  const cands = useQuery({ queryKey: ['scout'], queryFn: api.scoutCandidates, refetchInterval: meta.data?.scout.running ? 5000 : false })
  const universe = useQuery({ queryKey: ['universe'], queryFn: api.universeStats, refetchInterval: meta.data?.scout.running ? 10_000 : false })

  const run = useMutation({
    mutationFn: () => api.scoutRun(markets, ipos, batch ?? undefined),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['meta'] }),
  })
  const research = useMutation({
    mutationFn: (t: string) => api.addToWatchlist(t, { research: true }),
    onSuccess: (row) => navigate(`/company/${encodeURIComponent(row.ticker)}`),
  })
  const watch = useMutation({
    mutationFn: (t: string) => api.addToWatchlist(t),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['scout'] }); qc.invalidateQueries({ queryKey: ['watchlist'] }) },
  })
  const dismiss = useMutation({ mutationFn: (id: number) => api.dismissCandidate(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['scout'] }) })

  const rows = useMemo(() => (cands.data ?? []).filter((c) => c.status !== 'dismissed' && (filter.length === 0 || filter.includes(c.country))), [cands.data, filter])
  const scout = meta.data?.scout
  const countryOptions = Object.entries(COUNTRY).map(([c, v]) => {
    const n = universe.data?.find((u) => u.country === c)?.members
    return { value: c, label: `${v.flag} ${v.name}`, count: n || undefined }
  })

  const columns: Column<ScoutCandidate>[] = [
    { key: 'company', header: 'Company', sortValue: (r) => r.name, cell: (r) => (
      <div><div className="font-medium">{flag(r.country)} {r.name || r.ticker}</div><Text size="xs" tone="muted">{r.ticker}{r.sector && ` · ${r.sector}`}</Text></div>) },
    { key: 'source', header: 'Found by', cell: (r) => r.source === 'ipo_search'
      ? <Term k="new_listing"><Badge tone="info" size="sm" icon={<Sparkles className="h-3 w-3" />}>New listing</Badge></Term>
      : <Term k="quant_screen"><Badge tone="neutral" size="sm">Quant screen</Badge></Term> },
    { key: 'score', header: <Term k="strength_prescreen" />, align: 'right', sortValue: (r) => r.prescreen_score, cell: (r) => r.prescreen_score ? r.prescreen_score.toFixed(0) : '—' },
    { key: 'roe', header: <Term k="roe">Avg ROE</Term>, align: 'right', sortValue: (r) => r.metrics?.avg_roe, cell: (r) => pct(r.metrics?.avg_roe) },
    { key: 'roic', header: <Term k="roic">Avg ROIC</Term>, align: 'right', sortValue: (r) => r.metrics?.avg_roic, cell: (r) => pct(r.metrics?.avg_roic) },
    { key: 'growth', header: <Term k="revenue_cagr">Revenue growth</Term>, align: 'right', sortValue: (r) => r.metrics?.revenue_cagr, cell: (r) => pct(r.metrics?.revenue_cagr, 1) },
    { key: 'mcap', header: <Term k="market_cap">Mkt cap</Term>, align: 'right', sortValue: (r) => r.metrics?.market_cap_usd, cell: (r) => compact(r.metrics?.market_cap_usd, '$') },
    { key: 'reason', header: 'Why', className: 'max-w-sm', cell: (r) => <Text size="xs" tone="muted" className="line-clamp-2">{r.reason}</Text> },
    { key: 'grade', header: <Term k="grade">Graded</Term>, cell: (r) => r.grade
      ? <div className="flex gap-1"><GradeBadge letter={r.grade.letter} size="sm" /><DecisionBadge decision={r.grade.decision} size="sm" /></div>
      : <Text size="xs" tone="muted">{ago(r.found_at)}</Text> },
    { key: 'actions', header: '', align: 'right', cell: (r) => (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <Tooltip content="Add to watchlist and research"><Button size="sm" variant="secondary" onClick={() => research.mutate(r.ticker)} aria-label="Research"><Radar className="h-4 w-4" /></Button></Tooltip>
        {!r.in_watchlist && <Tooltip content="Watch only"><Button size="sm" variant="ghost" onClick={() => watch.mutate(r.ticker)} aria-label="Watch"><Eye className="h-4 w-4" /></Button></Tooltip>}
        <Tooltip content="Dismiss"><Button size="sm" variant="ghost" onClick={() => dismiss.mutate(r.id)} aria-label="Dismiss"><X className="h-4 w-4" /></Button></Tooltip>
      </div>) },
  ]

  return (
    <>
      <PageHeader title="Discover" subtitle="The Scout screens index constituents across the 10 largest economies for Buffett-style economics, and searches for new listings." />

      <Card padding="md" className="mb-6">
        <Card.Header title="Run the Scout" description={<>The <Term k="quant_screen">quant screen</Term> only looks at the numbers and is free (Yahoo data). The <Term k="new_listing">new-listings</Term> search uses Claude with web search, once per market.</>} />
        <div className="mt-4 flex flex-col gap-4">
          <ChipGroup type="multiple" size="sm" value={markets} onValueChange={setMarkets} options={countryOptions} label="Markets" />
          <div className="flex flex-wrap items-end gap-6">
            <div className="w-44">
              <Label htmlFor="batch">Tickers per market</Label>
              <NumberInput id="batch" value={batch} onValueChange={setBatch} min={5} max={500} step={10} />
              <Text size="xs" tone="muted" className="mt-1">How many index companies to check per market this run. Yahoo limits heavy use.</Text>
            </div>
            <Switch checked={ipos} onCheckedChange={setIpos} label="Also search new listings (uses Claude)" />
            <Button leftIcon={<Telescope className="h-4 w-4" />} isLoading={run.isPending || scout?.running}
              disabled={markets.length === 0} onClick={() => run.mutate()}>Run Scout</Button>
          </div>
          {scout?.running && <Alert tone="info" title="Scout is working">{scout.progress || 'Starting…'}</Alert>}
          {!scout?.running && scout?.last_result && (
            <Text size="sm" tone="muted">Last run {ago(scout.last_run)}: {scout.last_result.passed} passed the screen, {scout.last_result.ipos} new listings found.</Text>
          )}
          {run.error && <Alert tone="error">{(run.error as Error).message}</Alert>}
        </div>
      </Card>

      <div className="mb-3 flex items-center justify-between gap-4">
        <Text weight="semibold">Candidates <span className="text-foreground-muted">({rows.length})</span></Text>
        <ChipGroup type="multiple" size="sm" value={filter} onValueChange={setFilter}
          options={[...new Set((cands.data ?? []).map((c) => c.country))].map((c) => ({ value: c, label: `${flag(c)} ${c}` }))} />
      </div>
      <DataTable rows={rows} columns={columns} loading={cands.isLoading} rowKey={(r) => r.id}
        initialSort={{ key: 'score', dir: 'desc' }}
        empty={<Text tone="muted">No candidates yet. Run the Scout: it only lists companies with consistently high ROE, no losses and modest debt.</Text>} />
    </>
  )
}
