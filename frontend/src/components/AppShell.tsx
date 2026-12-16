import { CountBadge, Text, cn } from '@bitwin/ui'
import { useQuery } from '@tanstack/react-query'
import { Activity, BookOpenCheck, Compass, GraduationCap, LayoutDashboard, Settings, Telescope } from 'lucide-react'
import type { ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { api } from '../api'
import { AddTickerDialog } from './AddTickerDialog'

const NAV: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/', label: 'Watchlist', icon: <LayoutDashboard className="h-4 w-4" /> },
  { to: '/coverage', label: 'Coverage', icon: <BookOpenCheck className="h-4 w-4" /> },
  { to: '/discover', label: 'Discover', icon: <Telescope className="h-4 w-4" /> },
  { to: '/runs', label: 'Research runs', icon: <Activity className="h-4 w-4" /> },
  { to: '/settings', label: 'The firm', icon: <Settings className="h-4 w-4" /> },
  { to: '/glossary', label: 'Glossary', icon: <GraduationCap className="h-4 w-4" /> },
]

export function AppShell() {
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: api.alerts, refetchInterval: 60_000 })
  const unread = alerts.data?.filter((a) => !a.read).length ?? 0

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-surface px-3 py-5 md:flex">
        <div className="mb-6 flex items-center gap-2 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-white">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <div className="text-body font-semibold leading-tight">Bitwin Fin</div>
            <Text size="xs" tone="muted">Buffett · Munger research</Text>
          </div>
        </div>
        <nav className="flex flex-col gap-1">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}
              className={({ isActive }) => cn(
                'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-body-sm transition-colors',
                isActive ? 'bg-primary-50 font-medium text-primary-700' : 'text-foreground-muted hover:bg-surface-muted hover:text-foreground',
              )}>
              {n.icon}
              <span className="flex-1">{n.label}</span>
              {n.to === '/' && unread > 0 && <CountBadge count={unread} tone="error" />}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto px-2">
          <Text size="xs" tone="muted" className="italic">
            “Rule No. 1: Never lose money. Rule No. 2: Never forget rule No. 1.”
          </Text>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-background/90 px-6 py-3 backdrop-blur">
          <nav className="flex gap-3 md:hidden">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} className="text-foreground-muted" aria-label={n.label}>{n.icon}</NavLink>)}
          </nav>
          <div className="hidden md:block" />
          <AddTickerDialog />
        </header>
        <main className="mx-auto w-full max-w-screen-xl flex-1 px-6 py-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
