import {
  wheelAverage,
  WHEEL_AREAS,
  DEFAULT_WHEEL_SCORES,
  MOOD_STYLE,
  SLEEP_LABELS,
  WHEEL_PROMPTS,
  WHEEL_SHORT_LABELS,
  type WheelArea,
  type MoodId,
} from '@/lib/self'

// ── wheelAverage ──────────────────────────────────────────────────────────────

describe('wheelAverage', () => {
  test('returns 5 for all-5 default scores', () => {
    expect(wheelAverage(DEFAULT_WHEEL_SCORES)).toBe(5)
  })

  test('returns 10 for all-10 scores', () => {
    const perfect = Object.fromEntries(
      WHEEL_AREAS.map(a => [a.id, 10])
    ) as Record<WheelArea, number>
    expect(wheelAverage(perfect)).toBe(10)
  })

  test('returns 1 for all-1 scores', () => {
    const lowest = Object.fromEntries(
      WHEEL_AREAS.map(a => [a.id, 1])
    ) as Record<WheelArea, number>
    expect(wheelAverage(lowest)).toBe(1)
  })

  test('calculates average correctly for mixed scores', () => {
    // 4 areas at 10, 4 areas at 0 → average = 5.0
    const mixed = Object.fromEntries(
      WHEEL_AREAS.map((a, i) => [a.id, i < 4 ? 10 : 0])
    ) as Record<WheelArea, number>
    expect(wheelAverage(mixed)).toBe(5)
  })

  test('rounds to one decimal place', () => {
    // Use scores that produce a non-integer average
    const scores = Object.fromEntries(
      WHEEL_AREAS.map((a, i) => [a.id, i === 0 ? 7 : 5])
    ) as Record<WheelArea, number>
    const avg = wheelAverage(scores)
    expect(avg.toString()).toMatch(/^\d+(\.\d)?$/)
  })

  test('falls back to 5 for missing areas', () => {
    // Empty record — every area missing → defaults to 5 per area
    const empty = {} as Record<WheelArea, number>
    expect(wheelAverage(empty)).toBe(5)
  })
})

// ── WHEEL_AREAS ───────────────────────────────────────────────────────────────

describe('WHEEL_AREAS', () => {
  test('has exactly 8 areas', () => {
    expect(WHEEL_AREAS).toHaveLength(8)
  })

  test('each area has id, label, and color', () => {
    WHEEL_AREAS.forEach(a => {
      expect(typeof a.id).toBe('string')
      expect(typeof a.label).toBe('string')
      expect(typeof a.color).toBe('string')
    })
  })

  test('contains physical_health', () => {
    expect(WHEEL_AREAS.map(a => a.id)).toContain('physical_health')
  })

  test('contains purpose', () => {
    expect(WHEEL_AREAS.map(a => a.id)).toContain('purpose')
  })
})

// ── DEFAULT_WHEEL_SCORES ──────────────────────────────────────────────────────

describe('DEFAULT_WHEEL_SCORES', () => {
  test('all 8 areas default to 5', () => {
    WHEEL_AREAS.forEach(a => {
      expect(DEFAULT_WHEEL_SCORES[a.id]).toBe(5)
    })
  })

  test('has exactly 8 keys', () => {
    expect(Object.keys(DEFAULT_WHEEL_SCORES)).toHaveLength(8)
  })
})

// ── MOOD_STYLE ────────────────────────────────────────────────────────────────

describe('MOOD_STYLE', () => {
  const moods: MoodId[] = ['great', 'good', 'okay', 'low', 'rough']

  test('has all 5 mood keys', () => {
    moods.forEach(m => expect(MOOD_STYLE[m]).toBeDefined())
  })

  test('each mood has label, color, and bg', () => {
    moods.forEach(m => {
      expect(typeof MOOD_STYLE[m].label).toBe('string')
      expect(typeof MOOD_STYLE[m].color).toBe('string')
      expect(typeof MOOD_STYLE[m].bg).toBe('string')
    })
  })
})

// ── SLEEP_LABELS ──────────────────────────────────────────────────────────────

describe('SLEEP_LABELS', () => {
  test('has great, good, okay, poor', () => {
    expect(SLEEP_LABELS.great).toBeDefined()
    expect(SLEEP_LABELS.good).toBeDefined()
    expect(SLEEP_LABELS.okay).toBeDefined()
    expect(SLEEP_LABELS.poor).toBeDefined()
  })
})

// ── WHEEL_SHORT_LABELS ────────────────────────────────────────────────────────

describe('WHEEL_SHORT_LABELS', () => {
  test('all 8 areas have a short label', () => {
    WHEEL_AREAS.forEach(a => {
      expect(typeof WHEEL_SHORT_LABELS[a.id]).toBe('string')
      expect(WHEEL_SHORT_LABELS[a.id].length).toBeGreaterThan(0)
    })
  })
})

// ── WHEEL_PROMPTS ─────────────────────────────────────────────────────────────

describe('WHEEL_PROMPTS', () => {
  test('all 8 areas have a prompt', () => {
    WHEEL_AREAS.forEach(a => {
      expect(typeof WHEEL_PROMPTS[a.id]).toBe('string')
      expect(WHEEL_PROMPTS[a.id].length).toBeGreaterThan(5)
    })
  })
})
