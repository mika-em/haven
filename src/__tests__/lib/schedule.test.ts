import {
  formatDur,
  parseDur,
  toPickerTime,
  fromPickerTime,
  timeToMinutes,
  minutesToTime,
  formatTimeDisplay,
  insertCardSorted,
  buildFreshDay,
  localDateStr,
  getMondayOfWeek,
  readRoutines,
  DEFAULT_MORNING_ROUTINE,
  DEFAULT_EVENING_ROUTINE,
  type Card,
} from '@/lib/schedule'

// ── formatDur ────────────────────────────────────────────────────────────────

describe('formatDur', () => {
  test('returns empty string for 0', () => expect(formatDur(0)).toBe(''))
  test('returns empty string for negative', () => expect(formatDur(-5)).toBe(''))
  test('formats minutes under 60', () => expect(formatDur(30)).toBe('30 m'))
  test('formats exactly 60 minutes as 1 h', () => expect(formatDur(60)).toBe('1 h'))
  test('formats 90 minutes as 1 h 30 m', () => expect(formatDur(90)).toBe('1 h 30 m'))
  test('formats 120 minutes as 2 h', () => expect(formatDur(120)).toBe('2 h'))
  test('formats 75 minutes as 1 h 15 m', () => expect(formatDur(75)).toBe('1 h 15 m'))
  test('formats 5 minutes', () => expect(formatDur(5)).toBe('5 m'))
  test('formats 180 minutes as 3 h', () => expect(formatDur(180)).toBe('3 h'))
})

// ── parseDur ─────────────────────────────────────────────────────────────────

describe('parseDur', () => {
  test('returns number directly when given a number', () => expect(parseDur(45)).toBe(45))
  test('returns 0 for empty string', () => expect(parseDur('')).toBe(0))
  test('parses "30 m"', () => expect(parseDur('30 m')).toBe(30))
  test('parses "1 h"', () => expect(parseDur('1 h')).toBe(60))
  test('parses "1 h 30 m"', () => expect(parseDur('1 h 30 m')).toBe(90))
  test('parses "2 h 15 m"', () => expect(parseDur('2 h 15 m')).toBe(135))
  test('parses "45m" without space', () => expect(parseDur('45m')).toBe(45))
  test('parses "2h" without space', () => expect(parseDur('2h')).toBe(120))
  test('is case-insensitive for H/M', () => expect(parseDur('1 H 30 M')).toBe(90))
  test('returns 0 for unknown string', () => expect(parseDur('unknown')).toBe(0))
})

// ── toPickerTime ─────────────────────────────────────────────────────────────

describe('toPickerTime', () => {
  test('pads single-digit hour', () => expect(toPickerTime('9:00')).toBe('09:00'))
  test('leaves two-digit hour unchanged', () => expect(toPickerTime('14:30')).toBe('14:30'))
  test('returns empty string for "rise"', () => expect(toPickerTime('rise')).toBe(''))
  test('returns empty string for "after"', () => expect(toPickerTime('after')).toBe(''))
  test('returns empty string for empty input', () => expect(toPickerTime('')).toBe(''))
  test('pads midnight', () => expect(toPickerTime('0:00')).toBe('00:00'))
})

// ── fromPickerTime ────────────────────────────────────────────────────────────

describe('fromPickerTime', () => {
  test('strips leading zero from hour', () => expect(fromPickerTime('09:00')).toBe('9:00'))
  test('leaves two-digit hours unchanged', () => expect(fromPickerTime('14:30')).toBe('14:30'))
  test('leaves "00:00" as-is (midnight stays padded)', () => expect(fromPickerTime('00:00')).toBe('0:00'))
  test('handles "01:30"', () => expect(fromPickerTime('01:30')).toBe('1:30'))
})

// ── timeToMinutes ─────────────────────────────────────────────────────────────

describe('timeToMinutes', () => {
  test('converts "9:00" to 540', () => expect(timeToMinutes('9:00')).toBe(540))
  test('converts "0:00" to 0', () => expect(timeToMinutes('0:00')).toBe(0))
  test('converts "23:59" to 1439', () => expect(timeToMinutes('23:59')).toBe(1439))
  test('converts "12:30" to 750', () => expect(timeToMinutes('12:30')).toBe(750))
  test('returns null for "rise"', () => expect(timeToMinutes('rise')).toBeNull())
  test('returns null for "after"', () => expect(timeToMinutes('after')).toBeNull())
  test('returns null for empty string', () => expect(timeToMinutes('')).toBeNull())
  test('converts "1:05" correctly', () => expect(timeToMinutes('1:05')).toBe(65))
})

// ── minutesToTime ─────────────────────────────────────────────────────────────

describe('minutesToTime', () => {
  test('converts 0 to "0:00"', () => expect(minutesToTime(0)).toBe('0:00'))
  test('converts 540 to "9:00"', () => expect(minutesToTime(540)).toBe('9:00'))
  test('converts 90 to "1:30"', () => expect(minutesToTime(90)).toBe('1:30'))
  test('converts 750 to "12:30"', () => expect(minutesToTime(750)).toBe('12:30'))
  test('converts 1439 to "23:59"', () => expect(minutesToTime(1439)).toBe('23:59'))
  test('wraps around 24 hours (1440 → "0:00")', () => expect(minutesToTime(1440)).toBe('0:00'))
  test('pads minutes to 2 digits', () => expect(minutesToTime(65)).toBe('1:05'))
})

// ── formatTimeDisplay ─────────────────────────────────────────────────────────

describe('formatTimeDisplay', () => {
  test('formats 9:00 as "9 am"', () => expect(formatTimeDisplay('9:00')).toBe('9 am'))
  test('formats 12:00 as "12 pm"', () => expect(formatTimeDisplay('12:00')).toBe('12 pm'))
  test('formats 13:30 as "1:30 pm"', () => expect(formatTimeDisplay('13:30')).toBe('1:30 pm'))
  test('formats 0:00 as "12 am"', () => expect(formatTimeDisplay('0:00')).toBe('12 am'))
  test('formats 23:45 as "11:45 pm"', () => expect(formatTimeDisplay('23:45')).toBe('11:45 pm'))
  test('formats 6:15 as "6:15 am"', () => expect(formatTimeDisplay('6:15')).toBe('6:15 am'))
  test('passes through non-time strings', () => expect(formatTimeDisplay('rise')).toBe('rise'))
  test('formats 21:00 as "9 pm"', () => expect(formatTimeDisplay('21:00')).toBe('9 pm'))
  test('no leading zero on hour — "1:00 pm" not "01:00 pm"', () => {
    expect(formatTimeDisplay('13:00')).toBe('1 pm')
  })
})

// ── insertCardSorted ──────────────────────────────────────────────────────────

function makeCard(id: string, time: string): Card {
  return { id, time, dur: 0, label: id, note: '', tip: '', iconIdx: 0, done: false, highlight: false }
}

describe('insertCardSorted', () => {
  test('inserts into empty array', () => {
    const result = insertCardSorted([], makeCard('a', '9:00'))
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe('a')
  })

  test('inserts before later card', () => {
    const cards = [makeCard('b', '10:00')]
    const result = insertCardSorted(cards, makeCard('a', '9:00'))
    expect(result.map(c => c.id)).toEqual(['a', 'b'])
  })

  test('inserts after earlier card', () => {
    const cards = [makeCard('a', '9:00')]
    const result = insertCardSorted(cards, makeCard('b', '10:00'))
    expect(result.map(c => c.id)).toEqual(['a', 'b'])
  })

  test('inserts between two cards', () => {
    const cards = [makeCard('a', '9:00'), makeCard('c', '11:00')]
    const result = insertCardSorted(cards, makeCard('b', '10:00'))
    expect(result.map(c => c.id)).toEqual(['a', 'b', 'c'])
  })

  test('appends card with "rise" time (no numeric time)', () => {
    const cards = [makeCard('a', '9:00')]
    const result = insertCardSorted(cards, makeCard('r', 'rise'))
    expect(result[result.length - 1].id).toBe('r')
  })

  test('does not mutate original array', () => {
    const cards = [makeCard('a', '9:00')]
    insertCardSorted(cards, makeCard('b', '8:00'))
    expect(cards).toHaveLength(1)
  })
})

// ── buildFreshDay ─────────────────────────────────────────────────────────────

describe('buildFreshDay', () => {
  const morning = DEFAULT_MORNING_ROUTINE
  const evening = DEFAULT_EVENING_ROUTINE

  test('returns 3 sections', () => {
    const day = buildFreshDay(morning, evening)
    expect(day).toHaveLength(3)
  })

  test('sections have correct ids', () => {
    const day = buildFreshDay(morning, evening)
    expect(day.map(s => s.id)).toEqual(['morning', 'main', 'evening'])
  })

  test('main section starts empty', () => {
    const day = buildFreshDay(morning, evening)
    expect(day[1].cards).toHaveLength(0)
  })

  test('all morning cards reset to done=false', () => {
    const dirtyMorning = morning.map(c => ({ ...c, done: true }))
    const day = buildFreshDay(dirtyMorning, evening)
    day[0].cards.forEach(c => expect(c.done).toBe(false))
  })

  test('all evening cards reset to done=false', () => {
    const dirtyEvening = evening.map(c => ({ ...c, done: true }))
    const day = buildFreshDay(morning, dirtyEvening)
    day[2].cards.forEach(c => expect(c.done).toBe(false))
  })

  test('morning section has correct title', () => {
    const day = buildFreshDay(morning, evening)
    expect(day[0].title).toBe('morning routine')
  })

  test('evening section has correct title', () => {
    const day = buildFreshDay(morning, evening)
    expect(day[2].title).toBe('evening routine')
  })

  test('does not mutate source arrays', () => {
    const dirtyMorning = morning.map(c => ({ ...c, done: true }))
    buildFreshDay(dirtyMorning, evening)
    expect(dirtyMorning[0].done).toBe(true)
  })
})

// ── localDateStr ──────────────────────────────────────────────────────────────

describe('localDateStr', () => {
  test('returns YYYY-MM-DD format', () => {
    expect(localDateStr()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  test('formats a known date correctly', () => {
    const d = new Date(2024, 0, 5) // Jan 5, 2024 local time
    expect(localDateStr(d)).toBe('2024-01-05')
  })

  test('pads single-digit month and day', () => {
    const d = new Date(2024, 2, 7) // March 7, 2024
    expect(localDateStr(d)).toBe('2024-03-07')
  })
})

// ── getMondayOfWeek ───────────────────────────────────────────────────────────

describe('getMondayOfWeek', () => {
  test('returns a YYYY-MM-DD string', () => {
    expect(getMondayOfWeek()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  test('returned date is a Monday', () => {
    const str = getMondayOfWeek()
    const d = new Date(str + 'T12:00:00')
    expect(d.getDay()).toBe(1)
  })
})

// ── readRoutines ──────────────────────────────────────────────────────────────

describe('readRoutines', () => {
  test('returns morning and evening arrays', () => {
    const { morning, evening } = readRoutines()
    expect(Array.isArray(morning)).toBe(true)
    expect(Array.isArray(evening)).toBe(true)
  })

  test('morning routine has 4 items', () => {
    expect(readRoutines().morning).toHaveLength(4)
  })

  test('evening routine has 3 items', () => {
    expect(readRoutines().evening).toHaveLength(3)
  })

  test('all morning items have routine: true', () => {
    readRoutines().morning.forEach(c => expect(c.routine).toBe(true))
  })
})

// ── DEFAULT_MORNING_ROUTINE ───────────────────────────────────────────────────

describe('DEFAULT_MORNING_ROUTINE', () => {
  test('first card has time "rise"', () => {
    expect(DEFAULT_MORNING_ROUTINE[0].time).toBe('rise')
  })

  test('all cards start with done=false', () => {
    DEFAULT_MORNING_ROUTINE.forEach(c => expect(c.done).toBe(false))
  })
})

// ── DEFAULT_EVENING_ROUTINE ───────────────────────────────────────────────────

describe('DEFAULT_EVENING_ROUTINE', () => {
  test('first card is at 21:00', () => {
    expect(DEFAULT_EVENING_ROUTINE[0].time).toBe('21:00')
  })

  test('last card is at 22:00', () => {
    expect(DEFAULT_EVENING_ROUTINE[2].time).toBe('22:00')
  })
})
