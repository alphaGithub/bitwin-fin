import '@bitwin/ui/tokens/css/base.css'
import './index.css'

import { BitwinUIProvider, TooltipProvider, type LinkComponentProps } from '@bitwin/ui'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { forwardRef, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link as RouterLink } from 'react-router-dom'
import App from './App'

// @bitwin/ui renders links with an `href`; route internal ones through React Router.
const AppLink = forwardRef<HTMLAnchorElement, LinkComponentProps>(({ href, ...props }, ref) =>
  /^(https?:|mailto:)/.test(href) ? <a ref={ref} href={href} {...props} /> : <RouterLink ref={ref} to={href} {...props} />)

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: false } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <BitwinUIProvider linkComponent={AppLink}>
          <TooltipProvider delayDuration={200}>
            <App />
          </TooltipProvider>
        </BitwinUIProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
