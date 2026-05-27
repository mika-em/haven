import {
  getTheme,
  setTheme,
  applyTheme,
  toggleTheme,
  getColorTheme,
  setColorTheme,
  applyColorTheme,
  getNightModeOff,
  setNightModeOff,
  type Theme,
  type ColorTheme,
} from '@/lib/theme'

// jsdom provides localStorage — reset between tests
beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('data-color')
})

// ── getTheme / setTheme ────────────────────────────────────────────────────────

describe('getTheme', () => {
  test('returns "system" when nothing is stored', () => {
    expect(getTheme()).toBe('system')
  })

  test('returns stored theme', () => {
    localStorage.setItem('haven_theme', 'dark')
    expect(getTheme()).toBe('dark')
  })

  test('returns "light" when stored', () => {
    localStorage.setItem('haven_theme', 'light')
    expect(getTheme()).toBe('light')
  })
})

describe('setTheme', () => {
  test('persists the theme to localStorage', () => {
    setTheme('dark')
    expect(localStorage.getItem('haven_theme')).toBe('dark')
  })

  test('applies data-theme attribute for explicit themes', () => {
    setTheme('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  test('removes data-theme for system', () => {
    document.documentElement.setAttribute('data-theme', 'dark')
    setTheme('system')
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
  })
})

// ── applyTheme ────────────────────────────────────────────────────────────────

describe('applyTheme', () => {
  test('sets data-theme="dark" on html element', () => {
    applyTheme('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  test('removes data-theme for system', () => {
    document.documentElement.setAttribute('data-theme', 'light')
    applyTheme('system')
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
  })
})

// ── toggleTheme ───────────────────────────────────────────────────────────────

describe('toggleTheme', () => {
  test('toggles from dark to light', () => {
    localStorage.setItem('haven_theme', 'dark')
    // matchMedia returns false (not dark) — but we're currently dark
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation(() => ({ matches: false })),
    })
    const next = toggleTheme()
    expect(next).toBe('light')
  })

  test('toggles from light to dark', () => {
    localStorage.setItem('haven_theme', 'light')
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation(() => ({ matches: false })),
    })
    const next = toggleTheme()
    expect(next).toBe('dark')
  })

  test('system+dark → light', () => {
    localStorage.setItem('haven_theme', 'system')
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation(() => ({ matches: true })), // system dark = true
    })
    const next = toggleTheme()
    expect(next).toBe('light')
  })

  test('system+light → dark', () => {
    localStorage.setItem('haven_theme', 'system')
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation(() => ({ matches: false })),
    })
    const next = toggleTheme()
    expect(next).toBe('dark')
  })
})

// ── getColorTheme / setColorTheme ─────────────────────────────────────────────

describe('getColorTheme', () => {
  test('returns "haven" as default', () => {
    expect(getColorTheme()).toBe('haven')
  })

  test('returns stored color theme', () => {
    localStorage.setItem('haven_color', 'sage')
    expect(getColorTheme()).toBe('sage')
  })
})

describe('setColorTheme', () => {
  test('persists to localStorage', () => {
    setColorTheme('ocean')
    expect(localStorage.getItem('haven_color')).toBe('ocean')
  })

  test('sets data-color attribute for non-haven themes', () => {
    setColorTheme('bloom')
    expect(document.documentElement.getAttribute('data-color')).toBe('bloom')
  })

  test('removes data-color attribute for haven (default) theme', () => {
    document.documentElement.setAttribute('data-color', 'ocean')
    setColorTheme('haven')
    expect(document.documentElement.getAttribute('data-color')).toBeNull()
  })
})

// ── applyColorTheme ───────────────────────────────────────────────────────────

describe('applyColorTheme', () => {
  test('sets attribute for non-haven themes', () => {
    applyColorTheme('sage')
    expect(document.documentElement.getAttribute('data-color')).toBe('sage')
  })

  test('removes attribute for "haven"', () => {
    document.documentElement.setAttribute('data-color', 'sage')
    applyColorTheme('haven')
    expect(document.documentElement.getAttribute('data-color')).toBeNull()
  })
})

// ── getNightModeOff / setNightModeOff ─────────────────────────────────────────

describe('getNightModeOff', () => {
  test('returns false when nothing stored', () => {
    expect(getNightModeOff()).toBe(false)
  })

  test('returns true when "off" is stored', () => {
    localStorage.setItem('haven_night_override', 'off')
    expect(getNightModeOff()).toBe(true)
  })

  test('returns false for any other value', () => {
    localStorage.setItem('haven_night_override', 'on')
    expect(getNightModeOff()).toBe(false)
  })
})

describe('setNightModeOff', () => {
  test('stores "off" when called with true', () => {
    setNightModeOff(true)
    expect(localStorage.getItem('haven_night_override')).toBe('off')
  })

  test('removes the key when called with false', () => {
    localStorage.setItem('haven_night_override', 'off')
    setNightModeOff(false)
    expect(localStorage.getItem('haven_night_override')).toBeNull()
  })
})
