import { Alert, Button, Checkbox, Dialog, Input, Label, NumberInput, Stack, Text, Textarea } from '@bitwin/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { flag } from '../lib/format'
import { Term } from './Term'

const SUFFIX_HELP = 'Use the Yahoo Finance symbol. US stocks need no ending; others end with their exchange: India .NS, Japan .T, Hong Kong .HK, Shanghai .SS, Shenzhen .SZ, Germany .DE, UK .L, France .PA, Italy .MI, Canada .TO, Brazil .SA (e.g. KO, RELIANCE.NS, 7203.T). Start typing a name to see suggestions.'

export function AddTickerDialog({ trigger }: { trigger?: ReactElement }) {
  const [open, setOpen] = useState(false)
  const [ticker, setTicker] = useState('')
  const [notes, setNotes] = useState('')
  const [target, setTarget] = useState<number | null>(null)
  const [research, setResearch] = useState(true)
  const qc = useQueryClient()
  const navigate = useNavigate()

  const suggestions = useQuery({
    queryKey: ['search', ticker],
    queryFn: () => api.search(ticker),
    enabled: ticker.trim().length >= 2,
    staleTime: 60_000,
  })

  const add = useMutation({
    mutationFn: () => api.addToWatchlist(ticker.trim(), { notes, target_price: target, research }),
    onSuccess: (row) => {
      qc.invalidateQueries({ queryKey: ['watchlist'] })
      setOpen(false)
      setTicker(''); setNotes(''); setTarget(null)
      navigate(`/company/${encodeURIComponent(row.ticker)}`)
    },
  })

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Add to watchlist"
      description="The Data Clerk fetches the company right away. Research runs all analysts and uses Claude quota."
      trigger={trigger ?? <Button leftIcon={<Plus className="h-4 w-4" />}>Add stock</Button>}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => add.mutate()} isLoading={add.isPending} disabled={!ticker.trim()}>
            {research ? 'Add & research' : 'Add'}
          </Button>
        </div>
      }
    >
      <Stack gap="md">
        <div>
          <Label htmlFor="ticker"><Term k="ticker">Ticker (stock symbol)</Term></Label>
          <Input id="ticker" value={ticker} autoFocus placeholder="e.g. ASIANPAINT.NS"
            onChange={(e) => setTicker(e.target.value.toUpperCase())}
            onKeyDown={(e) => { if (e.key === 'Enter' && ticker.trim()) add.mutate() }} />
          <Text size="xs" tone="muted" className="mt-1">{SUFFIX_HELP}</Text>
          {!!suggestions.data?.length && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {suggestions.data.slice(0, 8).map((s) => (
                <button key={s.ticker} type="button" onClick={() => setTicker(s.ticker)}
                  className="rounded-md border border-border px-2 py-1 text-caption hover:bg-surface">
                  {flag(s.country)} <span className="font-medium">{s.ticker}</span> {s.name && <span className="text-foreground-muted">· {s.name}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
        <div>
          <Label htmlFor="target">Your buy-below price (optional)</Label>
          <Text size="xs" tone="muted" className="mb-1">The most you would pay per share. Leave empty to use the firm’s price: estimated value minus a 25% safety cushion.</Text>
          <NumberInput id="target" value={target} onValueChange={setTarget} min={0} precision={2} placeholder="Defaults to the committee's price" />
        </div>
        <div>
          <Label htmlFor="notes">Notes</Label>
          <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Why are you interested?" />
        </div>
        <Checkbox checked={research} onChange={(e) => setResearch(e.target.checked)} label="Start full research now"
          description="Runs all six analysts (about 5–6 Claude calls; a few minutes)." />
        {add.error && <Alert tone="error" title="Could not add">{(add.error as Error).message}</Alert>}
      </Stack>
    </Dialog>
  )
}
