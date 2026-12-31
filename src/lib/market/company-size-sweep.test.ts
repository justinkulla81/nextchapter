import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ update: vi.fn(), upsert: vi.fn(), final: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('@/lib/db/heavy', () => ({ sharedLoad: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { company: { update: m.update }, companySizeLookup: { upsert: m.upsert } } }))
vi.mock('@/lib/anthropic', () => ({ getAnthropicClient: () => ({ messages: { stream: (req: unknown) => ({ finalMessage: () => m.final(req) }) } }) }))

import { classifyCompanySizes } from './company-size'

beforeEach(() => vi.resetAllMocks())

it('stamps a company once the model answered, placed or not, and leaves a failed call for the next run', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.final.mockImplementation(async (req: { messages: { content: string }[] }) => {
    const text = req.messages[0].content
    if (text.includes('Broken Co')) throw new Error('rate limit')
    if (text.includes('Mystery Co')) return { parsed_output: { recognized: false, sizeBand: null, confidence: 0, reasoning: '' } }
    return { parsed_output: { recognized: true, sizeBand: 'MID', confidence: 0.6, reasoning: 'x' } }
  })
  const done = await classifyCompanySizes([{ id: 'a', name: 'Known Co' }, { id: 'b', name: 'Mystery Co' }, { id: 'c', name: 'Broken Co' }])
  expect(done).toBe(2)
  expect(m.update.mock.calls.map((c) => c[0].where.id).sort()).toEqual(['a', 'b'])
  expect(m.upsert).toHaveBeenCalledTimes(1)
})
