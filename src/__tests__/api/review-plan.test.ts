/**
 * Tests for /api/review-plan route.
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

import { POST } from '@/app/api/review-plan/route'
import { NextRequest } from 'next/server'

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/review-plan', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockClaudeWith(payload: { warning: string | null; canMoveToTomorrow: boolean }) {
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

afterAll(() => {
  delete process.env.ANTHROPIC_API_KEY
})

describe('POST /api/review-plan', () => {
  test('returns null warning when no key is set', async () => {
    delete process.env.ANTHROPIC_API_KEY
    const res = await POST(makeRequest({ tasks: ['a', 'b'] }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.warning).toBeNull()
    expect(json.canMoveToTomorrow).toBe(false)
    process.env.ANTHROPIC_API_KEY = 'test-key'
  })

  test('returns null warning when tasks and genDesc are both empty', async () => {
    const res = await POST(makeRequest({ tasks: [], genDesc: '' }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.warning).toBeNull()
  })

  test('returns warning from Claude', async () => {
    mockClaudeWith({ warning: '6+ tasks is a lot', canMoveToTomorrow: true })
    const res = await POST(makeRequest({
      tasks: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      energy: 'good',
      availableHours: 8,
      currentHour: 9,
      tenure: 'established',
      daysSinceJoined: 90,
    }))
    const json = await res.json()
    expect(json.warning).toBeTruthy()
    expect(json.canMoveToTomorrow).toBe(true)
  })

  test('returns null warning for reasonable plan', async () => {
    mockClaudeWith({ warning: null, canMoveToTomorrow: false })
    const res = await POST(makeRequest({
      tasks: ['write report'],
      energy: 'good',
      availableHours: 8,
      currentHour: 9,
    }))
    const json = await res.json()
    expect(json.warning).toBeNull()
    expect(json.canMoveToTomorrow).toBe(false)
  })

  test('handles Claude error gracefully', async () => {
    const Anthropic = require('@anthropic-ai/sdk').default
    const instance = new Anthropic()
    ;(instance.messages.create as jest.Mock).mockRejectedValueOnce(new Error('fail'))
    const res = await POST(makeRequest({ tasks: ['a'], genDesc: 'do work' }))
    // Should return a fallback, not crash
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.warning).toBeNull()
    expect(json.canMoveToTomorrow).toBe(false)
  })

  test('handles markdown-wrapped JSON from Claude', async () => {
    const Anthropic = require('@anthropic-ai/sdk').default
    const instance = new Anthropic()
    ;(instance.messages.create as jest.Mock).mockResolvedValueOnce({
      content: [{ type: 'text', text: '```json\n{"warning":"too much","canMoveToTomorrow":false}\n```' }],
    })
    const res = await POST(makeRequest({ tasks: ['x', 'y', 'z'], genDesc: 'big list' }))
    const json = await res.json()
    expect(json.warning).toBe('too much')
  })
})
