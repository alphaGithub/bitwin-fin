// Chart colours. Neutrals (grid, axis text, surface) come from @bitwin/ui's CSS tokens.
// Categorical series use the brand blue plus two slots from the validated reference palette,
// checked with the dataviz validator:
//   light  #4764cd,#f47230,#00b894 on #ffffff: all hard checks pass (contrast WARN, so
//          charts ship a table view)
//   dark   #5d77d3,#e76624,#00a888 on #111827: all checks pass
// Status colours (success/warning/error) are never used as series colours.

let probe: HTMLSpanElement | null = null

function token(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  // Semantic tokens are nested var() references, which SVG attributes can't resolve:
  // let the browser compute a concrete colour via a hidden probe element.
  if (!probe) {
    probe = document.createElement('span')
    probe.style.display = 'none'
    document.body.appendChild(probe)
  }
  probe.style.color = ''
  probe.style.color = `rgb(var(--color-${name}))`
  const resolved = getComputedStyle(probe).color
  return resolved && probe.style.color ? resolved : fallback
}

function isDark(): boolean {
  if (typeof document === 'undefined') return false
  const root = document.documentElement
  return root.dataset.theme === 'dark' || root.classList.contains('dark')
}

export function seriesColors(): [string, string, string] {
  return isDark() ? ['#5d77d3', '#e76624', '#00a888'] : ['#4764cd', '#f47230', '#00b894']
}

export function chartColors() {
  return {
    muted: token('foreground-muted', '#6b7280'),
    grid: token('border', '#e5e7eb'),
    text: token('foreground', '#111827'),
    surface: token('background', '#ffffff'),
    good: token('success-600', '#16a34a'), // status: the "buy zone" reference line only, always labelled
  }
}
