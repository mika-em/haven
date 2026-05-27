/**
 * Tests for /api/generate-schedule route.
 * Anthropic client and Next.js NextResponse are mocked.
 * @jest-environment node
 */

// Must mock before importing the route
jest.mock('@anthropic-ai/sdk', () => {
  const mockCreate = jest.fn()
  return {
    __esModule: true,
    default: jest.fn().mockImplementation(() => ({
      messages: { create: mockCreate },
    })),
    _mockCreate: mockCreate,
  }
})

import Anthropic from '@anthropic-ai/sdk'
import { POST } from '@/app/api/generate-schedule/route'
import { NextRequest } from 'next/server'

// Convenience: grab the mocked messages.create
const getMockCreate = () =>
  (new (Anthropic as jest.MockedClass<typeof Anthropic>)()).messages.create as jest.Mock

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/generate-schedule', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  })
}

function validBody() {
  return {
    description: 'work on the project',
    energy: 'good',
    startAfter: '9:00',
    tasks: ['write tests', 'fix bug'],
    priorities: ['ship feature'],
    tenure: 'established' as const,
    daysSinceJoined: 90,
  }
}

function mockClaudeResponse(cards: unknown[]) {
  const instance = new (Anthropic as jest.MockedClass<typeof Anthropic>)()
  ;(instance.messages.create as jest.Mock).mockResolvedValueOnce({
    content: [{ type: 'text', text: JSON.stringify({ cards }) }],
  })
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('POST /api/generate-schedule', () => {
  describe('missing API key', () => {
    const original = process.env.ANTHROPIC_API_KEY

    beforeEach(() => { delete process.env.ANTHROPIC_API_KEY })
    afterEach(() => { process.env.ANTHROPIC_API_KEY = original })

    test('returns 500 with error message', async () => {
      const res = await POST(makeRequest(validBody()))
      expect(res.status).toBe(500)
      const json = await res.json()
      expect(json.error).toContain('ANTHROPIC_API_KEY')
    })
  })

  describe('invalid request body', () => {
    beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'test-key' })

    test('returns 400 when body is empty', async () => {
      const req = new NextRequest('http://localhost/api/generate-schedule', {
        method: 'POST',
        body: '{}',
        headers: { 'Content-Type': 'application/json' },
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
    })

    test('returns 400 when no description, tasks, or priorities', async () => {
      const res = await POST(makeRequest({ energy: 'good', startAfter: '9:00' }))
      expect(res.status).toBe(400)
    })
  })

  describe('successful schedule generation', () => {
    const apiKey = process.env.ANTHROPIC_API_KEY

    beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'test-key' })
    afterEach(() => { process.env.ANTHROPIC_API_KEY = apiKey })

    const sampleCards = [
      { id: 'c1', time: '9:00', dur: 60, label: 'deep work', note: 'you got this', tip: '', iconIdx: 7, done: false, highlight: true },
      { id: 'c2', time: '10:30', dur: 30, label: 'email', note: 'clear inbox', tip: '', iconIdx: 5, done: false, highlight: false },
    ]

    test('returns cards from Claude response', async () => {
      // Re-mock the Anthropic module's instance create function
      const Anthropic = require('@anthropic-ai/sdk').default
      const instance = new Anthropic()
      instance.messages.create.mockResolvedValueOnce({
        content: [{ type: 'text', text: JSON.stringify({ cards: sampleCards }) }],
      })

      const res = await POST(makeRequest(validBody()))
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(Array.isArray(json.cards)).toBe(true)
    })

    test('handles markdown-wrapped JSON from Claude', async () => {
      const Anthropic = require('@anthropic-ai/sdk').default
      const instance = new Anthropic()
      instance.messages.create.mockResolvedValueOnce({
        content: [{ type: 'text', text: '```json\n' + JSON.stringify({ cards: sampleCards }) + '\n```' }],
      })

      const res = await POST(makeRequest(validBody()))
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.cards).toBeDefined()
    })

    test('sends hard_day modifier when hard_day=true', async () => {
      const Anthropic = require('@anthropic-ai/sdk').default
      const instance = new Anthropic()
      instance.messages.create.mockResolvedValueOnce({
        content: [{ type: 'text', text: JSON.stringify({ cards: sampleCards }) }],
      })

      await POST(makeRequest({ ...validBody(), hard_day: true }))
      const call = instance.messages.create.mock.calls[0][0]
      // Phrase unique to the hardDaySuffix block
      expect(call.system).toContain('This is a hard day for the user')
    })

    test('does not include hard day modifier when hard_day is false', async () => {
      const Anthropic = require('@anthropic-ai/sdk').default
      const instance = new Anthropic()
      instance.messages.create.mockResolvedValueOnce({
        content: [{ type: 'text', text: JSON.stringify({ cards: sampleCards }) }],
      })

      await POST(makeRequest({ ...validBody(), hard_day: false }))
      const call = instance.messages.create.mock.calls[0][0]
      // This specific phrase only appears in the hardDaySuffix
      expect(call.system).not.toContain('This is a hard day for the user')
    })

    test('includes tenure context in system prompt', async () => {
      const Anthropic = require('@anthropic-ai/sdk').default
      const instance = new Anthropic()
      instance.messages.create.mockResolvedValueOnce({
        content: [{ type: 'text', text: JSON.stringify({ cards: sampleCards }) }],
      })

      await POST(makeRequest({ ...validBody(), tenure: 'new', daysSinceJoined: 3 }))
      const call = instance.messages.create.mock.calls[0][0]
      expect(call.system).toContain('brand new')
    })

    test('returns 500 when Claude throws', async () => {
      const Anthropic = require('@anthropic-ai/sdk').default
      const instance = new Anthropic()
      instance.messages.create.mockRejectedValueOnce(new Error('API error'))

      const res = await POST(makeRequest(validBody()))
      expect(res.status).toBe(500)
    })
  })
})
