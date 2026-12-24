import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/anthropic', () => ({ getAnthropicClient: () => ({}), logCacheUsage: () => {} }))

import { extractJson } from '@/lib/bid-evaluator/read-doc'
import { wireProfileSchema } from '@/lib/bid-evaluator/profile'

describe('bid reader JSON answer', () => {
  it('turns the wire schema into a JSON Schema small enough for a prompt', () => {
    const s = JSON.stringify(z.toJSONSchema(wireProfileSchema))
    expect(s).toContain('"isSolicitation"')
    expect(s.length).toBeLessThan(30000)
  })
  it('reads a JSON object out of a fenced or wrapped reply', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(extractJson('Here it is: {"a":{"b":2}} done')).toEqual({ a: { b: 2 } })
  })
  it('throws on a reply with no object', () => {
    expect(() => extractJson('no json here')).toThrow()
  })
})
