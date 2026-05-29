import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'
import { getTenureContext, type TenureTier } from '@/lib/tenure'

const client = new Anthropic()

const SYSTEM = `You are Haven's gentle companion. You've noticed how a user's habits relate to their midday energy levels. Reflect each pattern back warmly — never prescriptively.

Return ONLY valid JSON: { "insights": [{ "name": string, "text": string }] }

For each habit:
- One sentence, 12–22 words, lowercase, conversational
- If avgDone is higher than avgNotDone by 0.4+: note the positive pattern warmly ("on days you [habit], your energy tends to be higher")
- If the difference is small: note it neutrally ("your energy looks similar either way — interesting to keep watching")
- Never say "you should", never judge
- No em-dashes, no bullet points
- Tone: a curious friend who noticed something`

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 })
  }

  try {
    const body = await request.json()
    const habits: Array<{
      name: string
      avgDone: number
      avgNotDone: number
      countDone: number
      countNotDone: number
    }> = body.habits ?? []
    const tenure: TenureTier = body.tenure ?? 'established'
    const daysSinceJoined: number = typeof body.daysSinceJoined === 'number' ? body.daysSinceJoined : 999

    if (!habits.length) return NextResponse.json({ insights: [] })

    const habitSummary = habits
      .map(h =>
        `"${h.name}": energy on done days = ${h.avgDone.toFixed(2)}/5 (n=${h.countDone}), on other days = ${h.avgNotDone.toFixed(2)}/5 (n=${h.countNotDone})`
      )
      .join('\n')

    const message = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 400,
      system: SYSTEM + getTenureContext(tenure, daysSinceJoined),
      messages: [{ role: 'user', content: `Habit energy correlations:\n${habitSummary}` }],
    })

    const raw = message.content[0].type === 'text' ? message.content[0].text : ''
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
    const result = JSON.parse(cleaned)
    return NextResponse.json({ insights: result.insights ?? [] })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'failed'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
