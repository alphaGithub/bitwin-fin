import { Card, Text } from '@bitwin/ui'
import type { ReactNode } from 'react'

export function StatTile({ label, value, hint, icon }: { label: ReactNode; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <Card padding="md" className="min-w-0">
      <div className="flex items-start justify-between gap-2">
        <Text size="sm" tone="muted" as="div">{label}</Text>
        {icon && <span className="text-foreground-muted">{icon}</span>}
      </div>
      <div className="mt-1 text-h3 font-semibold tabular-nums">{value}</div>
      {hint && <Text size="xs" tone="muted" className="mt-1">{hint}</Text>}
    </Card>
  )
}
