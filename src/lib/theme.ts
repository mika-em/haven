export type Theme = 'light' | 'dark' | 'system'
export type ColorTheme = 'haven' | 'sage' | 'ocean' | 'bloom'

const KEY       = 'haven_theme'
const COLOR_KEY = 'haven_color'

export function getColorTheme(): ColorTheme {
  try { return (localStorage.getItem(COLOR_KEY) as ColorTheme) ?? 'haven' } catch { return 'haven' }
}

export function setColorTheme(c: ColorTheme) {
  try { localStorage.setItem(COLOR_KEY, c) } catch {}
  applyColorTheme(c)
}

export function applyColorTheme(c: ColorTheme) {
  if (c === 'haven') document.documentElement.removeAttribute('data-color')
  else document.documentElement.setAttribute('data-color', c)
}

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
