import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'
import { getTenureContext, type TenureTier } from '@/lib/tenure'

const client = new Anthropic()

const SYSTEM = `You are a warm, grounding weekly companion inside Haven. The user has just completed their weekly review — sharing what went well, what was hard, and how their habits tracked.

Write a 2–3 short paragraph reflection. Be:
- Specific to what they shared — reference their actual wins and struggles
- Compassionate about the hard parts without dwelling on them
- Noticing patterns and momentum where they exist
- Ending with one warm, grounding thought for the week ahead

Keep each paragraph to 2–3 sentences. Use plain prose. No bullet points, no headers, no emojis.
Write as if speaking directly to them — warm, human, not generic.`

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 })
  }

  let went_well: string, tough: string
  let habits: Array<{ name: string; rate: number }>
  let tenure: TenureTier
  let daysSinceJoined: number

  try {
    const body      = await request.json()
    went_well       = body.went_well ?? ''
    tough           = body.tough ?? ''
    habits          = body.habits ?? []
    tenure          = body.tenure ?? 'established'
    daysSinceJoined = typeof body.daysSinceJoined === 'number' ? body.daysSinceJoined : 999
  } catch {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 })
  }

  const parts = [
    went_well.trim() ? `What went well:\n${went_well.trim()}` : null,
    tough.trim()     ? `What was challenging:\n${tough.trim()}` : null,
    habits.length
      ? `Habit completion this week:\n${habits.slice(0, 6).map(h => `• ${h.name}: ${Math.round(h.rate * 100)}%`).join('\n')}`
      : null,
  ].filter(Boolean).join('\n\n')

  if (!parts) {
    return NextResponse.json({ reflection: 'Share how your week went and I\'ll reflect it back to you.' })
  }

  try {
    const message = await client.messages.create({
      model:      'claude-sonnet-4-6',
      max_tokens: 350,
      system:     SYSTEM + getTenureContext(tenure, daysSinceJoined),
      messages:   [{ role: 'user', content: parts }],
    })
    const text = message.content[0].type === 'text' ? message.content[0].text : ''
    return NextResponse.json({ reflection: text })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'reflection failed' }, { status: 500 })
  }
}
