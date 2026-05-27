/**
 * Tests for /api/energy-insights route.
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

import { POST } from '@/app/api/energy-insights/route'
import { NextRequest } from 'next/server'

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/energy-insights', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockClaude(insight: string) {
  const Anthropic = require('@anthropic-ai/sdk').default
  const instance = new Anthropic()
  ;(instance.messages.create as jest.Mock).mockResolvedValueOnce({
    content: [{ type: 'text', text: JSON.stringify({ insight }) }],
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.ANTHROPIC_API_KEY = 'test-key'
})

afterAll(() => { delete process.env.ANTHROPIC_API_KEY })

const schedules = [
  { date: '2024-01-01', energy: 'good', energy_evening: 'okay', hard_day: false },
  { date: '2024-01-02', energy: 'low', energy_evening: null, hard_day: true },
  { date: '2024-01-03', energy: 'great', energy_evening: 'good', hard_day: false },
]

describe('POST /api/energy-insights', () => {
  test('returns 500 when API key is missing', async () => {
    delete process.env.ANTHROPIC_API_KEY
    const res = await POST(makeRequest({ schedules }))
    expect(res.status).toBe(500)
    process.env.ANTHROPIC_API_KEY = 'test-key'
  })

  test('returns static insight when no energy data exists', async () => {
    const noEnergy = [{ date: '2024-01-01', energy: null, energy_evening: null }]
    const res = await POST(makeRequest({
      schedules: noEnergy,
      tenure: 'established',
      daysSinceJoined: 90,
    }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.insight).toContain('no energy data')
  })

  test('returns insight from Claude', async () => {
    mockClaude('your energy is strongest mid-week.')
    const res = await POST(makeRequest({
      schedules,
      tenure: 'established',
      daysSinceJoined: 90,
    }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.insight).toBe('your energy is strongest mid-week.')
  })

  test('filters out rows with no energy data before sending to Claude', async () => {
    const mixed = [
      { date: '2024-01-01', energy: null, energy_evening: null },
      { date: '2024-01-02', energy: 'good', energy_evening: null },
    ]
    mockClaude('one data point so far.')
    await POST(makeRequest({ schedules: mixed }))
    const Anthropic = require('@anthropic-ai/sdk').default
    const instance = new Anthropic()
    const call = (instance.messages.create as jest.Mock).mock.calls[0][0]
    // Only 1 row with data — the user content should mention Total entries: 1
    expect(call.messages[0].content).toContain('Total entries: 1')
  })

  test('handles markdown-wrapped JSON from Claude', async () => {
    const Anthropic = require('@anthropic-ai/sdk').default
    const instance = new Anthropic()
    ;(instance.messages.create as jest.Mock).mockResolvedValueOnce({
      content: [{ type: 'text', text: '```json\n{"insight":"wrapped"}\n```' }],
    })
    const res = await POST(makeRequest({ schedules }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.insight).toBe('wrapped')
  })

  test('includes hard day in summary sent to Claude', async () => {
    mockClaude('patterns detected.')
    const hardDayData = [{ date: '2024-01-01', energy: 'low', energy_evening: null, hard_day: true }]
    await POST(makeRequest({ schedules: hardDayData }))
    const Anthropic = require('@anthropic-ai/sdk').default
    const instance = new Anthropic()
    const call = (instance.messages.create as jest.Mock).mock.calls[0][0]
    expect(call.messages[0].content).toContain('hard day')
  })

  test('returns 500 on Claude error', async () => {
    const Anthropic = require('@anthropic-ai/sdk').default
    const instance = new Anthropic()
    ;(instance.messages.create as jest.Mock).mockRejectedValueOnce(new Error('network fail'))
    const res = await POST(makeRequest({ schedules }))
    expect(res.status).toBe(500)
  })
})
