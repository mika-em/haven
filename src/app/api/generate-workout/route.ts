import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'

const client = new Anthropic()

const SYSTEM = `You are a certified fitness coach building a personalized weekly workout plan.
Return ONLY valid JSON — no markdown fences, no commentary, nothing else.

Shape:
{
  "workouts": {
    "Mon": [
      {"name":"jumping jacks","detail":"5 min","category":"cardio","phase":"warm_up"},
      {"name":"push-ups","detail":"12 reps × 4 sets","category":"strength","phase":"workout"},
      {"name":"chest stretch","detail":"45 sec each side","category":"yoga","phase":"cool_down"}
    ],
    "Tue": [],
    ...
  }
}

category — use exactly one of: "strength", "cardio", "yoga"
  strength → weights, resistance, lifting, bodyweight strength
  cardio   → running, cycling, HIIT, jump rope, warm-up cardio
  yoga     → yoga, pilates, stretching, mobility, cool-down

phase — use exactly one of: "warm_up", "workout", "cool_down"
  warm_up   → 1–2 light exercises to start each session
  workout   → main work exercises
  cool_down → 1–2 stretches or mobility exercises to end each session

Rules:
- Fill exactly daysPerWeek days with exercises, leave the rest as empty arrays []
- Every active day MUST have at least one warm_up and one cool_down exercise
- Match volume to fitness level: beginner 2–3 sets, intermediate 3–4, advanced 4–5
- Only use equipment the user has available
- Balance muscle groups across the week
- Exercise names: short, standard, all lowercase (push-ups, squats, deadlifts, plank)
- Detail format:
    strength/bodyweight: "12 reps × 4 sets"
    timed holds/cardio intervals: "45 sec × 3 sets"
    continuous cardio: "10 min"
    stretches: "30 sec each side"
- No emojis anywhere`

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 })
  }

  let stats: Record<string, unknown>
  try {
    const body = await request.json()
    stats = body.stats
    if (!stats) throw new Error('missing stats')
  } catch {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 })
  }

  try {
    const message = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2000,
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: [
          `Fitness level: ${stats.level}`,
          `Primary goal: ${stats.goal}`,
          `Available equipment: ${stats.equipment}`,
          `Days per week: ${stats.daysPerWeek}`,
          stats.height ? `Height: ${stats.height}` : null,
          stats.weight ? `Weight: ${stats.weight}` : null,
          stats.notes  ? `Notes / limitations: ${stats.notes}` : null,
        ].filter(Boolean).join('\n'),
      }],
    })

    const raw     = message.content[0].type === 'text' ? message.content[0].text : ''
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
    return NextResponse.json(JSON.parse(cleaned))
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'generation failed' }, { status: 500 })
  }
}
