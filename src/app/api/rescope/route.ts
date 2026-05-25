import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'
import { getTenureContext, type TenureTier } from '@/lib/tenure'
import { COACHING_CONTEXT } from '@/lib/coaching'

const client = new Anthropic()

const SYSTEM = `You are a warm, grounding companion inside Haven. The user is checking in mid-afternoon — their day hasn't gone as planned and they're looking for perspective and a practical path forward.

Your response should:
1. Acknowledge briefly (one sentence only — no dwelling on what didn't happen)
2. Surface any hidden wins from what they've already completed, even if small
3. Give a concrete, time-aware plan for the rest of the day — reference what time it is and account for their energy level
4. Where it feels natural, offer two gentle options (e.g. rest first then a gentle start, or a short focused burst now)

Keep it under 180 words. Plain prose only — no markdown, no bullet points, no headers, no asterisks. Warm and guilt-free. Practical without being prescriptive.`

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 })
  }

  let messages: { role: 'user' | 'assistant'; content: string }[]
  let tenure: TenureTier
  let daysSinceJoined: number

  try {
    const body      = await request.json()
    messages        = Array.isArray(body.messages) ? body.messages : []
    tenure          = body.tenure ?? 'established'
    daysSinceJoined = typeof body.daysSinceJoined === 'number' ? body.daysSinceJoined : 999
    if (!messages.length) throw new Error('no messages')
  } catch {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 })
  }

  try {
    const message = await client.messages.create({
      model:      'claude-sonnet-4-6',
      max_tokens: 400,
      system:     SYSTEM + COACHING_CONTEXT + getTenureContext(tenure, daysSinceJoined),
      messages,
    })
    const text = message.content[0].type === 'text' ? message.content[0].text : ''
    return NextResponse.json({ message: text })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'rescope failed' }, { status: 500 })
  }
}
