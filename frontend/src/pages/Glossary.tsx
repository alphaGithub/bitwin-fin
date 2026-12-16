import { Card, SearchInput, Text } from '@bitwin/ui'
import { useMemo, useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { GLOSSARY, SECTIONS, type GlossaryEntry } from '../lib/glossary'

const INTRO: Record<string, string> = {
  'Grades & decisions': 'How the firm sums up a company.',
  'Price & value': 'Price is what you pay; value is what you get.',
  'Business quality': 'The four things that make a business worth owning.',
  Profitability: 'How much profit the business earns on its sales and its capital.',
  Growth: 'How fast the business has been growing.',
  'Cash & debt': 'Whether profits are real cash, and whether debt could sink the company.',
  'Valuation method': 'How we estimate what a business is worth.',
  Moat: 'What protects a business from competitors.',
  'Research process': 'How the firm works.',
  Data: 'Where the numbers come from, and their limits.',
}

export function Glossary() {
  const [q, setQ] = useState('')
  const entries = Object.values(GLOSSARY) as GlossaryEntry[]
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return needle ? entries.filter((e) => `${e.term} ${e.short} ${e.more ?? ''}`.toLowerCase().includes(needle)) : entries
  }, [q, entries])

  return (
    <>
      <PageHeader
        title="Glossary"
        subtitle="Every term used in the app, in plain English. Throughout the app you can also hover or tap the ⓘ next to a term."
        actions={<div className="w-72"><SearchInput value={q} onValueChange={setQ} placeholder="Search terms, e.g. margin of safety" /></div>}
      />
      <div className="flex flex-col gap-6">
        {SECTIONS.map((section) => {
          const items = filtered.filter((e) => e.section === section)
          if (!items.length) return null
          return (
            <Card key={section} padding="md">
              <Card.Header title={section} description={INTRO[section]} />
              <dl className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2">
                {items.map((e) => (
                  <div key={e.term}>
                    <dt className="text-body-sm font-semibold">{e.term}</dt>
                    <dd className="mt-0.5 text-body-sm text-foreground-muted">
                      {e.short}
                      {e.more && <span className="mt-1 block">{e.more}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          )
        })}
        {filtered.length === 0 && <Text tone="muted">No term matches “{q}”.</Text>}
      </div>
    </>
  )
}
