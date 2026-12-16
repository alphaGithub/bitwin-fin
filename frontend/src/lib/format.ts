import type { Decision } from '../api'

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info'

export const COUNTRY: Record<string, { name: string; flag: string }> = {
  US: { name: 'United States', flag: '🇺🇸' },
  CN: { name: 'China', flag: '🇨🇳' },
  DE: { name: 'Germany', flag: '🇩🇪' },
  JP: { name: 'Japan', flag: '🇯🇵' },
  IN: { name: 'India', flag: '🇮🇳' },
  GB: { name: 'United Kingdom', flag: '🇬🇧' },
  FR: { name: 'France', flag: '🇫🇷' },
  IT: { name: 'Italy', flag: '🇮🇹' },
  CA: { name: 'Canada', flag: '🇨🇦' },
  BR: { name: 'Brazil', flag: '🇧🇷' },
}

export const flag = (code?: string) => (code && COUNTRY[code]?.flag) || '🌐'

export function money(v: number | null | undefined, currency = '', digits = 2): string {
  if (v == null || Number.isNaN(v)) return '—'
  const s = v.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
  return currency ? `${s} ${currency}` : s
}

export function compact(v: number | null | undefined, prefix = ''): string {
  if (v == null || Number.isNaN(v)) return '—'
  const a = Math.abs(v)
  const units: [number, string][] = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  for (const [d, u] of units) if (a >= d) return `${prefix}${(v / d).toFixed(a / d >= 100 ? 0 : 1)}${u}`
  return `${prefix}${v.toFixed(0)}`
}

export function pct(v: number | null | undefined, digits = 0): string {
  if (v == null || Number.isNaN(v)) return '—'
  return `${(v * 100).toFixed(digits)}%`
}

export function num(v: number | null | undefined, digits = 1): string {
  if (v == null || Number.isNaN(v)) return '—'
  return v.toFixed(digits)
}

export function gradeTone(letter?: string | null): Tone {
  if (!letter) return 'neutral'
  if (letter.startsWith('A')) return 'success'
  if (letter.startsWith('B')) return 'primary'
  if (letter.startsWith('C')) return 'warning'
  return 'error'
}

export const DECISION: Record<Decision, { label: string; tone: Tone; hint: string }> = {
  BUY: { label: 'Buy', tone: 'success', hint: 'Wonderful business at a price with a margin of safety' },
  WATCH: { label: 'Watch', tone: 'info', hint: 'Good business, wrong price: wait patiently' },
  AVOID: { label: 'Avoid', tone: 'error', hint: 'Not a business we want to own' },
  TOO_HARD: { label: 'Too hard', tone: 'neutral', hint: 'Outside our circle of competence' },
}

export function mosTone(m: number | null | undefined): Tone {
  if (m == null) return 'neutral'
  if (m >= 0.25) return 'success'
  if (m >= 0) return 'warning'
  return 'error'
}

export function ago(iso?: string | null): string {
  if (!iso) return '—'
  const t = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`).getTime()
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

export const STEP_LABEL: Record<string, string> = {
  data_clerk: 'Data Clerk',
  quant: 'Quant Analyst',
  business: 'Business Analyst',
  moat: 'Moat Analyst',
  management: 'Management Analyst',
  devils_advocate: "Devil's Advocate",
  committee: 'Investment Committee',
  grade: 'Grade',
}

export const PIPELINE = ['data_clerk', 'quant', 'business', 'moat', 'management', 'devils_advocate', 'committee', 'grade']
