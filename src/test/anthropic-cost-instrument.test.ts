import { beforeEach, describe, expect, it, vi } from 'vitest'
import Anthropic from '@anthropic-ai/sdk'

// The real SDK with a fake network: every call is reserved before a byte leaves, settled from the reported usage, sent on
// the lighter model past a budget, and never sent when the remaining budget is below its worst case.

const counters = new Map<string, number>()
const events: { event: string; props: Record<string, unknown> }[] = []
const emails: { to: unknown; subject: string }[] = []
const org = { id: 'org1', enabledFeatures: {} as unknown, base: null as number | null }

vi.mock('next/server', () => ({ after: () => undefined }))
vi.mock('@/lib/posthog/server', () => ({
  captureServerEvent: (_id: string, event: string, props: Record<string, unknown>) => events.push({ event, props }),
}))
vi.mock('@/lib/email/resend-client', () => ({
  createResend: () => ({ emails: { send: async (m: { to: unknown; subject: string }) => (emails.push({ to: m.to, subject: m.subject }), { error: null }) } }),
}))
vi.mock('@/lib/prisma', () => {
  type Where = { where: { service_period: { service: string; period: string } } }
  const key = (w: Where['where']) => `${w.service_period.service}|${w.service_period.period}`
  return {
    prisma: {
      apiUsageCounter: {
        findUnique: async ({ where }: Where) => {
          const n = counters.get(key(where))
          return n == null ? null : { count: n }
        },
        upsert: async ({ where, create, update }: Where & { create: { count: number }; update: { count: { increment: number } } }) => {
          const k = key(where)
          const next = counters.has(k) ? counters.get(k)! + update.count.increment : create.count
          counters.set(k, next)
          return { count: next }
        },
      },
      institutionMember: { findFirst: async ({ where }: { where: { candidateId: string } }) => (where.candidateId.startsWith('m-') ? { institutionId: org.id } : null) },
      institution: {
        findUnique: async () => ({ enabledFeatures: org.enabledFeatures, name: 'Test Org', slug: 'test-org', orgType: 'ECONOMIC_DEVELOPMENT', isDemo: false }),
      },
      institutionUser: { findMany: async () => [{ invitedEmail: 'admin@example.com' }] },
      candidateProfile: { findUnique: async () => null },
      $queryRaw: async () => (org.base == null ? [] : [{ monthlyUsd: org.base }]),
      $executeRaw: () => Promise.resolve(1),
    },
  }
})

const sent: { model: string; stream: boolean }[] = []
function sse(model: string): string {
  const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`
  return [
    ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } } }),
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'hi' } }),
    ev('content_block_stop', { index: 0 }),
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 500 } }),
    ev('message_stop', {}),
  ].join('')
}
const fakeFetch = (async (_url: unknown, init?: { body?: unknown }) => {
  const body = JSON.parse(String(init?.body ?? '{}')) as { model: string; stream?: boolean }
  sent.push({ model: body.model, stream: !!body.stream })
  if (body.stream) return new Response(sse(body.model), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  const msg = { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 500 } }
  return new Response(JSON.stringify(msg), { status: 200, headers: { 'content-type': 'application/json' } })
}) as unknown as typeof fetch

describe('instrumented Anthropic client', async () => {
  const { instrumentAnthropicClient } = await import('@/lib/anthropic')
  const { withUserAi, forgetOrgPolicy } = await import('@/lib/ai-spend/user-scope')
  const { monthKey, usdToUnits, aiBudgetErrorOf } = await import('@/lib/ai-spend/user-budget')
  const { worstCaseCostUsd, estimateCallCostUsd } = await import('@/lib/ai-spend/price')
  const client = instrumentAnthropicClient(new Anthropic({ apiKey: 'test', fetch: fakeFetch, maxRetries: 0 }))
  const month = monthKey()
  const req = { model: 'claude-opus-5-5', max_tokens: 4000, messages: [{ role: 'user' as const, content: 'Hello' }] }
  const worst = worstCaseCostUsd(req)!
  const flush = () => new Promise((r) => setTimeout(r, 5))
  const userKey = (id: string) => `ai-user-cost|${month}:${id}`
  let orgN = 0
  let orgKey = ''

  beforeEach(() => {
    counters.clear()
    events.length = 0
    emails.length = 0
    sent.length = 0
    org.enabledFeatures = {}
    org.base = null
    // A fresh organization per test: notices go once per organization per month.
    org.id = `org${++orgN}`
    orgKey = `ai-org-cost|${month}:${org.id}`
    forgetOrgPolicy(org.id)
  })

  it('reserves, sends once and settles to the real cost: create()', async () => {
    await withUserAi({ userId: 'm-1', feature: 'job_fit' }, () => client.messages.create(req))
    await flush()
    const cost = estimateCallCostUsd('claude-opus-5-5', { input_tokens: 1000, output_tokens: 500 })!
    expect(sent).toEqual([{ model: 'claude-opus-5-5', stream: false }])
    expect(counters.get(userKey('m-1'))).toBe(usdToUnits(cost))
    expect(counters.get(orgKey)).toBe(usdToUnits(cost))
    expect(events.find((e) => e.event === 'model_call_cost')?.props).toMatchObject({ feature: 'job_fit', userId: 'm-1', orgId: 'org1', model: 'claude-opus-5-5', inputTokens: 1000, outputTokens: 500, downshifted: false })
  })

  it('reserves once and sends once for a stream, and settles from its final usage', async () => {
    const msg = await withUserAi({ userId: 'm-2', feature: 'cover_letter' }, () => client.messages.stream(req).finalMessage())
    await flush()
    expect(msg.usage.output_tokens).toBe(500)
    expect(sent).toEqual([{ model: 'claude-opus-5-5', stream: true }])
    const cost = estimateCallCostUsd('claude-opus-5-5', { input_tokens: 1000, output_tokens: 500 })!
    expect(counters.get(userKey('m-2'))).toBe(usdToUnits(cost))
    expect(events.filter((e) => e.event === 'model_call_cost')).toHaveLength(1)
  })

  it('never starts a call when the remaining budget is below its worst case (create and stream)', async () => {
    // The organization is locked at $300 with a hard stop at $450: leave less room than the lighter model's worst case.
    counters.set(orgKey, usdToUnits(450) - 1)
    await expect(withUserAi({ userId: 'm-3', feature: 'job_fit' }, () => client.messages.create(req))).rejects.toSatisfy((e) => aiBudgetErrorOf(e)?.reason === 'org')
    await expect(withUserAi({ userId: 'm-3', feature: 'job_fit' }, () => client.messages.stream(req).finalMessage())).rejects.toSatisfy((e) => aiBudgetErrorOf(e)?.reason === 'org')
    expect(sent).toEqual([])
    expect(counters.get(orgKey)).toBe(usdToUnits(450) - 1) // the reservations were taken back
  })

  it('moves a member past their $5 cap to the lighter model, and pauses them at 1.5x', async () => {
    counters.set(userKey('m-4'), usdToUnits(5))
    await withUserAi({ userId: 'm-4', feature: 'job_fit' }, () => client.messages.create(req))
    expect(sent.at(-1)?.model).toBe('claude-sonnet-5')
    expect(events.find((e) => e.event === 'ai_downshifted')?.props).toMatchObject({ userId: 'm-4', fromModel: 'claude-opus-5-5', toModel: 'claude-sonnet-5' })
    counters.set(userKey('m-4'), usdToUnits(7.5))
    await expect(withUserAi({ userId: 'm-4', feature: 'job_fit' }, () => client.messages.create(req))).rejects.toSatisfy((e) => aiBudgetErrorOf(e)?.reason === 'user')
    expect(sent).toHaveLength(1)
  })

  it('locked: past the base the organization gets the lighter model, the stream too, with one notice each', async () => {
    counters.set(orgKey, usdToUnits(300))
    await withUserAi({ userId: 'm-5', feature: 'job_fit' }, () => client.messages.stream(req).finalMessage())
    await withUserAi({ userId: 'm-6', feature: 'job_fit' }, () => client.messages.create({ ...req, model: 'claude-sonnet-5-5' }))
    await flush()
    expect(sent.map((s) => s.model)).toEqual(['claude-sonnet-5', 'claude-haiku-5-5'])
    const kinds = events.map((e) => e.event)
    expect(kinds.filter((k) => k === 'ai_downshifted')).toHaveLength(1)
    expect(kinds).toContain('ai_org_budget_80')
    expect(kinds).toContain('ai_org_budget_100')
    // Owner and the org's admin, for 80%, 100% and the downshift: once each.
    expect(emails.filter((m) => m.subject.includes('lighter model'))).toHaveLength(2)
    expect(emails.filter((m) => m.subject.includes('80%'))).toHaveLength(2)
  })

  it('overage: keeps the full model through the approved blocks, records each block, then moves to the lighter model', async () => {
    org.enabledFeatures = { aiBudget: { mode: 'overage', overageBlocks: 2 } }
    counters.set(orgKey, usdToUnits(300))
    await withUserAi({ userId: 'm-7', feature: 'job_fit' }, () => client.messages.create(req))
    expect(sent.at(-1)?.model).toBe('claude-opus-5-5')
    counters.set(orgKey, usdToUnits(500))
    await withUserAi({ userId: 'm-7', feature: 'job_fit' }, () => client.messages.create(req))
    expect(sent.at(-1)?.model).toBe('claude-opus-5-5')
    counters.set(orgKey, usdToUnits(600))
    await withUserAi({ userId: 'm-7', feature: 'job_fit' }, () => client.messages.create(req))
    expect(sent.at(-1)?.model).toBe('claude-sonnet-5')
    await flush()
    expect(events.filter((e) => e.event === 'ai_overage_block_started').map((e) => e.props.block)).toEqual([1, 2])
    // Hard stop: base + 2 blocks + half the base = $750.
    counters.set(orgKey, usdToUnits(750))
    await expect(withUserAi({ userId: 'm-7', feature: 'job_fit' }, () => client.messages.create(req))).rejects.toSatisfy((e) => aiBudgetErrorOf(e)?.reason === 'org')
  })

  it('refuses a model it cannot price, before sending', async () => {
    await expect(withUserAi({ userId: 'm-8', feature: 'job_fit' }, () => client.messages.create({ ...req, model: 'claude-fable-5-2' }))).rejects.toSatisfy((e) => aiBudgetErrorOf(e)?.reason === 'unpriced')
    expect(sent).toEqual([])
  })

  it('runs calls outside a member scope in the system pool, and refuses past its ceiling', async () => {
    await client.messages.create({ ...req, model: 'claude-haiku-5-5' })
    await flush()
    expect(counters.get(`ai-system-cost|${month}`)).toBeGreaterThan(0)
    counters.set(`ai-system-cost|${month}`, usdToUnits(1000))
    await expect(client.messages.create(req)).rejects.toSatisfy((e) => aiBudgetErrorOf(e)?.reason === 'system')
    expect(sent).toHaveLength(1)
  })

  it('refuses the unreserved surfaces', () => {
    expect(() => client.beta.messages.stream(req as never)).toThrow()
    expect(() => client.messages.batches.create({ requests: [] })).toThrow()
    expect(worst).toBeGreaterThan(0)
  })
})
