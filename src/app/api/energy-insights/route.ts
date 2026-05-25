import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'
import { getTenureContext, type TenureTier } from '@/lib/tenure'

const client = new Anthropic()

const SYSTEM = `You are Haven's gentle data companion. Your job is to notice patterns in a user's energy data and reflect them back warmly — never to judge or prescribe.

Return ONLY valid JSON: { "insight": string }

The insight:
- 2–3 sentences, conversational, lowercase
- Grounded in the actual data provided — reference specific patterns if they exist (day-of-week trends, consistency, morning vs evening differences, correlations with habit completions)
- If fewer than 5 entries exist, keep it very brief and warm — acknowledge that patterns take time
- Never say "you should" or give advice
- Never reference streaks or missed days in a negative framing
- Tone: curious, warm, like a friend who noticed something interesting
- No bullet points, no em-dashes, no clinical language
- Examples of good insights:
  "your energy seems strongest mid-week — wednesdays show up as consistently good over the past month."
  "you've logged more low energy mornings this week — that's worth noticing, not fixing."
  "there's a gentle uptick in your energy this week compared to last. something is working."
  "not much data yet, but even a few check-ins start to tell a story. keep going."`

type ScheduleRow = {
  date: string
  energy?: string | null
  energy_evening?: string | null
  hard_day?: boolean | null
}

const ENERGY_NUM: Record<string, number> = { low: 1, okay: 2, medium: 2, good: 3, high: 3, great: 4 }

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 })
  }

  try {
    const body = await request.json()
    const schedules: ScheduleRow[] = Array.isArray(body.schedules) ? body.schedules : []
    const tenure: TenureTier = body.tenure ?? 'established'
    const daysSinceJoined: number = typeof body.daysSinceJoined === 'number' ? body.daysSinceJoined : 999

    const rows = schedules
      .filter(r => r.energy || r.energy_evening)
      .sort((a, b) => a.date.localeCompare(b.date))

    if (!rows.length) {
      return NextResponse.json({ insight: "no energy data yet — once you start checking in, patterns will surface here." })
    }

    // Summarise for the prompt
    const summary = rows.map(r => {
      const morning = r.energy ? `morning: ${r.energy}` : ''
      const evening = r.energy_evening ? `evening: ${r.energy_evening}` : ''
      const hard = r.hard_day ? ' (hard day)' : ''
      return `${r.date} — ${[morning, evening].filter(Boolean).join(', ')}${hard}`
    }).join('\n')

    // Weekly averages for pattern detection
    const weeklyAvg: Record<string, { sum: number; count: number }> = {}
    rows.forEach(r => {
      const weekStart = (() => {
        const d = new Date(r.date + 'T12:00:00')
        const day = d.getDay()
        d.setDate(d.getDate() - (day === 0 ? 6 : day - 1))
        return d.toISOString().split('T')[0]
      })()
      const val = ENERGY_NUM[r.energy ?? ''] ?? ENERGY_NUM[r.energy_evening ?? ''] ?? null
      if (val !== null) {
        weeklyAvg[weekStart] ??= { sum: 0, count: 0 }
        weeklyAvg[weekStart].sum += val
        weeklyAvg[weekStart].count++
      }
    })
    const weekSummary = Object.entries(weeklyAvg)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([w, { sum, count }]) => `week of ${w}: avg ${(sum / count).toFixed(1)}`)
      .join('\n')

    const userContent = [
      `Total entries: ${rows.length}`,
      `Date range: ${rows[0].date} to ${rows[rows.length - 1].date}`,
      '',
      'Daily energy log:',
      summary,
      weekSummary ? `\nWeekly averages:\n${weekSummary}` : '',
    ].filter(s => s !== undefined).join('\n')

    const message = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 300,
      system: SYSTEM + getTenureContext(tenure, daysSinceJoined),
      messages: [{ role: 'user', content: userContent }],
    })

    const raw = message.content[0].type === 'text' ? message.content[0].text : ''
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
    const result = JSON.parse(cleaned)
    return NextResponse.json({ insight: result.insight ?? '' })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'failed'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
