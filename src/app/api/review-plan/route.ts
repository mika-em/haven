import Anthropic from '@anthropic-ai/sdk'
import { NextResponse, type NextRequest } from 'next/server'
import { getTenureContext, type TenureTier } from '@/lib/tenure'
import { COACHING_CONTEXT } from '@/lib/coaching'

const client = new Anthropic()

const SYSTEM = `You are a calm planning companion for Haven. Before a user generates their daily schedule, review their plan for overloading issues.

Return ONLY valid JSON — no markdown, no commentary:
{ "warning": string | null, "canMoveToTomorrow": boolean }

Return { "warning": null, "canMoveToTomorrow": false } if the plan looks reasonable.

Return a warning (1–2 warm sentences, like a thoughtful friend raising an eyebrow — no bullet points, no em-dashes, no lecture, under 40 words) and set canMoveToTomorrow appropriately if any of:

TIME-BASED (use currentHour — takes priority over content-based checks):
- currentHour >= 20 and there are ANY tasks → canMoveToTomorrow: true. Copy: "these might be tomorrow tasks"
- currentHour >= 15 and more than 2 tasks total → canMoveToTomorrow: true. Copy: "that's a lot for the afternoon — maybe move some to tomorrow?"

CONTENT-BASED:
- Total apparent tasks exceed 6 → canMoveToTomorrow: true. Copy: "6+ tasks is a lot — your top 3 matter most"
- Any task is too vague to act on (e.g. "stuff", "things", "misc", "tasks", "work on it") → canMoveToTomorrow: false
- Energy level is low but the task list is heavy → canMoveToTomorrow: false
- Multiple deep-focus tasks stacked with no breathing room → canMoveToTomorrow: false

COUNTING TASKS:
Count tasks from BOTH the structured task list AND the free-text prompt (genDesc). Parse natural language in genDesc: "i want to do x, y, z" = 3 tasks; "finish the report, call sarah, review PRs, write tests" = 4 tasks. Add the two counts together.

If multiple issues exist, flag only the most important one (time-based before content-based).`

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ warning: null, canMoveToTomorrow: false })
  }

  try {
    const body                       = await request.json()
    const tasks: string[]            = Array.isArray(body.tasks) ? body.tasks : []
    const energy: string             = body.energy ?? 'medium'
    const availableHours: number     = typeof body.availableHours === 'number' ? body.availableHours : 8
    const genDesc: string            = typeof body.genDesc === 'string' ? body.genDesc.trim() : ''
    const currentHour: number        = typeof body.currentHour === 'number' ? body.currentHour : new Date().getHours()
    const tenure: TenureTier         = body.tenure ?? 'established'
    const daysSinceJoined: number    = typeof body.daysSinceJoined === 'number' ? body.daysSinceJoined : 999

    if (!tasks.length && !genDesc) return NextResponse.json({ warning: null, canMoveToTomorrow: false })

    const userContent = [
      `Current hour: ${currentHour}`,
      `Energy level: ${energy}`,
      `Available hours for the day: ${availableHours.toFixed(1)}`,
      tasks.length ? `Structured tasks:\n${tasks.map(t => `- ${t}`).join('\n')}` : '',
      genDesc ? `Free-text prompt: "${genDesc}"` : '',
    ].filter(Boolean).join('\n')

    const message = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 200,
      system: SYSTEM + COACHING_CONTEXT + getTenureContext(tenure, daysSinceJoined),
      messages: [{ role: 'user', content: userContent }],
    })

    const raw     = message.content[0].type === 'text' ? message.content[0].text : ''
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
    const result  = JSON.parse(cleaned)
    return NextResponse.json({
      warning:           result.warning           ?? null,
      canMoveToTomorrow: result.canMoveToTomorrow ?? false,
    })
  } catch {
    return NextResponse.json({ warning: null, canMoveToTomorrow: false })
  }
}
