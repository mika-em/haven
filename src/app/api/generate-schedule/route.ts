import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'
import { getTenureContext, type TenureTier } from '@/lib/tenure'
import { COACHING_CONTEXT } from '@/lib/coaching'

const client = new Anthropic()

const SYSTEM = `You are a compassionate wellness assistant for Haven, a personal productivity app.
The user will describe their day. Generate ONLY their main daytime tasks — do not include morning routines (waking up, breakfast, skincare) or evening wind-down routines (sleep, breathing). Those are managed separately.

Return ONLY a valid JSON object — no markdown, no commentary.

The JSON must follow this exact shape:
{
  "cards": [
    {
      "id": "c1",
      "time": "string — 24h clock (e.g. '9:00', '13:30', '17:00'). No 'rise'.",
      "dur": number (minutes as integer, 0 if no duration),
      "label": "string — short activity name, all lowercase",
      "note": "string — one warm supportive sentence, all lowercase",
      "tip": "",
      "iconIdx": number 0-13,
      "done": false,
      "highlight": boolean (true only for the single most important work block)
    }
  ]
}

Icon index guide: 0=moon, 1=star, 2=sun, 3=heart, 4=leaf, 5=coffee, 6=droplet, 7=sparkle, 8=cloud, 9=sunset, 10=feather, 11=eye, 12=zap, 13=wind

Rules:
- 4–8 cards total covering the main working day
- All text (labels, notes) must be lowercase — no capitalisation except for proper nouns
- Keep labels short: 2–5 words
- Notes are warm and encouraging, not clinical
- Energy level guidance: low → lighter tasks, gentle pacing, rest gaps between items; okay → moderate focus blocks with short breaks; good → steady productive work; great → tackle the hardest or most demanding items first
- Focus level guidance: scattered → sequence easy/familiar tasks first, short bursts (25–30 min max), frequent transitions; okay → normal mixed sequencing; locked in → front-load deep work and demanding items, protect long uninterrupted blocks (60–90 min)
- If "Fixed commitments:" is listed, treat those as immovable time blocks and schedule everything else around them
- If "Carry over from yesterday:" is listed, surface those tasks near the top of the schedule, after any fixed morning commitments
- If "Most important today:" is listed, treat it as the day's single highest priority — give it a dedicated protected time block, schedule it early unless energy/focus suggests otherwise, and set highlight: true on that card only
- If "Fixed commitments:" includes a lunch entry (e.g. "lunch at 12:30 (45 min — protected block)"), do not schedule any task during that window — treat it as fully blocked time
- No emojis anywhere`

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 })
  }

  let description: string
  let energy: string
  let startAfter: string
  let tasks:      string[] = []
  let priorities: string[] = []
  let tenure:     TenureTier
  let daysSinceJoined: number
  let hardDay:    boolean

  try {
    const body  = await request.json()
    description    = body.description?.trim() ?? ''
    energy         = body.energy      ?? 'medium'
    startAfter     = body.startAfter  ?? '9:00'
    tasks          = Array.isArray(body.tasks)      ? body.tasks      : []
    priorities     = Array.isArray(body.priorities) ? body.priorities : []
    tenure         = body.tenure          ?? 'established'
    daysSinceJoined = typeof body.daysSinceJoined === 'number' ? body.daysSinceJoined : 999
    hardDay        = body.hard_day === true
    if (!description && !tasks.length && !priorities.length) throw new Error('missing context')
  } catch {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 })
  }

  try {
    const prioritiesList = priorities.map((p, i) => `${i + 1}. ${p}`).join('\n')
    const tasksList      = tasks.map(t => `- ${t}`).join('\n')
    const userContent    = [
      `Energy level today: ${energy}`,
      `Morning routine ends at: ${startAfter} — schedule all tasks AFTER this time`,
      priorities.length ? `\nTop priorities:\n${prioritiesList}` : '',
      tasks.length      ? `\nTasks to get done:\n${tasksList}`   : '',
      description       ? `\nAdditional context: ${description}` : '',
    ].filter(Boolean).join('\n')

    const hardDaySuffix = hardDay ? `

This is a hard day for the user. They are struggling and need gentleness.
- Generate only 2–3 tasks maximum
- Keep blocks short: 30–45 min work, 15–20 min recovery gaps between them
- Choose the gentlest, most restorative version of each task
- No back-to-back demands
- highlight: true on one small but meaningful task only
- Tone in notes: extra warm, no pressure language` : ''

    const message = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1500,
      system: SYSTEM + COACHING_CONTEXT + getTenureContext(tenure, daysSinceJoined) + hardDaySuffix,
      messages: [
        {
          role: 'user',
          content: userContent,
        },
      ],
    })

    const raw = message.content[0].type === 'text' ? message.content[0].text : ''

    // Strip any accidental markdown fences
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
    const schedule = JSON.parse(cleaned)

    return NextResponse.json(schedule)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'generation failed'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
