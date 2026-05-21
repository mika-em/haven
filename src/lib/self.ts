// Shared types and constants for the Self tab and Trends page.

export type MoodId    = 'great' | 'good' | 'okay' | 'low' | 'rough'
export type SleepQ    = 'great' | 'good' | 'okay' | 'poor'
export type BodyFeel  = 'tense' | 'neutral' | 'relaxed'
export type WheelArea =
  | 'physical_health' | 'mental_health' | 'friends_family' | 'romance'
  | 'career' | 'finances' | 'personal_growth' | 'purpose'

export interface CheckIn {
  id: string
  date: string       // YYYY-MM-DD
  mood: MoodId
  energy: number     // 1–5
  sleep: SleepQ
  note: string
  gratitudes: string[]
  bodyFeel?: BodyFeel
  bodyLocations?: string[]  // where in the body tension is felt
  bodyFeelAfter?: BodyFeel  // re-rated after breathing
  highlight?: string
  smile?: string
  need?: 'rest' | 'focus' | 'movement' | 'connection'
}

export interface WheelEntry {
  id: string
  date: string
  scores: Record<WheelArea, number>   // 1–10
  notes?: Record<WheelArea, string>   // per-area notes from guided check-in
}

export interface Thought {
  id: string
  text: string
  date: string
  resolved: boolean
}

export const MOOD_STYLE: Record<MoodId, { label: string; color: string; bg: string }> = {
  great: { label: 'great', color: '#487850',     bg: 'rgba(168,187,160,0.35)' },
  good:  { label: 'good',  color: '#987020',     bg: 'rgba(200,168,112,0.3)'  },
  okay:  { label: 'okay',  color: '#4868a8',     bg: 'rgba(168,184,208,0.3)'  },
  low:   { label: 'low',   color: '#b85868',     bg: 'rgba(238,200,200,0.4)'  },
  rough: { label: 'rough', color: 'var(--soft)', bg: 'rgba(61,40,48,0.08)'    },
}

export const WHEEL_AREAS: { id: WheelArea; label: string; color: string }[] = [
  { id: 'physical_health', label: 'Physical Health',       color: '#487850' },
  { id: 'mental_health',   label: 'Mental Health',         color: '#4868a8' },
  { id: 'friends_family',  label: 'Friends & Family',      color: '#b85868' },
  { id: 'romance',         label: 'Romance',               color: '#c0507a' },
  { id: 'career',          label: 'Career',                color: '#987020' },
  { id: 'finances',        label: 'Finances',              color: '#7a6030' },
  { id: 'personal_growth', label: 'Personal Growth',       color: '#7a4860' },
  { id: 'purpose',         label: 'Purpose & Contribution',color: '#6888b0' },
]

export const DEFAULT_WHEEL_SCORES: Record<WheelArea, number> = {
  physical_health: 5, mental_health: 5, friends_family: 5, romance: 5,
  career: 5, finances: 5, personal_growth: 5, purpose: 5,
}

export const WHEEL_SHORT_LABELS: Record<WheelArea, string> = {
  physical_health: 'Physical',
  mental_health:   'Mental',
  friends_family:  'Friends',
  romance:         'Romance',
  career:          'Career',
  finances:        'Finance',
  personal_growth: 'Growth',
  purpose:         'Purpose',
}

export const WHEEL_PROMPTS: Record<WheelArea, string> = {
  physical_health: 'How is your body feeling this week?',
  mental_health:   'How clear and calm is your mind?',
  friends_family:  'How connected do you feel to the people you love?',
  romance:         'How is your romantic life feeling?',
  career:          'How is your work flowing?',
  finances:        'How steady do you feel with money?',
  personal_growth: 'How are you learning and stretching?',
  purpose:         'How purposeful and giving do you feel?',
}

export const SLEEP_LABELS: Record<SleepQ, string> = {
  great: 'great',
  good:  'good',
  okay:  'okay',
  poor:  'poor',
}

export function wheelAverage(scores: Record<WheelArea, number>): number {
  const vals = WHEEL_AREAS.map(a => scores[a.id] ?? 5)
  return Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10
}
