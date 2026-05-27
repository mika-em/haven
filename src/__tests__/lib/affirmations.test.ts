import { getTodayAffirmation, SEED_AFFIRMATIONS } from '@/lib/affirmations'

// ── SEED_AFFIRMATIONS ─────────────────────────────────────────────────────────

describe('SEED_AFFIRMATIONS', () => {
  test('is a non-empty array', () => {
    expect(Array.isArray(SEED_AFFIRMATIONS)).toBe(true)
    expect(SEED_AFFIRMATIONS.length).toBeGreaterThan(0)
  })

  test('has at least 49 affirmations', () => {
    expect(SEED_AFFIRMATIONS.length).toBeGreaterThanOrEqual(49)
  })

  test('all entries are non-empty strings', () => {
    SEED_AFFIRMATIONS.forEach(a => {
      expect(typeof a).toBe('string')
      expect(a.trim().length).toBeGreaterThan(0)
    })
  })

  test('first affirmation is the expected text', () => {
    expect(SEED_AFFIRMATIONS[0]).toBe('I accept myself exactly as I am.')
  })
})

// ── getTodayAffirmation ───────────────────────────────────────────────────────

describe('getTodayAffirmation', () => {
  test('returns empty string for empty list', () => {
    expect(getTodayAffirmation([])).toBe('')
  })

  test('returns the single item from a 1-item list', () => {
    expect(getTodayAffirmation(['hello'])).toBe('hello')
  })

  test('returns a string from a multi-item list', () => {
    const list = ['a', 'b', 'c']
    const result = getTodayAffirmation(list)
    expect(list).toContain(result)
  })

  test('is deterministic for the same day', () => {
    // Both calls happen in the same test run = same day
    const list = SEED_AFFIRMATIONS
    expect(getTodayAffirmation(list)).toBe(getTodayAffirmation(list))
  })

  test('uses modulo so index never exceeds list length', () => {
    // Regardless of day-of-year the result must be in the list
    const list = ['x', 'y', 'z']
    const result = getTodayAffirmation(list)
    expect(['x', 'y', 'z']).toContain(result)
  })

  test('returns first element when list has 1 item (mod 1 = 0)', () => {
    expect(getTodayAffirmation(['only one'])).toBe('only one')
  })
})
