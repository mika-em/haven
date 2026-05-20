export type Theme = 'light' | 'dark' | 'system'

const KEY = 'haven_theme'

export function getTheme(): Theme {
  try { return (localStorage.getItem(KEY) as Theme) ?? 'system' } catch { return 'system' }
}

export function applyTheme(t: Theme) {
  const html = document.documentElement
  if (t === 'system') {
    html.removeAttribute('data-theme')
  } else {
    html.setAttribute('data-theme', t)
  }
}

export function setTheme(t: Theme) {
  try { localStorage.setItem(KEY, t) } catch {}
  applyTheme(t)
}

export function toggleTheme() {
  const current = getTheme()
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const effectiveDark = current === 'dark' || (current === 'system' && systemDark)
  const next: Theme = effectiveDark ? 'light' : 'dark'
  setTheme(next)
  return next
}
