import { cn, Skeleton, Text } from '@bitwin/ui'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'

// @bitwin/ui has no Table atom yet, so this is a thin table styled with its tokens.

export interface Column<T> {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  sortValue?: (row: T) => number | string | null | undefined
  align?: 'left' | 'right' | 'center'
  className?: string
}

interface Props<T> {
  rows: T[] | undefined
  columns: Column<T>[]
  rowKey: (row: T) => string | number
  onRowClick?: (row: T) => void
  loading?: boolean
  empty?: ReactNode
  initialSort?: { key: string; dir: 'asc' | 'desc' }
}

export function DataTable<T>({ rows, columns, rowKey, onRowClick, loading, empty, initialSort }: Props<T>) {
  const [sort, setSort] = useState(initialSort)
  const sorted = useMemo(() => {
    if (!rows || !sort) return rows
    const col = columns.find((c) => c.key === sort.key)
    if (!col?.sortValue) return rows
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => {
      const va = col.sortValue!(a)
      const vb = col.sortValue!(b)
      if (va == null && vb == null) return 0
      if (va == null) return 1
      if (vb == null) return -1
      return va < vb ? -dir : va > vb ? dir : 0
    })
  }, [rows, sort, columns])

  const align = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left')

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-body-sm">
        <thead className="bg-surface">
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key
              return (
                <th
                  key={c.key}
                  scope="col"
                  className={cn('whitespace-nowrap border-b border-border px-3 py-2 font-medium text-foreground-muted', align(c.align),
                    c.sortValue && 'cursor-pointer select-none hover:text-foreground', c.className)}
                  onClick={c.sortValue ? () => setSort({ key: c.key, dir: active && sort?.dir === 'desc' ? 'asc' : 'desc' }) : undefined}
                  aria-sort={active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                >
                  <span className="inline-flex items-center gap-1">
                    {c.header}
                    {active && (sort?.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                  </span>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {loading &&
            Array.from({ length: 4 }).map((_, i) => (
              <tr key={`sk-${i}`}>
                {columns.map((c) => (
                  <td key={c.key} className="border-b border-border px-3 py-3"><Skeleton shape="text" /></td>
                ))}
              </tr>
            ))}
          {!loading && sorted?.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-3 py-10 text-center">
                {empty ?? <Text tone="muted" size="sm">Nothing here yet.</Text>}
              </td>
            </tr>
          )}
          {!loading &&
            sorted?.map((row) => (
              <tr
                key={rowKey(row)}
                className={cn('border-b border-border last:border-b-0 transition-colors', onRowClick && 'cursor-pointer hover:bg-surface')}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn('px-3 py-2.5 align-middle', c.align === 'right' && 'whitespace-nowrap', align(c.align), c.className)}>{c.cell(row)}</td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  )
}
