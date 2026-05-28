import {
  isDueOn,
  consistencyRate,
  currentStreak,
  bestStreak,
  type Habit,
  type HabitCompletion,
} from '@/lib/habits'

// ── Test fixtures ─────────────────────────────────────────────────────────────

const TODAY = '2026-05-28'  // Thursday

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    user_id: 'u1',
    name: 'Test habit',
    icon_idx: 0,
    sort_order: 0,
    created_at: '2026-01-01T00:00:00Z',
    schedule_type: 'daily',
    schedule_days: null,
    weekly_target: null,
    interval_days: null,
    measure_type: 'binary',
    target_value: null,
    target_unit: null,
    reminder_time: null,
    routine_anchor: null,
    energy_tag: null,
    status: 'active',
    ...overrides,
  }
}

/** Build a completion record. value defaults to 1, skipped defaults to false. */
function comp(date: string, opts: { value?: number; skipped?: boolean } = {}): HabitCompletion {
  return {
    habit_id: 'h1',
    user_id:  'u1',
    date,
    value:   opts.value   ?? 1,
    skipped: opts.skipped ?? false,
    note:    null,
  }
}

/** Returns an array of completion records for consecutive days ending on endDate. */
function streak(endDate: string, length: number): HabitCompletion[] {
  const result: HabitCompletion[] = []
  const d = new Date(endDate + 'T12:00:00')
  for (let i = 0; i < length; i++) {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    result.push(comp(`${y}-${m}-${day}`))
    d.setDate(d.getDate() - 1)
  }
  return result
}

// ── isDueOn ───────────────────────────────────────────────────────────────────

describe('isDueOn — daily', () => {
  const h = makeHabit({ schedule_type: 'daily' })

  test('true on a weekday',  () => expect(isDueOn(h, '2026-05-28')).toBe(true))
  test('true on a weekend',  () => expect(isDueOn(h, '2026-05-31')).toBe(true))
  test('true on any date',   () => expect(isDueOn(h, '2026-01-01')).toBe(true))
})

describe('isDueOn — weekdays', () => {
  // Mon=1, Tue=2, Wed=3, Thu=4, Fri=5
  const h = makeHabit({ schedule_type: 'weekdays', schedule_days: [1, 2, 3, 4, 5] })

  test('true on Monday (2026-05-25)',   () => expect(isDueOn(h, '2026-05-25')).toBe(true))
  test('true on Thursday (2026-05-28)', () => expect(isDueOn(h, '2026-05-28')).toBe(true))
  test('false on Saturday (2026-05-30)',() => expect(isDueOn(h, '2026-05-30')).toBe(false))
  test('false on Sunday (2026-05-31)',  () => expect(isDueOn(h, '2026-05-31')).toBe(false))
})

describe('isDueOn — weekdays weekend-only', () => {
  // Sat=6, Sun=0
  const h = makeHabit({ schedule_type: 'weekdays', schedule_days: [0, 6] })

  test('true on Saturday',  () => expect(isDueOn(h, '2026-05-30')).toBe(true))
  test('true on Sunday',    () => expect(isDueOn(h, '2026-05-31')).toBe(true))
  test('false on Wednesday',() => expect(isDueOn(h, '2026-05-27')).toBe(false))
})

describe('isDueOn — weekdays empty schedule_days fallback', () => {
  const h = makeHabit({ schedule_type: 'weekdays', schedule_days: [] })
  test('falls back to true every day', () => {
    expect(isDueOn(h, '2026-05-28')).toBe(true)
    expect(isDueOn(h, '2026-05-31')).toBe(true)
  })
})

describe('isDueOn — weekly_target', () => {
  const h = makeHabit({ schedule_type: 'weekly_target', weekly_target: 3 })

  test('true on any weekday', () => expect(isDueOn(h, '2026-05-28')).toBe(true))
  test('true on weekend',     () => expect(isDueOn(h, '2026-05-31')).toBe(true))
})

describe('isDueOn — interval', () => {
  // Created 2026-05-01 (Friday). interval_days=3 → due on May 1, 4, 7, 10...
  const h = makeHabit({
    schedule_type: 'interval',
    interval_days: 3,
    created_at:    '2026-05-01T00:00:00Z',
  })

  test('true on created_at day',          () => expect(isDueOn(h, '2026-05-01')).toBe(true))
  test('false one day after created_at',  () => expect(isDueOn(h, '2026-05-02')).toBe(false))
  test('false two days after created_at', () => expect(isDueOn(h, '2026-05-03')).toBe(false))
  test('true three days after',           () => expect(isDueOn(h, '2026-05-04')).toBe(true))
  test('true six days after (2× interval)',() => expect(isDueOn(h, '2026-05-07')).toBe(true))
  test('false before created_at',          () => expect(isDueOn(h, '2026-04-30')).toBe(false))
})

describe('isDueOn — interval every day (interval_days=1)', () => {
  const h = makeHabit({ schedule_type: 'interval', interval_days: 1, created_at: '2026-01-01T00:00:00Z' })
  test('true on created_at', () => expect(isDueOn(h, '2026-01-01')).toBe(true))
  test('true next day',      () => expect(isDueOn(h, '2026-01-02')).toBe(true))
  test('true any day after', () => expect(isDueOn(h, '2026-05-28')).toBe(true))
})

// ── consistencyRate ───────────────────────────────────────────────────────────

describe('consistencyRate — daily', () => {
  const h = makeHabit()

  test('all 30 days completed → 1', () => {
    const comps = streak(TODAY, 30)
    expect(consistencyRate(h, comps, 30, TODAY)).toBeCloseTo(1)
  })

  test('no completions → 0', () => {
    expect(consistencyRate(h, [], 30, TODAY)).toBeCloseTo(0)
  })

  test('half completed → 0.5', () => {
    // Complete odd-indexed days only (15 out of 30)
    const comps: HabitCompletion[] = []
    const d = new Date(TODAY + 'T12:00:00')
    for (let i = 0; i < 30; i++) {
      const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
      if (i % 2 === 0) comps.push(comp(ds))
      d.setDate(d.getDate() - 1)
    }
    expect(consistencyRate(h, comps, 30, TODAY)).toBeCloseTo(0.5)
  })

  test('skipped days excluded from denominator', () => {
    // 28 completed + 2 skipped in a 30-day window → 28/28 = 1
    const comps = streak(TODAY, 28)
    comps.push(comp('2026-04-29', { skipped: true }))
    comps.push(comp('2026-04-30', { skipped: true }))
    expect(consistencyRate(h, comps, 30, TODAY)).toBeCloseTo(1)
  })

  test('empty window → 1 (nothing to miss)', () => {
    // Habit created today; windowDays=0 → no due days
    expect(consistencyRate(h, [], 0, TODAY)).toBe(1)
  })
})

describe('consistencyRate — weekdays (Mon–Fri)', () => {
  // Mon=1, Wed=3, Fri=5
  const h = makeHabit({ schedule_type: 'weekdays', schedule_days: [1, 3, 5] })

  test('completing all scheduled days → 1', () => {
    // 2026-05-28 is Thursday. The Mon/Wed/Fri days in the last 14 days:
    // May 27(Wed)✓, May 25(Mon)✓, May 22(Fri)✓, May 20(Wed)✓, May 18(Mon)✓, May 15(Fri)✓
    const scheduledDays = ['2026-05-27','2026-05-25','2026-05-22','2026-05-20','2026-05-18','2026-05-15']
    const comps = scheduledDays.map(d => comp(d))
    expect(consistencyRate(h, comps, 14, TODAY)).toBeCloseTo(1)
  })

  test('missing a scheduled day reduces rate', () => {
    // 6 scheduled days total, complete 5 → 5/6
    const scheduledDays = ['2026-05-27','2026-05-25','2026-05-22','2026-05-20','2026-05-18']
    // omit 2026-05-15
    const comps = scheduledDays.map(d => comp(d))
    expect(consistencyRate(h, comps, 14, TODAY)).toBeCloseTo(5 / 6)
  })
})

describe('consistencyRate — weekly_target', () => {
  const h = makeHabit({ schedule_type: 'weekly_target', weekly_target: 3 })

  test('target met every complete week in window → 1', () => {
    // windowDays=14; TODAY=Thu May 28. Complete weeks in window: May 18–24, May 11–17
    // (current partial week May 25–28 is excluded from denominator)
    const comps = [
      comp('2026-05-18'), comp('2026-05-19'), comp('2026-05-20'), // week of May 18 → 3 ✓
      comp('2026-05-11'), comp('2026-05-12'), comp('2026-05-13'), // week of May 11 → 3 ✓
    ]
    expect(consistencyRate(h, comps, 14, TODAY)).toBeCloseTo(1)
  })

  test('no completions in complete weeks → 0', () => {
    expect(consistencyRate(h, [], 14, TODAY)).toBeCloseTo(0)
  })

  test('one of two complete weeks met → 0.5', () => {
    // windowDays=21 so the cutoff is May 7 — both the May 18 and May 11 weeks
    // start after May 7, so both are included as complete weeks.
    const comps = [
      comp('2026-05-18'), comp('2026-05-19'), comp('2026-05-20'), // week May 18: 3 ✓
      // week of May 11: only 2 completions (target=3) → not met
      comp('2026-05-11'), comp('2026-05-12'),
    ]
    expect(consistencyRate(h, comps, 21, TODAY)).toBeCloseTo(0.5)
  })

  test('all-skipped week excluded from denominator', () => {
    // Two complete weeks; one all-skipped, one met → 1/1 = 1
    const comps = [
      comp('2026-05-18'), comp('2026-05-19'), comp('2026-05-20'), // met ✓
      comp('2026-05-11', { skipped: true }),
      comp('2026-05-12', { skipped: true }),
      comp('2026-05-13', { skipped: true }),  // all-skipped week → excluded
    ]
    expect(consistencyRate(h, comps, 14, TODAY)).toBeCloseTo(1)
  })
})

// ── currentStreak ─────────────────────────────────────────────────────────────

describe('currentStreak — daily', () => {
  const h = makeHabit()

  test('0 when no completions', () => {
    expect(currentStreak(h, [], TODAY)).toBe(0)
  })

  test('0 when today is not completed', () => {
    const comps = streak('2026-05-27', 5)  // done up to yesterday
    expect(currentStreak(h, comps, TODAY)).toBe(0)
  })

  test('counts today plus consecutive prior days', () => {
    const comps = streak(TODAY, 7)
    expect(currentStreak(h, comps, TODAY)).toBe(7)
  })

  test('stops at first missed due day', () => {
    // Done today + 3 days, gap on May 24, done before that
    const comps = [
      ...streak(TODAY, 4),          // May 25–28
      comp('2026-05-23'),           // done — but gap on May 24 breaks chain
    ]
    expect(currentStreak(h, comps, TODAY)).toBe(4)
  })

  test('skipped day is forgiven — streak continues through it', () => {
    // Done May 28, skipped May 27, done May 22–26 → streak = 6 (not broken)
    const comps = [
      comp(TODAY),
      comp('2026-05-27', { skipped: true }),
      ...streak('2026-05-26', 5),
    ]
    expect(currentStreak(h, comps, TODAY)).toBe(6)
  })

  test('multiple consecutive skips are all forgiven', () => {
    // Done May 28, skipped May 25–27, done May 22–24
    const comps = [
      comp(TODAY),
      comp('2026-05-27', { skipped: true }),
      comp('2026-05-26', { skipped: true }),
      comp('2026-05-25', { skipped: true }),
      ...streak('2026-05-24', 3),
    ]
    expect(currentStreak(h, comps, TODAY)).toBe(4)
  })
})

describe('currentStreak — weekdays (Mon–Fri only)', () => {
  const h = makeHabit({ schedule_type: 'weekdays', schedule_days: [1, 2, 3, 4, 5] })
  // TODAY = Thursday May 28. Mon–Thu this week are all due.

  test('done all 4 weekdays so far this week → streak 4', () => {
    const comps = [
      comp('2026-05-28'), // Thu
      comp('2026-05-27'), // Wed
      comp('2026-05-26'), // Tue
      comp('2026-05-25'), // Mon
    ]
    expect(currentStreak(h, comps, TODAY)).toBe(4)
  })

  test('weekend days are not due — ignored when walking back', () => {
    // Last Friday done, full last week done → streak continues across weekend
    const comps = [
      comp('2026-05-28'), // Thu
      comp('2026-05-27'), // Wed
      comp('2026-05-26'), // Tue
      comp('2026-05-25'), // Mon
      // Sat 23 + Sun 24 — not due, ignored
      comp('2026-05-22'), // Fri last week
      comp('2026-05-21'), // Thu
    ]
    expect(currentStreak(h, comps, TODAY)).toBe(6)
  })
})

describe('currentStreak — weekly_target', () => {
  const h = makeHabit({ schedule_type: 'weekly_target', weekly_target: 3 })

  test('0 when no completions', () => {
    expect(currentStreak(h, [], TODAY)).toBe(0)
  })

  test('counts weeks where target was met', () => {
    // TODAY = Thu May 28 (current partial week)
    // Current week so far: 3 completions → target met → counts
    // Previous week (May 18–24): 3 completions → counts
    const comps = [
      comp('2026-05-26'), comp('2026-05-27'), comp('2026-05-28'), // current week: 3 ✓
      comp('2026-05-18'), comp('2026-05-19'), comp('2026-05-20'), // prev week: 3 ✓
    ]
    expect(currentStreak(h, comps, TODAY)).toBe(2)
  })

  test('current week not yet at target — does not break streak from prior weeks', () => {
    // Current week: only 1 completion (target=3, not met) → not counted but not a break
    // Previous 2 weeks both met → streak = 2
    const comps = [
      comp('2026-05-28'),                                          // current week: 1 (pending)
      comp('2026-05-18'), comp('2026-05-19'), comp('2026-05-20'), // prev week: 3 ✓
      comp('2026-05-11'), comp('2026-05-12'), comp('2026-05-13'), // 2 weeks ago: 3 ✓
    ]
    expect(currentStreak(h, comps, TODAY)).toBe(2)
  })

  test('all-skipped week is forgiven — does not break streak but does not count', () => {
    // Current week: target met → counts (streak=1)
    // Previous week: all skipped → forgiven (streak stays 1, doesn't break)
    // 2 weeks ago: target met → counts (streak=2)
    const comps = [
      comp('2026-05-26'), comp('2026-05-27'), comp('2026-05-28'), // current week ✓
      comp('2026-05-18', { skipped: true }),
      comp('2026-05-19', { skipped: true }),
      comp('2026-05-20', { skipped: true }), // prev week all-skipped → forgiven
      comp('2026-05-11'), comp('2026-05-12'), comp('2026-05-13'), // 2 weeks ago ✓
    ]
    expect(currentStreak(h, comps, TODAY)).toBe(2)
  })
})

describe('currentStreak — interval (every 3 days)', () => {
  const h = makeHabit({
    schedule_type: 'interval',
    interval_days: 3,
    created_at:    '2026-05-01T00:00:00Z',
  })
  // Due dates from May 1: May 1, 4, 7, 10, 13, 16, 19, 22, 25, 28

  test('done on all due dates up to today → correct count', () => {
    const dueDates = ['2026-05-28','2026-05-25','2026-05-22','2026-05-19',
                      '2026-05-16','2026-05-13','2026-05-10']
    const comps = dueDates.map(d => comp(d))
    expect(currentStreak(h, comps, TODAY)).toBe(7)
  })

  test('0 if today (a due day) is not completed', () => {
    // May 28 is due but not done
    const comps = [comp('2026-05-25'), comp('2026-05-22')]
    expect(currentStreak(h, comps, TODAY)).toBe(0)
  })

  test('non-due days between due dates are ignored', () => {
    // Done May 28, May 25 — gap on May 26/27 is not a due day
    const comps = [comp('2026-05-28'), comp('2026-05-25')]
    expect(currentStreak(h, comps, TODAY)).toBe(2)
  })
})

// ── bestStreak ────────────────────────────────────────────────────────────────

describe('bestStreak — daily', () => {
  const h = makeHabit()

  test('0 with no completions', () => {
    expect(bestStreak(h, [], TODAY)).toBe(0)
  })

  test('picks the longest run', () => {
    // Run of 10, gap, run of 5
    const comps = [
      ...streak('2026-05-10', 10),  // May 1–10
      ...streak(TODAY, 5),           // May 24–28
    ]
    expect(bestStreak(h, comps, TODAY)).toBe(10)
  })

  test('skipped days do not break the streak', () => {
    // 5 done, 2 skipped, 5 done → best = 10 (skips forgiven)
    const comps = [
      ...streak('2026-05-28', 5),
      comp('2026-05-23', { skipped: true }),
      comp('2026-05-22', { skipped: true }),
      ...streak('2026-05-21', 5),
    ]
    expect(bestStreak(h, comps, TODAY)).toBe(10)
  })

  test('single completion → best = 1', () => {
    expect(bestStreak(h, [comp(TODAY)], TODAY)).toBe(1)
  })

  test('consecutive skips only → best = 0', () => {
    const comps = [
      comp('2026-05-28', { skipped: true }),
      comp('2026-05-27', { skipped: true }),
    ]
    expect(bestStreak(h, comps, TODAY)).toBe(0)
  })
})

describe('bestStreak — weekdays (Mon–Fri)', () => {
  const h = makeHabit({ schedule_type: 'weekdays', schedule_days: [1, 2, 3, 4, 5] })

  test('done every weekday for 2 weeks → best = 10', () => {
    const comps = [
      // Week of May 25
      comp('2026-05-25'), comp('2026-05-26'), comp('2026-05-27'), comp('2026-05-28'),
      // Week of May 18
      comp('2026-05-18'), comp('2026-05-19'), comp('2026-05-20'),
      comp('2026-05-21'), comp('2026-05-22'),
    ]
    // May 18 Mon → May 28 Thu = 9 consecutive due weekdays
    expect(bestStreak(h, comps, TODAY)).toBe(9)
  })

  test('weekends do not count in streak', () => {
    // Done Fri + Mon (weekend between) → streak of 2 (weekend skipped over)
    const comps = [comp('2026-05-22'), comp('2026-05-25')]
    expect(bestStreak(h, comps, TODAY)).toBe(2)
  })
})

describe('bestStreak — weekly_target', () => {
  const h = makeHabit({
    schedule_type: 'weekly_target',
    weekly_target: 2,
    created_at:    '2026-04-01T00:00:00Z',
  })

  test('3 consecutive met weeks → best = 3', () => {
    const comps = [
      comp('2026-05-18'), comp('2026-05-19'), // week May 18: 2 ✓
      comp('2026-05-11'), comp('2026-05-12'), // week May 11: 2 ✓
      comp('2026-05-04'), comp('2026-05-05'), // week May 4:  2 ✓
    ]
    expect(bestStreak(h, comps, TODAY)).toBe(3)
  })

  test('gap breaks the streak', () => {
    const comps = [
      comp('2026-05-18'), comp('2026-05-19'), // week May 18: 2 ✓
      // week May 11: 0 → breaks streak
      comp('2026-05-04'), comp('2026-05-05'), // week May 4: 2 ✓
    ]
    expect(bestStreak(h, comps, TODAY)).toBe(1)
  })

  test('forgiven (all-skipped) week does not break the streak', () => {
    // May 4 met (cur=1) → May 11 forgiven (cur stays 1) → May 18 met (cur=2) → best=2
    // A forgiven week bypasses the break but is not itself counted.
    const comps = [
      comp('2026-05-18'), comp('2026-05-19'), // week May 18: 2 ✓
      comp('2026-05-11', { skipped: true }),
      comp('2026-05-12', { skipped: true }),  // week May 11: all-skipped → forgiven
      comp('2026-05-04'), comp('2026-05-05'), // week May 4: 2 ✓
    ]
    expect(bestStreak(h, comps, TODAY)).toBe(2)
  })
})

// ── count/duration measure_type ───────────────────────────────────────────────

describe('count habit (target_value=3)', () => {
  const h = makeHabit({ measure_type: 'count', target_value: 3 })

  test('isDueOn is unaffected by measure_type', () => {
    expect(isDueOn(h, TODAY)).toBe(true)
  })

  test('value < target does not count as completed', () => {
    const comps = [comp(TODAY, { value: 2 })]
    expect(currentStreak(h, comps, TODAY)).toBe(0)
  })

  test('value === target counts as completed', () => {
    const comps = [comp(TODAY, { value: 3 })]
    expect(currentStreak(h, comps, TODAY)).toBe(1)
  })

  test('value > target counts as completed', () => {
    const comps = [comp(TODAY, { value: 5 })]
    expect(currentStreak(h, comps, TODAY)).toBe(1)
  })

  test('consistencyRate uses target_value threshold', () => {
    const comps = [
      comp('2026-05-28', { value: 3 }),  // met
      comp('2026-05-27', { value: 3 }),  // met
      comp('2026-05-26', { value: 2 }),  // not met (< 3)
    ]
    // 3 due days in last 3 days, 2 met → 2/3
    expect(consistencyRate(h, comps, 3, TODAY)).toBeCloseTo(2 / 3)
  })
})
