import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { Company } from './pages/Company'
import { Coverage } from './pages/Coverage'
import { Dashboard } from './pages/Dashboard'
import { Discover } from './pages/Discover'
import { Runs } from './pages/Runs'
import { Settings } from './pages/Settings'
import { Glossary } from './pages/Glossary'

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="coverage" element={<Coverage />} />
        <Route path="discover" element={<Discover />} />
        <Route path="runs" element={<Runs />} />
        <Route path="settings" element={<Settings />} />
        <Route path="glossary" element={<Glossary />} />
        <Route path="company/:ticker" element={<Company />} />
      </Route>
    </Routes>
  )
}
