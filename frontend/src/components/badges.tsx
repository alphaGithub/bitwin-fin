import { Badge, Tooltip } from '@bitwin/ui'
import type { Decision } from '../api'
import { DECISION, gradeTone, mosTone, pct } from '../lib/format'

export function GradeBadge({ letter, score, size = 'md' }: { letter?: string | null; score?: number | null; size?: 'sm' | 'md' }) {
  if (!letter) {
    return (
      <Tooltip content="The firm hasn't researched this company yet. Click Research to run the analysts.">
        <span><Badge tone="neutral" size={size}>Not graded</Badge></span>
      </Tooltip>
    )
  }
  return (
    <Tooltip content={`Grade ${letter}${score != null ? `: scored ${score.toFixed(0)} out of 100` : ''}. A = outstanding, B = good, C = average, D/F = poor.`}>
      <span>
        <Badge tone={gradeTone(letter)} appearance="solid" size={size}>
          <span className="font-semibold">{letter}</span>
          {score != null && <span className="opacity-80 ml-1">{score.toFixed(0)}</span>}
        </Badge>
      </span>
    </Tooltip>
  )
}

export function DecisionBadge({ decision, size = 'md' }: { decision?: Decision | null; size?: 'sm' | 'md' }) {
  if (!decision) return null
  const d = DECISION[decision]
  return (
    <Tooltip content={d.hint}>
      <span>
        <Badge tone={d.tone} appearance="soft" size={size} dot>{d.label}</Badge>
      </span>
    </Tooltip>
  )
}

export function MosBadge({ value, size = 'sm' }: { value: number | null | undefined; size?: 'sm' | 'md' }) {
  if (value == null) return <span className="text-foreground-muted">—</span>
  if (value < -1) {
    // Margin of safety is unbounded below; past −100% "price is N× value" reads better.
    return (
      <Tooltip content={`Margin of safety ${pct(value)}: the price is ${(1 - value).toFixed(1)}× the conservative intrinsic value`}>
        <span><Badge tone="error" appearance="outline" size={size}>price {(1 - value).toFixed(1)}× value</Badge></span>
      </Tooltip>
    )
  }
  return <Badge tone={mosTone(value)} appearance="outline" size={size}>{value >= 0 ? '+' : ''}{pct(value)}</Badge>
}
