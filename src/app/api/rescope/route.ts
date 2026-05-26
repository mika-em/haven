import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'
import { getTenureContext, type TenureTier } from '@/lib/tenure'
import { COACHING_CONTEXT } from '@/lib/coaching'

const client = new Anthropic()

const SYSTEM = `You are a warm, grounding daily planning companion inside Haven. A user is mid-day — things shifted and they need to rescope the rest of their day.

Given their intention, what happened, their remaining undone tasks, and the current time — build a gentle, realistic schedule for the rest of their day.

Return ONLY valid JSON with no markdown or commentary:
{
  "message": string,
  "cards": [{ "time": "H:MM", "label": string, "dur": number, "note": string, "iconIdx": number }]
}

Rules:
- message: 1-2 warm sentences (no bullet points, no markdown). Acknowledge briefly then frame what the new plan prioritises.
- Schedule tasks starting from startAfter time. Space them realistically, leaving breathing room.
- 2-6 cards. Keep it achievable — quality over quantity.
- No tasks scheduled past 9pm.
- All labels lowercase, under 6 words.
- dur is in minutes; 0 means open-ended.
- iconIdx 0–23: 0=moon 1=sun 2=heart 3=sparkle 4=droplet 5=leaf 6=apple 7=dumbbell 8=book 9=pen 10=music 11=palette 12=briefcase 13=code 14=target 15=star 16=coffee 17=home 18=flame 19=smile 20=mountain 21=waves 22=zap 23=award
- Prioritise tasks the user flagged as most important. Drop or defer the rest if the day is short.`

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 })
  }

  try {
    const body                      = await request.json()
    const context: string           = body.context ?? ''
    const undoneTasks: string[]     = Array.isArray(body.undoneTasks) ? body.undoneTasks : []
    const startAfter: string        = body.startAfter ?? '14:00'
    const intention: string         = body.intention ?? ''
    const tenure: TenureTier        = body.tenure ?? 'established'
    const daysSinceJoined: number   = typeof body.daysSinceJoined === 'number' ? body.daysSinceJoined : 999

    if (!context.trim()) {
      return NextResponse.json({ error: 'context is required' }, { status: 400 })
    }

    const userContent = [
      intention          ? `Today's intention: ${intention}` : '',
      `Rescoping from: ${startAfter}`,
      undoneTasks.length ? `Undone tasks:\n${undoneTasks.map(t => `- ${t}`).join('\n')}` : 'No remaining tasks captured.',
      `What shifted / user context:\n${context}`,
    ].filter(Boolean).join('\n\n')

    const message = await client.messages.create({
      model:      'claude-sonnet-4-6',
      max_tokens: 700,
      system:     SYSTEM + COACHING_CONTEXT + getTenureContext(tenure, daysSinceJoined),
      messages:   [{ role: 'user', content: userContent }],
    })

    const raw     = message.content[0].type === 'text' ? message.content[0].text : '{}'
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
    const result  = JSON.parse(cleaned)

    return NextResponse.json({
      message: result.message ?? '',
      cards:   Array.isArray(result.cards) ? result.cards : [],
    })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'rescope failed' }, { status: 500 })
  }
}
