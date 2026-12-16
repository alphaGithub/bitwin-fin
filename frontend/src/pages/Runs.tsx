import { Badge, Button, Text } from '@bitwin/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { DataTable } from '../components/DataTable'
import { PageHeader } from '../components/PageHeader'
import { Term } from '../components/Term'
import { ago, STEP_LABEL } from '../lib/format'

const STATUS_TONE = { queued: 'neutral', running: 'primary', done: 'success', failed: 'error' } as const

export function Runs() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const runs = useQuery({ queryKey: ['runs'], queryFn: api.runs, refetchInterval: (q) => (q.state.data?.some((r) => r.status === 'running') ? 4000 : 30_000) })
  const retry = useMutation({ mutationFn: (id: number) => api.retryRun(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['runs'] }) })
  type Row = NonNullable<typeof runs.data>[number]

  return (
    <>
      <PageHeader title="Research runs" subtitle="Each run takes one company through the whole firm: Data Clerk → Quant → Business, Moat, Management → Devil's Advocate → Committee." />
      <DataTable<Row>
        rows={runs.data}
        loading={runs.isLoading}
        rowKey={(r) => r.id}
        onRowClick={(r) => navigate(`/company/${encodeURIComponent(r.ticker)}?run=${r.id}`)}
        columns={[
          { key: 'id', header: '#', cell: (r) => <Text size="sm" tone="muted">{r.id}</Text> },
          { key: 'ticker', header: <Term k="ticker" />, cell: (r) => <span className="font-medium">{r.ticker}</span> },
          { key: 'status', header: 'Status', cell: (r) => <Badge tone={STATUS_TONE[r.status]} size="sm" dot>{r.status}</Badge> },
          { key: 'step', header: 'Step / error', cell: (r) => r.status === 'failed'
            ? <Text size="xs" tone="error" className="line-clamp-1 max-w-md">{r.error}</Text>
            : <Text size="xs" tone="muted">{STEP_LABEL[r.current_step] ?? ''}</Text> },
          { key: 'trigger', header: <span title="manual = you started it · monitor = started by the Monitor after material news">Trigger</span>, cell: (r) => <Text size="xs" tone="muted">{r.trigger}</Text> },
          { key: 'calls', header: <Term k="claude_calls" />, align: 'right', cell: (r) => r.llm_calls },
          { key: 'started', header: 'Started', cell: (r) => <Text size="xs" tone="muted">{ago(r.started_at)}</Text> },
          { key: 'actions', header: '', align: 'right', cell: (r) => r.status === 'failed'
            ? <Button size="sm" variant="ghost" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={(e) => { e.stopPropagation(); retry.mutate(r.id) }}>Resume</Button>
            : null },
        ]}
        empty={<Text tone="muted">No runs yet.</Text>}
      />
    </>
  )
}
