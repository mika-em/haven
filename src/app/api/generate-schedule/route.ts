import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'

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
- Respect any fixed commitments the user mentions
- Account for energy level when scheduling hard tasks
- No emojis anywhere`

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 })
  }

  let description: string
  let energy: string
  let startAfter: string

  try {
    const body = await request.json()
    description = body.description?.trim()
    energy      = body.energy      ?? 'medium'
    startAfter  = body.startAfter  ?? '9:00'
    if (!description) throw new Error('missing description')
  } catch {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 })
  }

  try {
    const message = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1500,
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `Energy level today: ${energy}\nMorning routine ends at: ${startAfter} — schedule all tasks AFTER this time\n\nMy day: ${description}`,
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
