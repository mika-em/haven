import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'
import { getTenureContext, type TenureTier } from '@/lib/tenure'

const client = new Anthropic()

const SYSTEM = `You are a warm, insightful growth coach for Haven, a personal wellness app.
The user shares their recent wins, what they're currently learning, and their intentions for the weeks ahead.

Write a 2–3 short paragraph reflection. Be:
- Specific to what they shared — reference their actual wins and topics
- Encouraging but honest — notice patterns and momentum
- Actionable — end with one concrete suggestion for the week ahead

Keep each paragraph to 2–3 sentences. Use plain prose. No bullet points, no headers, no emojis.
Write as if speaking directly to them — warm, personal, not generic.`

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 })
  }

  let wins: string[], learning: { label: string; stage: string; note?: string }[], intentions: { label: string; dueDate?: string; note?: string }[]
  let tenure: TenureTier
  let daysSinceJoined: number

  try {
    const body      = await request.json()
    wins            = body.wins       ?? []
    learning        = body.learning   ?? []
    intentions      = body.intentions ?? []
    tenure          = body.tenure ?? 'established'
    daysSinceJoined = typeof body.daysSinceJoined === 'number' ? body.daysSinceJoined : 999
  } catch {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 })
  }

  const prompt = [
    wins.length      ? `Recent wins:\n${wins.slice(-8).map(w => `• ${w}`).join('\n')}` : null,
    learning.length  ? `Currently learning:\n${learning.map(l => `• ${l.label} (${l.stage})${l.note ? ` — ${l.note}` : ''}`).join('\n')}` : null,
    intentions.length ? `Intentions this month:\n${intentions.map(i => `• ${i.label}${i.dueDate ? ` (due ${i.dueDate})` : ''}${i.note ? ` — ${i.note}` : ''}`).join('\n')}` : null,
  ].filter(Boolean).join('\n\n')

  if (!prompt) {
    return NextResponse.json({ reflection: 'Add some wins, learning items, or intentions first — then I\'ll have something to reflect on.' })
  }

  try {
    const message = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 400,
      system: SYSTEM + getTenureContext(tenure, daysSinceJoined),
      messages: [{ role: 'user', content: prompt }],
    })
    const text = message.content[0].type === 'text' ? message.content[0].text : ''
    return NextResponse.json({ reflection: text })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'reflection failed' }, { status: 500 })
  }
}
