import { Tooltip } from '@bitwin/ui'
import { Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { GLOSSARY, type GlossaryKey } from '../lib/glossary'

/** A small ⓘ button that explains a term in plain English on hover or focus. */
export function InfoTip({ term, side = 'top' }: { term: GlossaryKey; side?: 'top' | 'right' | 'bottom' | 'left' }) {
  const g = GLOSSARY[term]
  return (
    <Tooltip
      side={side}
      tone="dark"
      content={
        <span className="block max-w-xs text-left text-caption font-normal normal-case leading-snug">
          <span className="font-semibold">{g.term}</span>: {g.short}
        </span>
      }
    >
      <button
        type="button"
        aria-label={`What is ${g.term}?`}
        // Inside sortable headers and clickable rows: explaining a term must not trigger them.
        onClick={(e) => e.stopPropagation()}
        className="inline-flex h-4 w-4 shrink-0 cursor-help items-center justify-center rounded-full align-middle text-foreground-muted hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Info className="h-3.5 w-3.5" aria-hidden />
      </button>
    </Tooltip>
  )
}

/** A label followed by its ⓘ explanation, e.g. <Term k="mos">Margin of safety</Term>. */
export function Term({ k, children, side }: { k: GlossaryKey; children?: ReactNode; side?: 'top' | 'right' | 'bottom' | 'left' }) {
  return (
    <span className="inline-flex items-center gap-1">
      {children ?? GLOSSARY[k].term}
      <InfoTip term={k} side={side} />
    </span>
  )
}
