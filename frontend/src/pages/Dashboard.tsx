import { Alert as UIAlert, Badge, Button, Card, Spinner, Text, Tooltip } from '@bitwin/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, CircleDollarSign, Eye, Radar, ShieldCheck, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { api, type Alert, type WatchRow } from '../api'
import { DecisionBadge, GradeBadge, MosBadge } from '../components/badges'
import { DataTable, type Column } from '../components/DataTable'
import { PageHeader } from '../components/PageHeader'
import { StatTile } from '../components/StatTile'
import { AddTickerDialog } from '../components/AddTickerDialog'
import { Term } from '../components/Term'
import { ago, compact, flag, money, STEP_LABEL } from '../lib/format'

const SEVERITY_TONE = { info: 'info', warning: 'warning', critical: 'error' } as const

export function Dashboard() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const wl = useQuery({
    queryKey: ['watchlist'],
    queryFn: api.watchlist,
    refetchInterval: (q) => (q.state.data?.some((r) => r.last_run?.status === 'running') ? 5000 : 60_000),
  })
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: api.alerts })
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, refetchInterval: 10_000 })

  const remove = useMutation({
    mutationFn: (t: string) => api.removeFromWatchlist(t),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['watchlist'] }),
  })
  const research = useMutation({
    mutationFn: (t: string) => api.startResearch(t),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['watchlist'] }),
  })
  const monitor = useMutation({
    mutationFn: () => api.monitorRun(true),
    onSuccess: () => setTimeout(() => { qc.invalidateQueries({ queryKey: ['alerts'] }); qc.invalidateQueries({ queryKey: ['watchlist'] }) }, 4000),
  })
  const markRead = useMutation({ mutationFn: api.markAlertsRead, onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }) })

  const rows = wl.data ?? []
  const buys = rows.filter((r) => r.grade?.decision === 'BUY').length
  const belowBuy = rows.filter((r) => r.price != null && r.buy_below != null && r.price <= r.buy_below).length
  const unread = alerts.data?.filter((a) => !a.read) ?? []

  const columns: Column<WatchRow>[] = [
    {
      key: 'company', header: 'Company', sortValue: (r) => r.name || r.ticker,
      cell: (r) => (
        <div className="min-w-[200px]">
          <div className="font-medium">{flag(r.country)} {r.name || r.ticker}</div>
          <Text size="xs" tone="muted">{r.ticker}{r.sector && ` · ${r.sector}`}</Text>
        </div>
      ),
    },
    { key: 'grade', header: <Term k="grade" />, sortValue: (r) => r.grade?.score, cell: (r) => <GradeBadge letter={r.grade?.letter} score={r.grade?.score} size="sm" /> },
    { key: 'decision', header: <Term k="decision" />, cell: (r) => <DecisionBadge decision={r.grade?.decision} size="sm" /> },
    { key: 'price', header: <Term k="price" />, align: 'right', cell: (r) => <span className="whitespace-nowrap tabular-nums">{money(r.price, r.currency)}</span> },
    {
      key: 'iv', header: <Term k="intrinsic_value" />, align: 'right', sortValue: (r) => r.intrinsic_value,
      cell: (r) => <span className="tabular-nums">{money(r.intrinsic_value)}</span>,
    },
    {
      key: 'buy', header: <Term k="buy_below">Buy below</Term>, align: 'right', sortValue: (r) => r.buy_below,
      cell: (r) => (
        <span className="tabular-nums">
          {money(r.buy_below)}
          {r.target_price != null && <Tooltip content="Your own target price (overrides the firm’s)"><span className="ml-1 text-caption text-primary-600">★</span></Tooltip>}
        </span>
      ),
    },
    { key: 'mos', header: <Term k="mos">Margin of safety</Term>, align: 'right', sortValue: (r) => r.live_margin_of_safety, cell: (r) => <MosBadge value={r.live_margin_of_safety} /> },
    { key: 'mcap', header: <Term k="market_cap">Mkt cap</Term>, align: 'right', sortValue: (r) => r.market_cap_usd, cell: (r) => <span className="tabular-nums">{compact(r.market_cap_usd, '$')}</span> },
    {
      key: 'research', header: <Term k="research_run">Research</Term>,
      cell: (r) => r.last_run?.status === 'running' || r.last_run?.status === 'queued'
        ? <Badge tone="primary" size="sm" icon={<Spinner size="xs" tone="inherit" />}>{STEP_LABEL[r.last_run.current_step] ?? 'Queued'}</Badge>
        : r.last_run?.status === 'failed'
          ? <Badge tone="error" size="sm">Failed</Badge>
          : <Text size="xs" tone="muted">{r.grade ? ago(r.grade.created_at) : 'never'}</Text>,
    },
    {
      key: 'actions', header: '', align: 'right',
      cell: (r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Tooltip content="Run full research">
            <Button size="sm" variant="ghost" aria-label="Research" disabled={r.last_run?.status === 'running'}
              onClick={() => research.mutate(r.ticker)}><Radar className="h-4 w-4" /></Button>
          </Tooltip>
          <Tooltip content="Remove from watchlist">
            <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => remove.mutate(r.ticker)}><Trash2 className="h-4 w-4" /></Button>
          </Tooltip>
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Watchlist"
        subtitle="Wonderful businesses we own or are waiting to buy at the right price."
        actions={
          <Button variant="outline" leftIcon={<BellRing className="h-4 w-4" />} isLoading={monitor.isPending || meta.data?.monitor.running}
            onClick={() => monitor.mutate()}>Run monitor</Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label={<Term k="watchlist">On watchlist</Term>} value={rows.length} icon={<Eye className="h-4 w-4" />} />
        <StatTile label={<Term k="buy">Rated Buy</Term>} value={buys} icon={<ShieldCheck className="h-4 w-4" />} hint="Great business at a discount to its value" />
        <StatTile label={<Term k="buy_below">Below buy-below price</Term>} value={belowBuy} icon={<CircleDollarSign className="h-4 w-4" />} hint="Priced low enough to buy right now" />
        <StatTile label={<Term k="monitor">Unread alerts</Term>} value={unread.length} icon={<BellRing className="h-4 w-4" />}
          hint={meta.data?.monitor.last_run ? `Monitor ran ${ago(meta.data.monitor.last_run)}` : 'Monitor has not run yet'} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <DataTable
          rows={rows}
          columns={columns}
          loading={wl.isLoading}
          rowKey={(r) => r.ticker}
          onRowClick={(r) => navigate(`/company/${encodeURIComponent(r.ticker)}`)}
          initialSort={{ key: 'grade', dir: 'desc' }}
          empty={
            <div className="flex flex-col items-center gap-3 py-6">
              <Text tone="muted">Your watchlist is empty. Add a business you'd be happy to own for ten years.</Text>
              <AddTickerDialog />
            </div>
          }
        />
        <AlertsPanel alerts={alerts.data} onMarkRead={() => markRead.mutate()} onOpen={(t) => navigate(`/company/${encodeURIComponent(t)}`)} />
      </div>
    </>
  )
}

function AlertsPanel({ alerts, onMarkRead, onOpen }: { alerts?: Alert[]; onMarkRead: () => void; onOpen: (t: string) => void }) {
  const list = (alerts ?? []).slice(0, 15)
  return (
    <Card padding="md" className="h-fit">
      <Card.Header title="Alerts" description="From the Monitor and Scout"
        action={list.some((a) => !a.read) ? <Button size="sm" variant="link" onClick={onMarkRead}>Mark all read</Button> : undefined} />
      <div className="mt-3 flex flex-col gap-2">
        {list.length === 0 && <Text size="sm" tone="muted">No alerts. Quiet is good: “The stock market is a device for transferring money from the impatient to the patient.”</Text>}
        {list.map((a) => (
          <button key={a.id} type="button" onClick={() => onOpen(a.ticker)} className="text-left">
            <UIAlert tone={SEVERITY_TONE[a.severity]} className={a.read ? 'opacity-60' : ''}>
              <Text size="sm">{a.message}</Text>
              <Text size="xs" tone="muted" className="mt-0.5">{ago(a.created_at)} · {a.kind.replace(/_/g, ' ')}</Text>
            </UIAlert>
          </button>
        ))}
      </div>
    </Card>
  )
}
