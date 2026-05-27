/**
 * Tests for /api/rescope route.
 * @jest-environment node
 */

jest.mock('@anthropic-ai/sdk', () => {
  const mockCreate = jest.fn()
  return {
    __esModule: true,
    default: jest.fn().mockImplementation(() => ({
      messages: { create: mockCreate },
    })),
  }
})

import { POST } from '@/app/api/rescope/route'
import { NextRequest } from 'next/server'

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/rescope', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  })
}

function validBody() {
  return {
    context: 'meeting ran long, need to reschedule',
    undoneTasks: ['write tests', 'review PR'],
    startAfter: '15:00',
    intention: 'finish the sprint',
    tenure: 'established' as const,
    daysSinceJoined: 90,
  }
}

function mockClaude(payload: { message: string; cards: unknown[] }) {
  const Anthropic = require('@anthropic-ai/sdk').default
  const instance = new Anthropic()
  ;(instance.messages.create as jest.Mock).mockResolvedValueOnce({
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.ANTHROPIC_API_KEY = 'test-key'
})

afterAll(() => { delete process.env.ANTHROPIC_API_KEY })

describe('POST /api/rescope', () => {
  test('returns 500 when API key is missing', async () => {
    delete process.env.ANTHROPIC_API_KEY
    const res = await POST(makeRequest(validBody()))
    expect(res.status).toBe(500)
    process.env.ANTHROPIC_API_KEY = 'test-key'
  })

  test('returns 400 when context is empty', async () => {
    const res = await POST(makeRequest({ ...validBody(), context: '' }))
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('context')
  })

  test('returns 400 when context is whitespace only', async () => {
    const res = await POST(makeRequest({ ...validBody(), context: '   ' }))
    expect(res.status).toBe(400)
  })

  test('returns message and cards from Claude', async () => {
    const cards = [
      { time: '15:00', label: 'write tests', dur: 45, note: 'focus in', iconIdx: 3 },
    ]
    mockClaude({ message: 'Great, here is your adjusted plan.', cards })

    const res = await POST(makeRequest(validBody()))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(typeof json.message).toBe('string')
    expect(Array.isArray(json.cards)).toBe(true)
    expect(json.cards).toHaveLength(1)
  })

  test('returns empty cards array as fallback on parse failure', async () => {
    const Anthropic = require('@anthropic-ai/sdk').default
    const instance = new Anthropic()
    ;(instance.messages.create as jest.Mock).mockResolvedValueOnce({
      content: [{ type: 'text', text: '{"message":"ok","cards":[' }], // malformed
    })
    const res = await POST(makeRequest(validBody()))
    expect(res.status).toBe(500)
  })

  test('includes tenure context in system prompt', async () => {
    const cards = [{ time: '15:00', label: 'rest', dur: 30, note: 'you need this', iconIdx: 0 }]
    mockClaude({ message: 'Take it easy.', cards })

    await POST(makeRequest({ ...validBody(), tenure: 'new', daysSinceJoined: 2 }))
    const Anthropic = require('@anthropic-ai/sdk').default
    const instance = new Anthropic()
    const call = (instance.messages.create as jest.Mock).mock.calls[0][0]
    expect(call.system).toContain('brand new')
  })

  test('handles markdown-wrapped JSON', async () => {
    const payload = { message: 'Adjusted.', cards: [] }
    const Anthropic = require('@anthropic-ai/sdk').default
    const instance = new Anthropic()
    ;(instance.messages.create as jest.Mock).mockResolvedValueOnce({
      content: [{ type: 'text', text: '```json\n' + JSON.stringify(payload) + '\n```' }],
    })
    const res = await POST(makeRequest(validBody()))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.message).toBe('Adjusted.')
  })
})
