// Typed client for the Bitwin Fin backend (proxied at /api by Vite in dev).

export type Decision = 'BUY' | 'WATCH' | 'AVOID' | 'TOO_HARD'

export interface Grade {
  id: number
  run_id: number
  ticker: string
  score: number
  letter: string
  decision: Decision
  components: Record<string, number>
  gates: string[]
  intrinsic_value: number | null
  buy_below: number | null
  price_at_grade: number | null
  margin_of_safety: number | null
  currency: string
  created_at: string
}

export interface RunSummary {
  id: number
  status: 'queued' | 'running' | 'done' | 'failed'
  current_step: string
  started_at: string
}

export interface WatchRow {
  ticker: string
  name: string
  country: string
  sector: string
  currency: string
  price: number | null
  market_cap_usd: number | null
  notes: string
  target_price: number | null
  added_at: string | null
  grade: Grade | null
  buy_below: number | null
  intrinsic_value: number | null
  live_margin_of_safety: number | null
  last_run: RunSummary | null
  in_watchlist: boolean
}

export interface CoverageRow extends Grade {
  name: string
  country: string
  sector: string
  price: number | null
  in_watchlist: boolean
}

export interface Market {
  code: string
  name: string
  exchanges: Record<string, string>
  currency: string
  hurdle_rate: number
}

export interface Meta {
  markets: Market[]
  analysts: { key: string; title: string; model: string; tools: string[] }[]
  settings: Record<string, number | boolean>
  schedule: { id: string; next_run: string | null }[]
  llm_calls_total: number
  monitor: { running: boolean; last_run: string | null; last_result: Record<string, number> | null }
  scout: { running: boolean; progress: string; last_run: string | null; last_result: Record<string, number> | null }
}

export interface Alert {
  id: number
  ticker: string
  kind: string
  severity: 'info' | 'warning' | 'critical'
  message: string
  read: boolean
  created_at: string
}

export interface ScoutCandidate {
  id: number
  ticker: string
  name: string
  country: string
  sector: string
  source: 'screen' | 'ipo_search'
  prescreen_score: number
  metrics: Record<string, number | null>
  reason: string
  status: string
  found_at: string
  grade: Grade | null
  in_watchlist: boolean
}

export interface PerYear {
  year: number
  revenue: number | null
  net_income: number | null
  owner_earnings: number | null
  fcf: number | null
  eps: number | null
  roe: number | null
  roic: number | null
  gross_margin: number | null
  operating_margin: number | null
  net_margin: number | null
  debt_to_equity: number | null
  shares: number | null
  [k: string]: number | null
}

export interface QuantReport {
  quality: {
    years_of_data: number
    strength_score: number
    flags: string[]
    per_year: PerYear[]
    retained_earnings_test: { from_year: number; to_year: number; ratio: number | null; note: string } | null
    [k: string]: unknown
  }
  valuation: {
    method: string
    intrinsic_value: number | null
    margin_of_safety: number | null
    buy_below?: number
    growth?: number
    growth_note?: string
    terminal_growth?: number
    discount_rate: number
    scenarios?: { bear: number; base: number; bull: number }
    earnings_yield?: number | null
    pe_on_owner_earnings?: number | null
    note?: string
  }
  currency: string
  financial_currency: string
}

export type Source = { title: string; url: string }

export interface Reports {
  quant?: QuantReport
  business?: {
    summary_md: string; how_it_makes_money: string; segments: { name: string; share_of_revenue: string; notes: string }[]
    revenue_drivers: string[]; industry_structure: string; predictability: string; understandability_score: number
    too_hard: boolean; too_hard_reason: string; key_questions: string[]; sources: Source[]
  }
  moat?: {
    moat_type: string; moat_sources: { source: string; evidence: string; strength: string }[]; trend: string
    durability_years: number; threats: string[]; ten_billion_test: string; moat_score: number; summary_md: string; sources: Source[]
  }
  management?: {
    leaders: { name: string; role: string; tenure: string; notes: string }[]; insider_ownership: string
    capital_allocation_record: string; candor_assessment: string; incentives: string; governance_issues: string[]
    integrity_concern: boolean; integrity_concern_detail: string; management_score: number; summary_md: string; sources: Source[]
  }
  devils_advocate?: {
    failure_modes: { scenario: string; likelihood: string; impact: string; evidence: string }[]
    accounting_smells: string[]; country_risks: string[]; bias_warnings: string[]
    financial_strength_adjustment: number; fatal_flaw: boolean; fatal_flaw_detail: string; summary_md: string; sources: Source[]
  }
  committee?: {
    decision: Decision; conviction: string; thesis: string; buy_below_price: number | null
    valuation_assumptions: string; key_strengths: string[]; key_risks: string[]; thesis_breakers: string[]; memo_md: string
  }
}

export interface Report {
  ticker: string
  run: RunSummary & { error: string; llm_calls: number; finished_at: string | null }
  grade: Grade | null
  reports: Reports
  grade_history: { run_id: number; letter: string; score: number; decision: Decision; created_at: string; intrinsic_value: number | null; price: number | null }[]
}

export interface CompanyDetail extends WatchRow {
  company: { ticker: string; name: string; summary: string; website: string; industry: string; exchange: string; financial_currency: string; market_cap: number | null }
  financials: Record<string, number | string | null>[]
}

export interface RunEvent {
  run_id: number
  step: string
  status: string
  at?: string
  [k: string]: unknown
}

class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) {
    let msg = res.statusText
    try {
      const body = await res.json()
      msg = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail ?? body)
    } catch { /* not json */ }
    throw new ApiError(res.status, msg)
  }
  return res.json() as Promise<T>
}

const post = <T,>(path: string, body?: unknown) => req<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined })

export const api = {
  meta: () => req<Meta>('/meta'),
  watchlist: () => req<WatchRow[]>('/watchlist'),
  addToWatchlist: (ticker: string, opts: { notes?: string; target_price?: number | null; research?: boolean } = {}) =>
    post<WatchRow & { started_run_id: number | null }>(`/watchlist?research=${opts.research ? 'true' : 'false'}`,
      { ticker, notes: opts.notes ?? '', target_price: opts.target_price ?? null }),
  updateWatchlist: (ticker: string, notes: string, target_price: number | null) =>
    req<WatchRow>(`/watchlist/${encodeURIComponent(ticker)}`, { method: 'PATCH', body: JSON.stringify({ ticker, notes, target_price }) }),
  removeFromWatchlist: (ticker: string) => req<{ status: string }>(`/watchlist/${encodeURIComponent(ticker)}`, { method: 'DELETE' }),
  search: (q: string) => req<{ ticker: string; name: string; country: string; source: string }[]>(`/search?q=${encodeURIComponent(q)}`),
  company: (ticker: string) => req<CompanyDetail>(`/companies/${encodeURIComponent(ticker)}`),
  quant: (ticker: string) => req<QuantReport>(`/companies/${encodeURIComponent(ticker)}/quant`),
  prices: (ticker: string) => req<{ date: string; close: number }[]>(`/companies/${encodeURIComponent(ticker)}/prices`),
  startResearch: (ticker: string, fresh = false) => post<{ run_id: number }>(`/research/${encodeURIComponent(ticker)}?fresh=${fresh}`),
  retryRun: (runId: number) => post<{ run_id: number }>(`/runs/${runId}/retry`),
  runs: () => req<(RunSummary & { ticker: string; trigger: string; error: string; llm_calls: number; finished_at: string | null })[]>('/runs'),
  run: (runId: number) => req<RunSummary & { ticker: string; events: RunEvent[]; agents_done: string[]; error: string }>(`/runs/${runId}`),
  report: (ticker: string, runId?: number) => req<Report>(`/reports/${encodeURIComponent(ticker)}${runId ? `?run_id=${runId}` : ''}`),
  coverage: () => req<CoverageRow[]>('/grades'),
  scoutRun: (countries: string[] | null, include_ipos: boolean, batch?: number) => post<{ status: string }>('/scout/run', { countries, include_ipos, batch }),
  scoutCandidates: () => req<ScoutCandidate[]>('/scout/candidates'),
  dismissCandidate: (id: number) => post<{ status: string }>(`/scout/candidates/${id}/dismiss`),
  universeStats: () => req<{ country: string; name: string; members: number }[]>('/universe/stats'),
  monitorRun: (useLlm = true) => post<{ status: string }>(`/monitor/run?use_llm=${useLlm}`),
  alerts: () => req<Alert[]>('/alerts'),
  markAlertsRead: () => post<{ marked: number }>('/alerts/read'),
}

export function subscribeRun(runId: number, onEvent: (e: RunEvent) => void): () => void {
  const es = new EventSource(`/api/runs/${runId}/events`)
  es.addEventListener('progress', (msg) => {
    const ev = JSON.parse((msg as MessageEvent).data) as RunEvent
    if (ev.step !== 'heartbeat') onEvent(ev)
    if (ev.step === 'run' && (ev.status === 'done' || ev.status === 'failed')) es.close()
  })
  es.onerror = () => es.close()
  return () => es.close()
}
