import { Text } from '@bitwin/ui'
import type { ReactNode } from 'react'
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import type { PerYear } from '../api'
import { chartColors, seriesColors } from '../lib/chartColors'
import { compact, money, pct } from '../lib/format'

const AXIS = { fontSize: 12 }

/** Legend in series order, with text in the text ink (the dot carries identity). */
function SeriesLegend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="mt-2 flex flex-wrap justify-center gap-4 text-caption text-foreground">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: i.color }} />{i.label}
        </span>
      ))}
    </div>
  )
}

function TooltipBox({ title, rows }: { title: ReactNode; rows: { color?: string; label: string; value: string }[] }) {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2 shadow-md">
      <Text size="xs" weight="semibold">{title}</Text>
      {rows.map((r) => (
        <div key={r.label} className="mt-1 flex items-center gap-2 text-caption">
          {r.color && <span className="inline-block h-2 w-2 rounded-full" style={{ background: r.color }} />}
          <span className="text-foreground-muted">{r.label}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums text-foreground">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

type TipProps = { active?: boolean; label?: unknown; payload?: readonly { name?: unknown; value?: unknown; color?: string }[] }
const n = (v: unknown) => Number(v)
const str = (v: unknown) => String(v ?? '')

/** Weekly price over 10 years against the committee's intrinsic value and buy-below price. */
export function PriceChart({ data, intrinsic, buyBelow, currency }: {
  data: { date: string; close: number }[]; intrinsic?: number | null; buyBelow?: number | null; currency: string
}) {
  const c = chartColors()
  const [s1] = seriesColors()
  const values = data.map((d) => d.close).concat([intrinsic ?? NaN, buyBelow ?? NaN].filter(Number.isFinite))
  const lo = Math.min(...values) * 0.9
  const hi = Math.max(...values) * 1.05
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data} margin={{ top: 16, right: 96, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="date" tick={{ ...AXIS, fill: c.muted }} stroke={c.grid} minTickGap={48}
          tickFormatter={(d: string) => d.slice(0, 4)} />
        <YAxis domain={[lo, hi]} tick={{ ...AXIS, fill: c.muted }} stroke={c.grid} width={64}
          tickFormatter={(v: number) => compact(v)} />
        <Tooltip cursor={{ stroke: c.muted, strokeDasharray: '3 3' }}
          content={({ active, payload, label }: TipProps) => active && payload?.length
            ? <TooltipBox title={str(label)} rows={[{ color: s1, label: 'Close', value: money(n(payload[0].value), currency) }]} /> : null} />
        {intrinsic != null && (
          <ReferenceLine y={intrinsic} stroke={c.muted} strokeDasharray="6 4" strokeWidth={1.5}
            label={{ value: `Intrinsic ${compact(intrinsic)}`, position: 'right', fill: c.text, fontSize: 12 }} />
        )}
        {buyBelow != null && (
          <ReferenceLine y={buyBelow} stroke={c.good} strokeDasharray="2 3" strokeWidth={1.5}
            label={{ value: `Buy below ${compact(buyBelow)}`, position: 'right', fill: c.text, fontSize: 12 }} />
        )}
        <Line type="monotone" dataKey="close" name="Close" stroke={s1} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}

const EARN_SERIES = [
  { key: 'revenue', label: 'Revenue' },
  { key: 'net_income', label: 'Net income' },
  { key: 'owner_earnings', label: 'Owner earnings' },
] as const

/** Revenue, net income and owner earnings by fiscal year (same unit, so one axis). */
export function EarningsChart({ rows, currency }: { rows: PerYear[]; currency: string }) {
  const c = chartColors()
  const colors = seriesColors()
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="year" tick={{ ...AXIS, fill: c.muted }} stroke={c.grid} />
        <YAxis tick={{ ...AXIS, fill: c.muted }} stroke={c.grid} width={64} tickFormatter={(v: number) => compact(v)} />
        <ReferenceLine y={0} stroke={c.muted} />
        <Tooltip cursor={{ fill: c.grid, opacity: 0.4 }}
          content={({ active, payload, label }: TipProps) => active && payload?.length
            ? <TooltipBox title={`FY${str(label)}`} rows={payload.map((p) => ({ color: p.color, label: str(p.name), value: `${compact(n(p.value))} ${currency}` }))} /> : null} />
        <Legend content={() => <SeriesLegend items={EARN_SERIES.map((x, i) => ({ label: x.label, color: colors[i] }))} />} />
        {EARN_SERIES.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} fill={colors[i]} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}

const RETURN_SERIES = [
  { key: 'roe', label: 'ROE' },
  { key: 'roic', label: 'ROIC' },
  { key: 'operating_margin', label: 'Operating margin', short: 'Op. margin' },
] as { key: 'roe' | 'roic' | 'operating_margin'; label: string; short?: string }[]

/** Return on equity, return on capital and operating margin (all ratios, so one % axis). */
export function ReturnsChart({ rows }: { rows: PerYear[] }) {
  const c = chartColors()
  const colors = seriesColors()
  const series = RETURN_SERIES.filter((s) => rows.some((r) => r[s.key] != null))
  const last = rows.length - 1
  // Deterministic end-label nudging: a label moves down one line for each series whose last
  // value sits just above it (within 6% of the plotted range), so close labels don't overlap.
  const lastVal = (k: string) => (rows[last]?.[k] as number | null) ?? null
  const all = rows.flatMap((r) => series.map((x) => r[x.key] as number | null)).filter((v): v is number => v != null)
  const span = Math.max(...all, 0.15) - Math.min(...all, 0) || 1
  const offset = (key: string) => {
    const v = lastVal(key)
    if (v == null) return 0
    return series.filter((o, j) => {
      const w = lastVal(o.key)
      const i = series.findIndex((x) => x.key === key)
      return o.key !== key && w != null && Math.abs(w - v) < span * 0.06 && (w > v || (w === v && j < i))
    }).length * 13
  }
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={rows} margin={{ top: 8, right: 92, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="year" tick={{ ...AXIS, fill: c.muted }} stroke={c.grid} />
        <YAxis tick={{ ...AXIS, fill: c.muted }} stroke={c.grid} width={48} tickFormatter={(v: number) => pct(v)} />
        <ReferenceLine y={0.15} stroke={c.muted} strokeDasharray="4 4"
          label={{ value: '15% bar', position: 'insideTopLeft', fill: c.muted, fontSize: 11 }} />
        <Tooltip cursor={{ stroke: c.muted, strokeDasharray: '3 3' }}
          content={({ active, payload, label }: TipProps) => active && payload?.length
            ? <TooltipBox title={`FY${str(label)}`} rows={payload.map((p) => ({ color: p.color, label: str(p.name), value: pct(n(p.value), 1) }))} /> : null} />
        <Legend content={() => <SeriesLegend items={series.map((x, i) => ({ label: x.label, color: colors[i] }))} />} />
        {series.map((s, i) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={colors[i]} strokeWidth={2}
            dot={{ r: 4, strokeWidth: 2, stroke: c.surface, fill: colors[i] }} activeDot={{ r: 5 }} connectNulls isAnimationActive={false}
            label={(p: { index?: number; x?: unknown; y?: unknown; value?: unknown }) => p.index === last && p.value != null
              ? <text x={n(p.x) + 8} y={n(p.y) + 4 + offset(s.key)} fontSize={11} fill={c.text}>{s.short ?? s.label} {pct(n(p.value))}</text>
              : <g />} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  )
}
