// Pure habit logic — no Supabase calls, fully unit-testable.

import { localDateStr } from './schedule'

// ── Types ─────────────────────────────────────────────────────────────────────

export type ScheduleType = 'daily' | 'weekdays' | 'weekly_target' | 'interval'
export type MeasureType  = 'binary' | 'count' | 'duration'
export type HabitStatus  = 'active' | 'paused' | 'archived'

export interface Habit {
  id: string
  user_id: string
  name: string
  icon_idx: number
  color?: string | null
  sort_order: number
  created_at: string          // ISO timestamp or YYYY-MM-DD
  schedule_type: ScheduleType
  schedule_days: number[] | null   // weekday indexes 0 (Sun)–6 (Sat) for 'weekdays'
  weekly_target: number | null     // completions required per week for 'weekly_target'
  interval_days: number | null     // repeat every N days for 'interval'
  measure_type: MeasureType
  target_value: number | null      // completion threshold for count/duration habits
  target_unit: string | null
  reminder_time: string | null     // HH:MM
  routine_anchor: string | null
  energy_tag: string | null
  status: HabitStatus
  // Display-only fields stored in DB, not part of core scheduling logic
  why?: string | null
  mvp?: string | null
  time_of_day?: string | null
  grace_used_month?: string | null
  paused_at?: string | null
}

export interface HabitCompletion {
  id?: string
  habit_id: string
  user_id?: string
  date: string        // YYYY-MM-DD
  value: number       // 1 for binary; actual count/duration for measurable habits
  skipped: boolean
  note: string | null
  created_at?: string
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function dateAtNoon(s: string): Date {
  return new Date(s.slice(0, 10) + 'T12:00:00')
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

/** Whole-day difference: positive when b is after a. */
function daysDiff(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86_400_000)
}

/** Monday of the week containing d (Mon = start of week). */
function mondayOf(d: Date): Date {
  const dow = d.getDay()                  // 0 = Sun
  const toMon = dow === 0 ? -6 : 1 - dow
  return addDays(d, toMon)
}

/** Whether a completion counts as "done" against the habit's target. */
function isCompleted(habit: Habit, comp: HabitCompletion): boolean {
  if (comp.habit_id !== habit.id) return false
  if (comp.skipped) return false
  return comp.value >= (habit.target_value ?? 1)
}

// ── isDueOn ───────────────────────────────────────────────────────────────────

/**
 * Returns true when the habit is scheduled for the given date string.
 *
 * - daily          → always true
 * - weekdays       → date's weekday is in schedule_days (falls back to daily if empty)
 * - weekly_target  → always true (available any day; target is a weekly count)
 * - interval       → true on created_at and every interval_days thereafter
 */
export function isDueOn(habit: Habit, date: string): boolean {
  switch (habit.schedule_type) {
    case 'daily':
      return true

    case 'weekdays': {
      if (!habit.schedule_days?.length) return true
      const dow = dateAtNoon(date).getDay()
      return habit.schedule_days.includes(dow)
    }

    case 'weekly_target':
      return true

    case 'interval': {
      const n = habit.interval_days
      if (!n || n < 1) return true
      const origin = dateAtNoon(habit.created_at)
      const target = dateAtNoon(date)
      const diff = daysDiff(origin, target)
      return diff >= 0 && diff % n === 0
    }
  }
}

// ── consistencyRate ───────────────────────────────────────────────────────────

/**
 * Fraction of due days in the rolling window that were completed.
 * Skipped days/weeks are excluded from the denominator (not counted as misses).
 * Returns 1 when there are no due days in the window (nothing to miss).
 *
 * For weekly_target, the unit is whole completed weeks (not individual days).
 * The current partial week is excluded from the denominator until it ends.
 */
export function consistencyRate(
  habit: Habit,
  completions: HabitCompletion[],
  windowDays = 30,
  today = localDateStr(),
): number {
  if (habit.schedule_type === 'weekly_target') {
    return weeklyConsistencyRate(habit, completions, windowDays, today)
  }

  const todayDate = dateAtNoon(today)
  const compMap   = new Map(completions.filter(c => c.habit_id === habit.id).map(c => [c.date, c]))
  let due = 0, done = 0

  for (let i = 0; i < windowDays; i++) {
    const d    = addDays(todayDate, -i)
    const ds   = localDateStr(d)
    if (!isDueOn(habit, ds)) continue
    const comp = compMap.get(ds)
    if (comp?.skipped) continue          // excluded from denominator
    due++
    if (comp && isCompleted(habit, comp)) done++
  }

  return due === 0 ? 1 : done / due
}

function weeklyConsistencyRate(
  habit: Habit,
  completions: HabitCompletion[],
  windowDays: number,
  today: string,
): number {
  const todayDate  = dateAtNoon(today)
  const weekTarget = habit.weekly_target ?? 1
  const cutoff     = addDays(todayDate, -windowDays)

  // Walk back complete weeks (Mon–Sun); skip the current partial week.
  let weekStart = mondayOf(todayDate)
  if (localDateStr(weekStart) === today) {
    // today is Monday — previous week is the first complete week to check
    weekStart = addDays(weekStart, -7)
  } else {
    weekStart = addDays(weekStart, -7)
  }

  let totalWeeks = 0, keptWeeks = 0

  while (weekStart >= cutoff) {
    const ws  = localDateStr(weekStart)
    const we  = localDateStr(addDays(weekStart, 6))

    const weekComps   = completions.filter(c => c.date >= ws && c.date <= we)
    const nonSkipped  = weekComps.filter(c => !c.skipped)
    const allSkipped  = weekComps.length > 0 && weekComps.every(c => c.skipped)

    if (!allSkipped) {
      totalWeeks++
      const total = nonSkipped.reduce((s, c) => s + c.value, 0)
      if (total >= weekTarget) keptWeeks++
    }

    weekStart = addDays(weekStart, -7)
  }

  return totalWeeks === 0 ? 1 : keptWeeks / totalWeeks
}

// ── currentStreak ─────────────────────────────────────────────────────────────

/**
 * Number of consecutive due days completed up to and including today.
 * - Non-due days (off-schedule) are skipped over silently.
 * - Skipped days are forgiven: they don't increment OR break the streak.
 * - For weekly_target, counts consecutive weeks where the weekly target was met
 *   (the current week counts only if the target is already met this week).
 */
export function currentStreak(
  habit: Habit,
  completions: HabitCompletion[],
  today = localDateStr(),
): number {
  if (habit.schedule_type === 'weekly_target') {
    return weeklyCurrentStreak(habit, completions, today)
  }

  const doneSet = new Set(
    completions.filter(c => isCompleted(habit, c)).map(c => c.date),
  )
  const skipSet = new Set(
    completions.filter(c => c.skipped).map(c => c.date),
  )

  const d = dateAtNoon(today)
  let streak = 0

  for (let i = 0; i < 366; i++) {
    const ds = localDateStr(d)
    if (!isDueOn(habit, ds)) { d.setDate(d.getDate() - 1); continue }
    if (skipSet.has(ds))     { d.setDate(d.getDate() - 1); continue }
    if (!doneSet.has(ds)) break
    streak++
    d.setDate(d.getDate() - 1)
  }

  return streak
}

function weeklyCurrentStreak(
  habit: Habit,
  completions: HabitCompletion[],
  today: string,
): number {
  const weekTarget = habit.weekly_target ?? 1
  const todayDate  = dateAtNoon(today)
  let streak = 0

  // Start from the current week; include it only if the target is already met.
  let weekStart = mondayOf(todayDate)

  for (let w = 0; w < 104; w++) {  // up to 2 years back
    const ws = localDateStr(weekStart)
    const we = localDateStr(addDays(weekStart, 6))

    const weekComps  = completions.filter(c => c.date >= ws && c.date <= we)
    const nonSkipped = weekComps.filter(c => !c.skipped)
    const allSkipped = weekComps.length > 0 && weekComps.every(c => c.skipped)

    if (allSkipped) {
      weekStart = addDays(weekStart, -7)
      continue  // forgiven — don't break, don't count
    }

    const total = nonSkipped.reduce((s, c) => s + c.value, 0)
    if (total < weekTarget) {
      // Current (partial) week hasn't met target yet — don't break, just don't count
      if (w === 0) { weekStart = addDays(weekStart, -7); continue }
      break  // past week didn't meet target — streak ends
    }

    streak++
    weekStart = addDays(weekStart, -7)
  }

  return streak
}

// ── bestStreak ────────────────────────────────────────────────────────────────

/**
 * Longest streak ever achieved.
 * Skipped days are forgiven (pass through without breaking or incrementing).
 * For weekly_target, counts the longest run of weeks where the target was met.
 */
export function bestStreak(
  habit: Habit,
  completions: HabitCompletion[],
  today = localDateStr(),
): number {
  if (habit.schedule_type === 'weekly_target') {
    return weeklyBestStreak(habit, completions, today)
  }

  const doneSet = new Set(
    completions.filter(c => isCompleted(habit, c)).map(c => c.date),
  )
  const skipSet = new Set(
    completions.filter(c => c.skipped).map(c => c.date),
  )

  const startDate = dateAtNoon(habit.created_at)
  const todayDate = dateAtNoon(today)
  const d = new Date(startDate)
  let best = 0, cur = 0

  while (d <= todayDate) {
    const ds = localDateStr(d)

    if (!isDueOn(habit, ds))  { d.setDate(d.getDate() + 1); continue }
    if (skipSet.has(ds))      { d.setDate(d.getDate() + 1); continue }

    if (doneSet.has(ds)) {
      cur++
      if (cur > best) best = cur
    } else {
      cur = 0
    }
    d.setDate(d.getDate() + 1)
  }

  return best
}

function weeklyBestStreak(
  habit: Habit,
  completions: HabitCompletion[],
  today: string,
): number {
  const weekTarget = habit.weekly_target ?? 1
  const startDate  = dateAtNoon(habit.created_at)
  const todayDate  = dateAtNoon(today)

  let weekStart = mondayOf(startDate)
  let best = 0, cur = 0

  while (weekStart <= todayDate) {
    const ws = localDateStr(weekStart)
    const we = localDateStr(addDays(weekStart, 6))

    const weekComps  = completions.filter(c => c.date >= ws && c.date <= we)
    const nonSkipped = weekComps.filter(c => !c.skipped)
    const allSkipped = weekComps.length > 0 && weekComps.every(c => c.skipped)

    if (allSkipped) {
      weekStart = addDays(weekStart, 7)
      continue  // forgiven
    }

    const total = nonSkipped.reduce((s, c) => s + c.value, 0)
    if (total >= weekTarget) {
      cur++
      if (cur > best) best = cur
    } else {
      cur = 0
    }

    weekStart = addDays(weekStart, 7)
  }

  return best
}
