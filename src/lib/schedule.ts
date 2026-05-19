// Shared schedule types and pure helpers used by Today, Routines, and Onboarding pages.

export interface Card {
  id: string
  time: string
  dur: number        // minutes; 0 = no duration
  label: string
  note: string
  tip: string
  iconIdx: number
  done: boolean
  highlight: boolean
  routine?: boolean  // true = part of standing routine template
}

export function formatDur(min: number): string {
  if (!min || min <= 0) return ''
  if (min < 60) return `${min} m`
  const h = Math.floor(min / 60), m = min % 60
  return m === 0 ? `${h} h` : `${h} h ${m} m`
}

export function parseDur(raw: string | number): number {
  if (typeof raw === 'number') return raw
  if (!raw) return 0
  const h = raw.match(/(\d+)\s*h/i), m = raw.match(/(\d+)\s*m/i)
  return (h ? parseInt(h[1]) * 60 : 0) + (m ? parseInt(m[1]) : 0)
}

export function toPickerTime(t: string): string {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return ''
  return t.split(':')[0].length === 1 ? `0${t}` : t
}

export function fromPickerTime(t: string): string {
  return t.replace(/^0(\d):/, '$1:')
}

export function timeToMinutes(t: string): number | null {
  const m = t.match(/^(\d{1,2}):(\d{2})$/)
  return m ? parseInt(m[1]) * 60 + parseInt(m[2]) : null
}

export function minutesToTime(mins: number): string {
  const h = Math.floor(mins / 60) % 24, m = mins % 60
  return `${h}:${String(m).padStart(2, '0')}`
}

export function formatTimeDisplay(time: string): string {
  const m = time.match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return time
  const h = parseInt(m[1]), min = m[2]
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h
  const suffix = h >= 12 ? ' pm' : ' am'
  return min === '00' ? `${h12}${suffix}` : `${h12}:${min}${suffix}`
}

export function insertCardSorted(cards: Card[], card: Card): Card[] {
  const newT = timeToMinutes(card.time)
  if (newT === null) return [...cards, card]
  const idx = cards.findIndex(c => { const t = timeToMinutes(c.time); return t !== null && t > newT })
  const result = [...cards]
  result.splice(idx === -1 ? result.length : idx, 0, card)
  return result
}

// ── Default routine templates ─────────────────────────────────────────────────

export const DEFAULT_MORNING_ROUTINE: Card[] = [
  { id: 'mr1', time: 'rise',  dur: 0,  label: 'wake up slowly',            note: 'water before anything else',                   tip: '', iconIdx: 2, done: false, highlight: false, routine: true },
  { id: 'mr2', time: 'after', dur: 30, label: 'breakfast',                 note: 'protein and complex carbs — fuel before focus', tip: '', iconIdx: 5, done: false, highlight: false, routine: true },
  { id: 'mr3', time: 'after', dur: 20, label: 'move your body',            note: 'workout, walk, or stretch',                     tip: '', iconIdx: 4, done: false, highlight: false, routine: true },
  { id: 'mr4', time: 'after', dur: 5,  label: 'five minutes of stillness', note: 'set your intention before the day begins',      tip: '', iconIdx: 7, done: false, highlight: false, routine: true },
]

export const DEFAULT_EVENING_ROUTINE: Card[] = [
  { id: 'er1', time: '21:00', dur: 20, label: 'wind down — skincare, no screens', note: 'the same care you give your day, give your night', tip: '', iconIdx: 3, done: false, highlight: false, routine: true },
  { id: 'er2', time: '21:30', dur: 5,  label: 'box breathing before sleep',       note: 'inhale 4 · hold 4 · exhale 4 · hold 4',           tip: '', iconIdx: 0, done: false, highlight: false, routine: true },
  { id: 'er3', time: '22:00', dur: 0,  label: 'sleep',                            note: 'your brain does its best work while you rest',     tip: '', iconIdx: 0, done: false, highlight: false, routine: true },
]

export function buildFreshDay(morning: Card[], evening: Card[]): Array<{ id: string; title: string; cards: Card[] }> {
  return [
    { id: 'morning', title: 'morning routine', cards: morning.map(c => ({ ...c, done: false })) },
    { id: 'main',    title: '',                cards: [] },
    { id: 'evening', title: 'evening routine', cards: evening.map(c => ({ ...c, done: false })) },
  ]
}

// ── localStorage helpers ──────────────────────────────────────────────────────

const STORAGE_KEY = 'haven_v4'

export function readRoutines(): { morning: Card[]; evening: Card[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const s = raw ? JSON.parse(raw) : {}
    return {
      morning: (s.morningRoutine as Card[] | undefined) ?? DEFAULT_MORNING_ROUTINE,
      evening: (s.eveningRoutine as Card[] | undefined) ?? DEFAULT_EVENING_ROUTINE,
    }
  } catch {
    return { morning: DEFAULT_MORNING_ROUTINE, evening: DEFAULT_EVENING_ROUTINE }
  }
}

export function saveRoutines(morning: Card[], evening: Card[]) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const existing = raw ? JSON.parse(raw) : {}
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...existing,
      morningRoutine: morning,
      eveningRoutine: evening,
    }))
  } catch {}
}

// Returns YYYY-MM-DD in local time — avoids UTC offset shifting the date for users in UTC-X zones
export function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function getMondayOfWeek(): string {
  const d = new Date()
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const mon = new Date(d)
  mon.setDate(d.getDate() + diff)
  return localDateStr(mon)
}

export function isOnboarded(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? !!JSON.parse(raw).haven_onboarded : false
  } catch { return false }
}

export function markOnboarded() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const existing = raw ? JSON.parse(raw) : {}
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...existing, haven_onboarded: true }))
  } catch {}
}
