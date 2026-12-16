import { Alert, Badge, Button, Card, Steps, Text, type StepItem } from '@bitwin/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, subscribeRun, type RunEvent } from '../api'
import { PIPELINE, STEP_LABEL } from '../lib/format'
import { Term } from './Term'

const DESCRIPTION: Record<string, string> = {
  data_clerk: 'Downloads financial statements, prices and filings',
  quant: 'Checks profitability, cash, debt; estimates the value',
  business: 'Do we understand how it makes money?',
  moat: 'What protects it from competitors?',
  management: 'Are the leaders honest and capable?',
  devils_advocate: 'How could this investment go wrong?',
  committee: 'Decides Buy / Watch / Avoid and writes a memo',
  grade: 'Final letter grade, calculated by fixed rules',
}

/** Live view of one research run, driven by the backend's SSE stream. */
export function RunProgress({ runId, ticker }: { runId: number; ticker: string }) {
  const qc = useQueryClient()
  const initial = useQuery({ queryKey: ['run', runId], queryFn: () => api.run(runId) })
  const [events, setEvents] = useState<RunEvent[]>([])

  useEffect(() => {
    setEvents([])
    return subscribeRun(runId, (ev) => {
      setEvents((prev) => [...prev, ev])
      if (ev.step === 'run' && (ev.status === 'done' || ev.status === 'failed')) {
        qc.invalidateQueries({ queryKey: ['report', ticker] })
        qc.invalidateQueries({ queryKey: ['company', ticker] })
        qc.invalidateQueries({ queryKey: ['watchlist'] })
        qc.invalidateQueries({ queryKey: ['run', runId] })
      }
    })
  }, [runId, ticker, qc])

  const all = events.length ? events : initial.data?.events ?? []
  const status: Record<string, string> = {}
  for (const ev of all) status[ev.step] = ev.status
  for (const a of initial.data?.agents_done ?? []) status[a] ??= 'done'

  const runEv = [...all].reverse().find((e) => e.step === 'run')
  const failed = runEv?.status === 'failed' || initial.data?.status === 'failed'
  const finished = runEv?.status === 'done' || initial.data?.status === 'done'
  const doneCount = PIPELINE.filter((s) => ['done', 'skipped'].includes(status[s])).length
  const current = finished ? PIPELINE.length : doneCount

  const steps: StepItem[] = PIPELINE.map((s) => ({
    title: (
      <span className="inline-flex items-center gap-2">
        {STEP_LABEL[s]}
        {status[s] === 'running' && <Badge tone="primary" size="sm" dot>working</Badge>}
        {all.some((e) => e.step === s && e.cached) && <Term k="cached"><Badge tone="neutral" size="sm">cached</Badge></Term>}
      </span>
    ),
    description: DESCRIPTION[s],
    status: failed && status[s] === 'running' ? 'error' : undefined,
  }))

  const retry = async () => {
    await api.retryRun(runId)
    qc.invalidateQueries({ queryKey: ['run', runId] })
    setEvents([])
  }

  return (
    <Card padding="md">
      <Card.Header
        title={<Term k="research_run">{`Research run #${runId}`}</Term>}
        description={finished ? 'Complete' : failed ? 'Stopped with an error; completed steps are kept' : 'The analysts are at work…'}
        action={failed ? <Button size="sm" variant="outline" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={retry}>Resume</Button> : undefined}
      />
      <Steps steps={steps} current={current} orientation="vertical" size="sm" className="mt-3" />
      {failed && (
        <Alert tone="error" className="mt-3" title="Run failed">
          <Text size="sm">{String(runEv?.error ?? initial.data?.error ?? 'Unknown error')}</Text>
        </Alert>
      )}
    </Card>
  )
}
