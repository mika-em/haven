import {
  computeTenure,
  getTenureContext,
  TENURE_TIERS,
  type TenureTier,
} from '@/lib/tenure'

// ── TENURE_TIERS constants ────────────────────────────────────────────────────

describe('TENURE_TIERS', () => {
  test('NEW boundary is 14', () => expect(TENURE_TIERS.NEW).toBe(14))
  test('BUILDING boundary is 60', () => expect(TENURE_TIERS.BUILDING).toBe(60))
})

// ── computeTenure ─────────────────────────────────────────────────────────────

describe('computeTenure', () => {
  test('day 0 → new', () => expect(computeTenure(0)).toBe('new'))
  test('day 1 → new', () => expect(computeTenure(1)).toBe('new'))
  test('day 13 → new (last new day)', () => expect(computeTenure(13)).toBe('new'))
  test('day 14 → building (first building day)', () => expect(computeTenure(14)).toBe('building'))
  test('day 30 → building', () => expect(computeTenure(30)).toBe('building'))
  test('day 59 → building (last building day)', () => expect(computeTenure(59)).toBe('building'))
  test('day 60 → established (first established day)', () => expect(computeTenure(60)).toBe('established'))
  test('day 100 → established', () => expect(computeTenure(100)).toBe('established'))
  test('day 365 → established', () => expect(computeTenure(365)).toBe('established'))
})

// ── getTenureContext ──────────────────────────────────────────────────────────

describe('getTenureContext', () => {
  test('new tenure context contains "brand new"', () => {
    const ctx = getTenureContext('new', 3)
    expect(ctx.toLowerCase()).toContain('brand new')
  })

  test('new tenure context references days joined', () => {
    const ctx = getTenureContext('new', 3)
    expect(ctx).toContain('3')
  })

  test('new tenure says "day" (singular) for 1 day', () => {
    const ctx = getTenureContext('new', 1)
    expect(ctx).toMatch(/\b1 day\b/)
    expect(ctx).not.toMatch(/\b1 days\b/)
  })

  test('new tenure says "days" (plural) for multiple days', () => {
    const ctx = getTenureContext('new', 5)
    expect(ctx).toMatch(/\b5 days\b/)
  })

  test('new context mentions zero pressure', () => {
    const ctx = getTenureContext('new', 2)
    expect(ctx.toLowerCase()).toContain('zero pressure')
  })

  test('building tenure context contains "building"', () => {
    const ctx = getTenureContext('building', 30)
    expect(ctx.toLowerCase()).toContain('building')
  })

  test('building tenure context references days', () => {
    const ctx = getTenureContext('building', 30)
    expect(ctx).toContain('30')
  })

  test('building tenure mentions avoiding "missed" framing', () => {
    const ctx = getTenureContext('building', 30)
    expect(ctx.toLowerCase()).toContain('avoid')
  })

  test('established tenure context references days', () => {
    const ctx = getTenureContext('established', 90)
    expect(ctx).toContain('90')
  })

  test('established tenure mentions real history / patterns', () => {
    const ctx = getTenureContext('established', 90)
    expect(ctx.toLowerCase()).toContain('history')
  })

  test('established tenure has warm companion tone', () => {
    const ctx = getTenureContext('established', 90)
    expect(ctx.toLowerCase()).toContain('companion')
  })

  test('each tier returns a non-empty string', () => {
    const tiers: TenureTier[] = ['new', 'building', 'established']
    tiers.forEach(t => {
      expect(getTenureContext(t, 50).length).toBeGreaterThan(10)
    })
  })
})
