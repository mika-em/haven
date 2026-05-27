// Pure utility — no React, no circular deps. useUserTenure lives in dailyContext.tsx.

// Tier boundaries — change these constants only; nothing else needs updating
export const TENURE_TIERS = {
  NEW:      14,   // 0–13 days
  BUILDING: 60,   // 14–59 days
  // 60+ → 'established'
} as const

export type TenureTier = 'new' | 'building' | 'established'

export function computeTenure(daysSinceJoined: number): TenureTier {
  if (daysSinceJoined < TENURE_TIERS.NEW)      return 'new'
  if (daysSinceJoined < TENURE_TIERS.BUILDING) return 'building'
  return 'established'
}

export function getTenureContext(tenure: TenureTier, daysSinceJoined: number): string {
  if (tenure === 'new') return `

The user joined Haven ${daysSinceJoined} day${daysSinceJoined === 1 ? '' : 's'} ago.
They are brand new. Never reference missed days, broken streaks, or patterns — there is no history yet.
Tone: exploratory, zero pressure. Focus only on today. Never say "you usually" or "you tend to".`

  if (tenure === 'building') return `

The user has been using Haven for ${daysSinceJoined} days.
They are building their rhythm. You can reference recent patterns gently but avoid implying long-term history.
Tone: encouraging, noticing early wins. Avoid implying anything is "missed" or "broken".`

  return `

The user has been using Haven for ${daysSinceJoined} days.
They have real history. You can reference streaks, patterns, missed days, and habits meaningfully.
Tone: warm and direct — a coach with real context on this person. Reference patterns and history meaningfully, but keep it forward-facing. Don't dwell on the past.`
}
