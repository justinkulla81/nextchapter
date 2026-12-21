import { describe, expect, it } from 'vitest'
import { estimateCallCostUsd, priceFor, promptTokensUpperBound, serverToolBound, worstCaseCostUsd } from '@/lib/ai-spend/price'
import {
  AiBudgetError,
  aiBudgetMessage,
  isAiUserCapError,
  monthKey,
  resetDateLabel,
  userCapDecision,
  userCapMessage,
  userCapsFromEnv,
  userHardStopUsd,
  usdToUnits,
} from '@/lib/ai-spend/user-budget'
import {
  blockPriceUsdFromEnv,
  blocksStarted,
  budgetSettingFrom,
  fullModelLimitUsd,
  hardStopUsd,
  lighterModel,
  lighterRequest,
  orgPolicyFrom,
  thresholdsPassed,
  tierFor,
} from '@/lib/ai-spend/org-pool'
import { canChangeAiBudget } from '@/lib/ai-spend/budget-access'

describe('model prices', () => {
  it('lists the current models', () => {
    expect(priceFor('claude-opus-5-5')).toEqual({ input: 4, output: 20 })
    expect(priceFor('claude-opus-5')).toEqual({ input: 5, output: 25 })
    expect(priceFor('claude-sonnet-5-5')).toEqual({ input: 2, output: 10 })
    expect(priceFor('claude-sonnet-5')).toEqual({ input: 2, output: 10 })
    expect(priceFor('claude-haiku-5-5')).toEqual({ input: 0.1, output: 0.5 })
    expect(priceFor('claude-haiku-4-5')).toEqual({ input: 1, output: 5 })
  })
  it('falls back from a dated snapshot to its family, and prices nothing it does not list', () => {
    expect(priceFor('claude-sonnet-5-20260101')).toEqual({ input: 2, output: 10 })
    expect(priceFor('claude-haiku-4-5-20251001')).toEqual({ input: 1, output: 5 })
    expect(priceFor('gpt-x')).toBeNull()
    expect(priceFor('claude-fable-5-2')).toBeNull()
  })
  it('prices a call from its usage, cache writes and reads included', () => {
    expect(estimateCallCostUsd('claude-sonnet-5', { input_tokens: 1_000_000, output_tokens: 100_000 })).toBeCloseTo(3)
    expect(estimateCallCostUsd('claude-opus-5-5', { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 })).toBeCloseTo(5 + 0.4)
    expect(estimateCallCostUsd('claude-haiku-5-5', { input_tokens: 200_000, output_tokens: 0 })).toBeCloseTo(0.1) // long tier
    expect(estimateCallCostUsd('nope', { input_tokens: 1, output_tokens: 1 })).toBeNull()
  })
})

describe('worst case before a call', () => {
  const req = { model: 'claude-opus-5-5', max_tokens: 8000, system: 'You are helpful.', messages: [{ role: 'user', content: 'x'.repeat(30_000) }] }

  it('is never below what the call can bill', () => {
    const worst = worstCaseCostUsd(req)!
    // The heaviest bill this request can produce: every prompt token a cache write, every output token used.
    const prompt = promptTokensUpperBound(req)
    const heaviest = estimateCallCostUsd('claude-opus-5-5', { input_tokens: 0, cache_creation_input_tokens: prompt, output_tokens: 8000 })!
    expect(worst).toBeGreaterThanOrEqual(heaviest)
    // And the prompt bound is above the real token count (a token is at least one byte).
    expect(prompt).toBeGreaterThan(30_000)
  })

  it('is above every Market Reality Report call measured (max $0.196)', () => {
    const mrr = { model: 'claude-opus-5-5', max_tokens: 8000, messages: [{ role: 'user', content: 'y'.repeat(8_700 * 4) }] }
    expect(worstCaseCostUsd(mrr)!).toBeGreaterThan(0.196)
  })

  it('counts images and documents', () => {
    const withImage = { ...req, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'url', url: 'https://x' } }] }] }
    expect(promptTokensUpperBound(withImage)).toBeGreaterThan(20_000)
  })

  it('refuses to price what it cannot bound', () => {
    expect(worstCaseCostUsd({ ...req, model: 'claude-fable-5-2' })).toBeNull()
    expect(worstCaseCostUsd({ ...req, speed: 'fast' })).toBeNull()
    expect(worstCaseCostUsd({ ...req, fallbacks: 'default' })).toBeNull()
    expect(worstCaseCostUsd({ ...req, max_tokens: 0 })).toBeNull()
    expect(worstCaseCostUsd({ ...req, tools: [{ type: 'web_search_20250305', name: 'web_search' }] })).toBeNull() // no max_uses
    expect(worstCaseCostUsd({ ...req, tools: [{ type: 'code_execution_20250825', name: 'code_execution' }] })).toBeNull()
  })

  it('bounds the server-tool loop: every use can add a result and a sampling', () => {
    const tools = [
      { type: 'web_search_20250305', name: 'web_search', max_uses: 3 },
      { type: 'web_fetch_20250910', name: 'web_fetch', max_uses: 5, max_content_tokens: 20_000 },
      { name: 'my_tool', description: 'client tool', input_schema: { type: 'object' } },
    ]
    expect(serverToolBound(tools)).toEqual({ uses: 8, resultTokens: 3 * 50_000 + 5 * 22_000, feeUsd: 0.03 })
    const plain = worstCaseCostUsd({ ...req, tools: tools.slice(2) })!
    const served = worstCaseCostUsd({ ...req, tools })!
    expect(served).toBeGreaterThan(plain * 9)
  })
})

describe('member AI budget', () => {
  const caps = { freeUsd: 5, paidUsd: 25 }
  it('defaults to $5 and $25, env-overridable, paid never below free', () => {
    expect(userCapsFromEnv({})).toEqual(caps)
    expect(userCapsFromEnv({ AI_USER_MONTHLY_CAP_USD: '2', AI_PAID_USER_MONTHLY_CAP_USD: '10' })).toEqual({ freeUsd: 2, paidUsd: 10 })
    expect(userCapsFromEnv({ AI_USER_MONTHLY_CAP_USD: '8', AI_PAID_USER_MONTHLY_CAP_USD: '3' })).toEqual({ freeUsd: 8, paidUsd: 8 })
    expect(userCapsFromEnv({ AI_USER_MONTHLY_CAP_USD: 'nope' })).toEqual(caps)
  })
  it('lets a feature start until the pause point, 1.5x the cap', () => {
    expect(userHardStopUsd(5, 'on_demand')).toBe(7.5)
    expect(userHardStopUsd(5, 'never_block')).toBe(9.5)
    expect(userCapDecision({ spentUnits: usdToUnits(6), paid: false, mode: 'on_demand', caps })).toBe(true)
    expect(userCapDecision({ spentUnits: usdToUnits(7.5), paid: false, mode: 'on_demand', caps })).toBe(false)
    expect(userCapDecision({ spentUnits: usdToUnits(7.5), paid: false, mode: 'background', caps })).toBe(false)
  })
  it('gives paying and coached members the higher cap', () => {
    expect(userCapDecision({ spentUnits: usdToUnits(30), paid: true, mode: 'on_demand', caps })).toBe(true)
    expect(userCapDecision({ spentUnits: usdToUnits(37.5), paid: true, mode: 'on_demand', caps })).toBe(false)
  })
  it('gives sign-up work a small grace, never unlimited', () => {
    expect(userCapDecision({ spentUnits: usdToUnits(9), paid: false, mode: 'never_block', caps })).toBe(true)
    expect(userCapDecision({ spentUnits: usdToUnits(1000), paid: false, mode: 'never_block', caps })).toBe(false)
  })
  it('resets on the first of next month, New York time', () => {
    expect(monthKey(new Date('2026-12-31T23:30:00Z'))).toBe('2026-12')
    expect(monthKey(new Date('2027-01-01T06:00:00Z'))).toBe('2027-01')
    expect(resetDateLabel(new Date('2026-12-21T12:00:00Z'))).toBe('January 1')
    expect(resetDateLabel(new Date('2026-03-05T12:00:00Z'))).toBe('April 1')
  })
  it('tells the member plainly what happened', () => {
    expect(userCapMessage(new Date('2026-12-21T12:00:00Z'))).toBe(
      "You've used this month's AI help; it resets on January 1. Your matches and saved work are still here.",
    )
    const e = new AiBudgetError('job_fit', 'user', new Date('2026-12-21T12:00:00Z'))
    expect(isAiUserCapError(e)).toBe(true)
    expect(e.userMessage).toContain('January 1')
    expect(aiBudgetMessage(new Error('wrapped', { cause: new AiBudgetError('x', 'org', new Date('2026-12-21T12:00:00Z')) }))).toBe(
      "Your program's AI help is paused until January 1. Your matches and saved work are still here.",
    )
    expect(isAiUserCapError(new Error('x'))).toBe(false)
  })
})

describe('organization budget', () => {
  const base = { baseUsd: 300 }
  it('defaults to locked; reads an approved overage of 1, 2 or 4 blocks', () => {
    expect(budgetSettingFrom(null)).toEqual({ mode: 'lock', overageBlocks: 0 })
    expect(budgetSettingFrom({ aiBudget: { mode: 'overage', overageBlocks: 2 } })).toEqual({ mode: 'overage', overageBlocks: 2 })
    expect(budgetSettingFrom({ aiBudget: { mode: 'overage', overageBlocks: 3 } })).toEqual({ mode: 'lock', overageBlocks: 0 })
    expect(budgetSettingFrom({ aiBudget: { mode: 'unlimited' } })).toEqual({ mode: 'lock', overageBlocks: 0 })
  })
  it('bills $250 a block by default, from config', () => {
    expect(blockPriceUsdFromEnv({})).toBe(250)
    expect(blockPriceUsdFromEnv({ AI_OVERAGE_BLOCK_PRICE_USD: '300' })).toBe(300)
  })
  it('bounds every mode: lock $450, overage with 4 blocks $1,050, for a $300 base', () => {
    const lock = orgPolicyFrom({ ...base, enabledFeatures: {}, env: {} })
    expect([fullModelLimitUsd(lock), hardStopUsd(lock)]).toEqual([300, 450])
    const four = orgPolicyFrom({ ...base, enabledFeatures: { aiBudget: { mode: 'overage', overageBlocks: 4 } }, env: {} })
    expect([fullModelLimitUsd(four), hardStopUsd(four)]).toEqual([900, 1050])
  })
  it('picks the full model, then the lighter one, then pauses', () => {
    const t = (full: number, light: number) => tierFor({ afterFullUsd: full, afterLighterUsd: light, fullLimitUsd: 300, hardStopUsd: 450 })
    expect(t(299, 299)).toBe('full')
    expect(t(301, 300.5)).toBe('lighter')
    expect(t(460, 449)).toBe('lighter')
    expect(t(460, 451)).toBe('paused')
  })
  it('counts overage blocks as they start, never past the approved number', () => {
    const two = orgPolicyFrom({ ...base, enabledFeatures: { aiBudget: { mode: 'overage', overageBlocks: 2 } }, env: {} })
    expect(blocksStarted(two, 300)).toBe(0)
    expect(blocksStarted(two, 300.01)).toBe(1)
    expect(blocksStarted(two, 451)).toBe(2)
    expect(blocksStarted(two, 900)).toBe(2)
    expect(thresholdsPassed(two, 460).map((x) => `${x.kind}${x.block ?? ''}`)).toEqual(['ai_budget_80', 'ai_budget_100', 'ai_overage_block1', 'ai_overage_block2'])
    expect(thresholdsPassed(two, 200)).toEqual([])
  })
  it('moves Opus to Sonnet, Sonnet to Haiku, and keeps Haiku', () => {
    expect(lighterModel('claude-opus-5-5')).toBe('claude-sonnet-5')
    expect(lighterModel('claude-opus-5')).toBe('claude-sonnet-5')
    expect(lighterModel('claude-sonnet-5')).toBe('claude-haiku-5-5')
    expect(lighterModel('claude-sonnet-5-5')).toBe('claude-haiku-5-5')
    expect(lighterModel('claude-haiku-5-5')).toBe('claude-haiku-5-5')
    expect(lighterModel('claude-haiku-4-5-20251001')).toBe('claude-haiku-4-5-20251001')
    for (const m of ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5', 'claude-sonnet-5-5']) expect(priceFor(lighterModel(m))).not.toBeNull()
  })
  it('adjusts options the lighter model does not take', () => {
    expect(lighterRequest({ model: 'claude-sonnet-5-5', thinking: { type: 'between_tools' } }, 'claude-haiku-5-5')).toEqual({ model: 'claude-haiku-5-5', thinking: { type: 'disabled' } })
    expect(lighterRequest({ model: 'claude-sonnet-5', thinking: { type: 'disabled' }, output_config: { effort: 'max' } }, 'claude-haiku-5-5')).toMatchObject({ output_config: { effort: 'high' } })
    const same = { model: 'claude-haiku-5-5' }
    expect(lighterRequest(same, 'claude-haiku-5-5')).toBe(same)
  })
  it('lets only the whole-organization admin change it', () => {
    const admin = { mode: 'own', readOnly: false, staffUsers: [{ role: 'INSTITUTION_ADMIN', unitId: null }] }
    expect(canChangeAiBudget(admin)).toBe(true)
    expect(canChangeAiBudget({ ...admin, staffUsers: [{ role: 'CAREER_STAFF', unitId: null }] })).toBe(false)
    expect(canChangeAiBudget({ ...admin, staffUsers: [{ role: 'INSTITUTION_ADMIN', unitId: 'u1' }] })).toBe(false)
    expect(canChangeAiBudget({ ...admin, readOnly: true })).toBe(false)
    expect(canChangeAiBudget({ ...admin, mode: 'view-as' })).toBe(false)
    expect(canChangeAiBudget({ ...admin, mode: 'demo-guest' })).toBe(false)
  })
})
