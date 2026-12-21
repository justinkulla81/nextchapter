import 'server-only'
import { randomUUID } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { estimateCallCostUsd, worstCaseCostUsd, type ModelUsage, type RequestShape } from './price'
import { fullModelLimitUsd, hardStopUsd, lighterModel, lighterRequest, ORG_ALERT_SERVICE, orgPolicyFrom, thresholdsPassed, tierFor, type OrgBudgetNoticeKind, type OrgBudgetPolicy, type Tier } from './org-pool'
import { notifyOrgBudget, type OrgBudgetNotice } from './org-pool-notify'
import { addRunCost, currentAiRun } from './run-cost'
import {
  aiBudgetErrorOf,
  AiBudgetError,
  featureCostService,
  monthKey,
  ORG_COST_SERVICE,
  orgCapFromEnv,
  orgCostPeriod,
  SYSTEM_COST_SERVICE,
  systemCapFromEnv,
  USER_COST_SERVICE,
  userCapDecision,
  userHardStopUsd,
  userCapMessage,
  userCapsFromEnv,
  userCostPeriod,
  usdToUnits,
  unitsToUsd,
  type AiBudgetReason,
  type AiCallMode,
} from './user-budget'

// The budget for every model call the app makes. No call reaches the API without a reservation.
//
// Member and organization work: a feature wraps itself in withUserAi({ userId, feature, mode }, fn). On the way in, a
// cheap check reads the member's and their program's month so far.
// System work (crons, batch and admin jobs): any call made outside a member scope runs in the "system" pool, with its own
// monthly ceiling (AI_SYSTEM_MONTHLY_CAP_USD). withSystemAi(feature, fn) names the job; unnamed calls count as "system".
//
// EVERY model call made through getAnthropicClient() (src/lib/anthropic.ts; src/test/ai-call-sites.test.ts keeps it the
// only way in) is then:
//   1. priced before it is sent at its worst case (price.ts worstCaseCostUsd: max_tokens of output and an upper bound on
//      the prompt, all at the dearest rate). A model, speed or option with no price is refused, never counted as $0;
//   2. reserved: the worst case is added to the counters first (member and organization, or the system pool), and if any is
//      then past its cap the reservation is taken back and the call is never sent;
//   3. settled from the usage the API reports: the counters move from the worst case to the real cost, and one AiCallLedger
//      row records who, which organization, which feature, which model, the tokens and the dollars.
// A counter that cannot be written refuses the call (fail closed), except sign-up work (never_block), which runs and is
// counted. The counters live in ApiUsageCounter (one row per member, organization, pool or feature per month).
//
// Reads per member feature: two ApiUsageCounter rows by unique key on the way in (~200 B), the member's organization once per
// instance per 10 minutes, the organization's budget once per 5 minutes. Writes per call: one or two upserts to reserve, two
// or three to settle, one ledger insert.

export interface AiScope {
  userId: string | null
  orgId: string | null
  feature: string
  mode: AiCallMode
  /** 'member' for member and organization work, 'system' for crons, batch and admin jobs. */
  pool: 'member' | 'system'
  /** Set once the paid lookup has run for this scope. */
  paid?: boolean
}

const storage = new AsyncLocalStorage<AiScope>()

/** The scope the current model call runs in, or undefined outside any feature scope (the unnamed system pool). */
export const currentAiScope = (): AiScope | undefined => storage.getStore()

export const SYSTEM_SCOPE: AiScope = { userId: null, orgId: null, feature: 'system', mode: 'background', pool: 'system' }

/** The scope for a call made outside any named scope: inside a cron or job run, the system pool under `cron:<job>`, else plain "system". */
export function defaultSystemScope(): AiScope {
  const run = currentAiRun()
  return run ? { ...SYSTEM_SCOPE, feature: `cron:${run.job}` } : SYSTEM_SCOPE
}

// ── Small per-instance caches ────────────────────────────────────────────────

function ttlCache<V>(ttlMs: number) {
  const m = new Map<string, { v: V; at: number }>()
  const get = async (key: string, load: () => Promise<V>): Promise<V> => {
    const hit = m.get(key)
    if (hit && Date.now() - hit.at < ttlMs) return hit.v
    const v = await load()
    if (m.size > 5_000) m.clear()
    m.set(key, { v, at: Date.now() })
    return v
  }
  return Object.assign(get, { forget: (key: string) => void m.delete(key) })
}
const orgCache = ttlCache<string | null>(10 * 60_000)
const policyCache = ttlCache<OrgBudgetPolicy>(5 * 60_000)

/** The organization whose program the member belongs to: their first InstitutionMember row linked to their account. */
export function orgOfUser(userId: string): Promise<string | null> {
  return orgCache(userId, async () => {
    const row = await prisma.institutionMember.findFirst({ where: { candidateId: userId }, orderBy: { createdAt: 'asc' }, select: { institutionId: true } })
    return row?.institutionId ?? null
  })
}

/**
 * The organization's AI budget: the base from its AiOrgBudget row (NextChapter admins; a missing table or row reads as the
 * $300 default) and the mode its admin chose (enabledFeatures.aiBudget; unreadable reads as locked, the safe default).
 * Throws when the organization cannot be read, so the caller fails closed.
 */
export function orgPolicy(orgId: string): Promise<OrgBudgetPolicy> {
  return policyCache(orgId, async () => {
    let baseUsd = orgCapFromEnv()
    try {
      const rows = await prisma.$queryRaw<{ monthlyUsd: unknown }[]>`SELECT "monthlyUsd" FROM "AiOrgBudget" WHERE "institutionId" = ${orgId} LIMIT 1`
      const n = Number(rows[0]?.monthlyUsd)
      if (rows[0] && Number.isFinite(n) && n >= 0) baseUsd = n
    } catch {
      // The table is not there yet: the default base.
    }
    const inst = await prisma.institution.findUnique({ where: { id: orgId }, select: { enabledFeatures: true } })
    return orgPolicyFrom({ baseUsd, enabledFeatures: inst?.enabledFeatures ?? null })
  })
}

/** Forget a cached policy on this instance (the admin just changed it). Other instances pick it up within 5 minutes. */
export function forgetOrgPolicy(orgId: string): void {
  policyCache.forget(orgId)
}

/** The organization's base (included) budget. */
export const orgBudgetUsd = async (orgId: string): Promise<number> => (await orgPolicy(orgId)).baseUsd

/** A paying member (an active membership) or a coached one (a coach assigned) gets the higher cap. */
async function isPaidMember(userId: string): Promise<boolean> {
  const row = await prisma.candidateProfile.findUnique({
    where: { id: userId },
    select: { coachId: true, membershipSubscription: { select: { status: true } } },
  })
  return !!row?.coachId || row?.membershipSubscription?.status === 'ACTIVE'
}

async function paidFor(scope: AiScope): Promise<boolean> {
  if (!scope.userId) return false
  if (scope.paid === undefined) scope.paid = await isPaidMember(scope.userId)
  return scope.paid
}

// ── Counters ────────────────────────────────────────────────────────────────

async function readCounter(service: string, period: string): Promise<number> {
  const row = await prisma.apiUsageCounter.findUnique({ where: { service_period: { service, period } }, select: { count: true } })
  return row?.count ?? 0
}

async function bumpCounter(service: string, period: string, by: number): Promise<number> {
  const row = await prisma.apiUsageCounter.upsert({
    where: { service_period: { service, period } },
    create: { service, period, count: Math.max(by, 0) },
    update: { count: { increment: by } },
    select: { count: true },
  })
  return row.count
}

const loggedRefusals = new Set<string>()
function logRefusal(scope: AiScope, reason: AiBudgetReason, month: string, extra: Record<string, unknown> = {}) {
  const key = `${scope.pool}:${scope.userId}:${scope.orgId}:${month}:${scope.feature}:${reason}`
  if (loggedRefusals.has(key)) return
  if (loggedRefusals.size > 10_000) loggedRefusals.clear()
  loggedRefusals.add(key)
  const event = reason === 'org' ? 'ai_org_cap_reached' : reason === 'user' ? 'ai_user_cap_reached' : reason === 'system' ? 'ai_system_cap_reached' : 'ai_call_refused'
  captureServerEvent(scope.userId ?? 'server-ai', event, { userId: scope.userId, orgId: scope.orgId, feature: scope.feature, month, mode: scope.mode, reason, ...extra })
}

// ── On the way in ───────────────────────────────────────────────────────────

/** The cheap check before a member feature starts: the member and the program are both under their caps. */
async function entryCheck(scope: AiScope): Promise<AiBudgetReason | null> {
  const month = monthKey()
  try {
    if (scope.orgId) {
      // Past the budget calls move to the lighter model, so only the hard stop keeps a feature from starting.
      const orgSpent = await readCounter(ORG_COST_SERVICE, orgCostPeriod(scope.orgId, month))
      if (orgSpent >= usdToUnits(hardStopUsd(await orgPolicy(scope.orgId)))) return 'org'
    }
    if (scope.userId) {
      const caps = userCapsFromEnv()
      const spent = await readCounter(USER_COST_SERVICE, userCostPeriod(scope.userId, month))
      if (userCapDecision({ spentUnits: spent, paid: false, mode: scope.mode, caps })) return null
      if (caps.paidUsd > caps.freeUsd && userCapDecision({ spentUnits: spent, paid: await paidFor(scope), mode: scope.mode, caps })) return null
      return 'user'
    }
    return null
  } catch (error) {
    console.error('AI budget counters unavailable:', error)
    return scope.mode === 'never_block' ? null : 'unavailable'
  }
}

/** Whether the member may start an AI feature now (the cheap check). */
export async function userAiAllowed(userId: string, feature: string, mode: AiCallMode = 'on_demand'): Promise<boolean> {
  const scope: AiScope = { userId, orgId: await orgOfUser(userId).catch(() => null), feature, mode, pool: 'member' }
  const reason = await entryCheck(scope)
  if (reason) logRefusal(scope, reason, monthKey())
  return reason === null
}

/** For callers that show a message instead of catching: null when allowed, else the plain message for the member. */
export async function userAiCapNotice(userId: string, feature: string): Promise<string | null> {
  return (await userAiAllowed(userId, feature, 'on_demand')) ? null : userCapMessage()
}

/**
 * Run fn inside a member's AI scope. Refused on the way in: throws AiBudgetError before fn runs. Inside a never_block scope
 * for the same member, a nested scope is never_block too, so sign-up work is not cut off half way. A null userId runs in the
 * system pool under this feature name.
 */
export async function withUserAi<T>(ctx: { userId: string | null | undefined; feature: string; mode?: AiCallMode }, fn: () => Promise<T>): Promise<T> {
  const userId = ctx.userId ?? null
  if (!userId) return withSystemAi(ctx.feature, fn)
  const outer = storage.getStore()
  const mode: AiCallMode = outer?.mode === 'never_block' && outer.userId === userId ? 'never_block' : (ctx.mode ?? 'on_demand')
  let orgId: string | null = null
  try {
    orgId = await orgOfUser(userId)
  } catch (error) {
    console.error('AI budget: organization lookup failed:', error)
    if (mode !== 'never_block') throw new AiBudgetError(ctx.feature, 'unavailable')
  }
  const scope: AiScope = { userId, orgId, feature: ctx.feature, mode, pool: 'member' }
  const refused = await entryCheck(scope)
  if (refused) {
    logRefusal(scope, refused, monthKey())
    throw new AiBudgetError(ctx.feature, refused)
  }
  return storage.run(scope, fn)
}

/** Run a cron, batch or admin job's model calls in the system pool under its own feature name. */
export function withSystemAi<T>(feature: string, fn: () => Promise<T>): Promise<T> {
  return storage.run({ ...SYSTEM_SCOPE, feature }, fn)
}

/**
 * Like withUserAi, but a refusal (on the way in or at any call inside) returns fallback(message) instead of throwing. For
 * background work (email copy, weekly focus) whose caller has a non-AI template, and for features whose result carries an error.
 */
export async function withUserAiOr<T>(
  ctx: { userId: string | null | undefined; feature: string; mode?: AiCallMode },
  fn: () => Promise<T>,
  fallback: (message: string) => T | Promise<T>,
): Promise<T> {
  try {
    return await withUserAi(ctx, fn)
  } catch (error) {
    const refusal = aiBudgetErrorOf(error)
    if (refusal) return fallback(refusal.userMessage)
    throw error
  }
}

// ── Each call: reserve, then settle ─────────────────────────────────────────

export interface AiReservation {
  scope: AiScope
  month: string
  /** The model the caller asked for. */
  requestedModel: string
  /** The model to send: the lighter one when the member or the organization is past its budget. */
  model: string
  units: number
  worstUsd: number
  startedAt: number
}

type Keys = { service: string; period: string }[]

function counterKeys(scope: AiScope, month: string): Keys {
  if (scope.pool === 'system') return [{ service: SYSTEM_COST_SERVICE, period: month }]
  const keys: Keys = []
  if (scope.userId) keys.push({ service: USER_COST_SERVICE, period: userCostPeriod(scope.userId, month) })
  if (scope.orgId) keys.push({ service: ORG_COST_SERVICE, period: orgCostPeriod(scope.orgId, month) })
  return keys
}

async function moveAll(keys: Keys, by: number): Promise<void> {
  if (by === 0) return
  const results = await Promise.allSettled(keys.map((k) => bumpCounter(k.service, k.period, by)))
  for (const x of results) if (x.status === 'rejected') console.error('AI budget counter write failed:', x.reason)
}

// Each organization notice goes once a month: a per-instance set skips the counter for thresholds already sent, and the
// counter (one row per threshold, first increment wins) settles it across instances.
const noticesSent = new Set<string>()
async function sendOnce(n: OrgBudgetNotice): Promise<void> {
  const key = `${orgCostPeriod(n.orgId, n.month)}:${n.kind}${n.block ? `:${n.block}` : ''}`
  if (noticesSent.has(key)) return
  if (noticesSent.size > 10_000) noticesSent.clear()
  noticesSent.add(key)
  if ((await bumpCounter(ORG_ALERT_SERVICE, key, 1)) === 1) await notifyOrgBudget(n)
}

function orgNotices(policy: OrgBudgetPolicy, orgId: string, month: string, spentUsd: number, extra: { kind: OrgBudgetNoticeKind; fromModel?: string; toModel?: string }[]): void {
  const base = { orgId, month, spentUsd, baseUsd: policy.baseUsd, approvedBlocks: policy.mode === 'overage' ? policy.overageBlocks : 0 }
  const all = [...thresholdsPassed(policy, spentUsd), ...extra].map((t) => ({ ...base, ...t }))
  for (const n of all) keep(sendOnce(n).catch((error) => console.error('AI budget notice failed:', error)))
}

const loggedDownshifts = new Set<string>()
function logUserDownshift(scope: AiScope, month: string, fromModel: string, toModel: string): void {
  const key = `${scope.userId}:${month}:${fromModel}`
  if (loggedDownshifts.has(key)) return
  if (loggedDownshifts.size > 10_000) loggedDownshifts.clear()
  loggedDownshifts.add(key)
  captureServerEvent(scope.userId ?? 'server-ai', 'ai_downshifted', { userId: scope.userId, orgId: scope.orgId, month, fromModel, toModel, cause: 'user' })
}

const worse = (a: Tier, b: Tier): Tier => (a === 'paused' || b === 'paused' ? 'paused' : a === 'lighter' || b === 'lighter' ? 'lighter' : 'full')

/**
 * Reserve a call's worst-case cost before it is sent, and pick the model it runs on. Throws AiBudgetError (and nothing is
 * sent) when the request cannot be priced, when the member or the organization is past its hard stop, when the system pool
 * is past its ceiling, or when the counters cannot be written.
 *
 * Member work, after the counters include this call at the requested model's worst case:
 *   - within the member's cap and the organization's full-model limit (base, plus approved overage): the requested model;
 *   - past either: the lighter model (Opus to Sonnet, Sonnet to Haiku), reserved at the lighter model's worst case;
 *   - past either hard stop even on the lighter model: refused.
 */
export async function reserveAiCall(scope: AiScope, req: RequestShape): Promise<AiReservation> {
  const month = monthKey()
  const worstUsd = worstCaseCostUsd(req)
  if (worstUsd == null) {
    logRefusal(scope, 'unpriced', month, { model: req.model })
    writeLedger({ scope, month, model: String(req.model), usage: null, costUsd: 0, reservedUsd: null, status: 'refused_unpriced' })
    throw new AiBudgetError(scope.feature, 'unpriced')
  }
  const units = Math.max(1, Math.ceil(worstUsd * 10_000))
  const keys = counterKeys(scope, month)
  const counts = new Map<string, number>()
  const granted = (model: string, u: number, w: number): AiReservation => ({ scope, month, requestedModel: req.model, model, units: u, worstUsd: w, startedAt: Date.now() })
  try {
    for (const k of keys) counts.set(k.service, await bumpCounter(k.service, k.period, units))
  } catch (error) {
    console.error('AI budget reservation failed:', error)
    await moveAll(keys.filter((k) => counts.has(k.service)), -units)
    if (scope.mode !== 'never_block') {
      logRefusal(scope, 'unavailable', month)
      throw new AiBudgetError(scope.feature, 'unavailable')
    }
    return granted(req.model, 0, worstUsd)
  }

  const refuse = async (reason: AiBudgetReason): Promise<never> => {
    await moveAll(keys, -units)
    logRefusal(scope, reason, month, { worstUsd, model: req.model })
    writeLedger({ scope, month, model: req.model, usage: null, costUsd: 0, reservedUsd: worstUsd, status: `refused_${reason}` })
    throw new AiBudgetError(scope.feature, reason)
  }

  if (scope.pool === 'system') {
    if ((counts.get(SYSTEM_COST_SERVICE) ?? 0) > usdToUnits(systemCapFromEnv())) return refuse('system')
    return granted(req.model, units, worstUsd)
  }

  // The lighter model's worst case. A lighter model we cannot price is no lighter: the call keeps its own.
  const toModel = lighterModel(req.model)
  const lightWorst = toModel === req.model ? null : worstCaseCostUsd(lighterRequest(req, toModel))
  const lightModel = lightWorst == null ? req.model : toModel
  const lightUnits = lightWorst == null ? units : Math.max(1, Math.ceil(lightWorst * 10_000))
  const saving = units - lightUnits

  let userTier: Tier = 'full'
  const userAfter = counts.get(USER_COST_SERVICE)
  if (userAfter != null) {
    const caps = userCapsFromEnv()
    const tierAt = (capUsd: number) =>
      tierFor({ afterFullUsd: unitsToUsd(userAfter), afterLighterUsd: unitsToUsd(userAfter - saving), fullLimitUsd: capUsd, hardStopUsd: userHardStopUsd(capUsd, scope.mode) })
    userTier = tierAt(caps.freeUsd)
    if (userTier !== 'full' && caps.paidUsd > caps.freeUsd && (await paidFor(scope).catch(() => false))) userTier = tierAt(caps.paidUsd)
  }

  let orgTier: Tier = 'full'
  let policy: OrgBudgetPolicy | null = null
  const orgAfter = counts.get(ORG_COST_SERVICE)
  if (scope.orgId && orgAfter != null) {
    try {
      policy = await orgPolicy(scope.orgId)
    } catch (error) {
      console.error('AI budget: organization budget unreadable:', error)
      if (scope.mode !== 'never_block') return refuse('unavailable')
      policy = orgPolicyFrom({ baseUsd: orgCapFromEnv(), enabledFeatures: null })
    }
    orgTier = tierFor({ afterFullUsd: unitsToUsd(orgAfter), afterLighterUsd: unitsToUsd(orgAfter - saving), fullLimitUsd: fullModelLimitUsd(policy), hardStopUsd: hardStopUsd(policy) })
  }

  const tier = worse(userTier, orgTier)
  if (tier === 'paused') {
    if (orgTier === 'paused' && policy && scope.orgId) orgNotices(policy, scope.orgId, month, unitsToUsd(orgAfter ?? 0) - unitsToUsd(units), [{ kind: 'ai_budget_paused' }])
    return refuse(orgTier === 'paused' ? 'org' : 'user')
  }
  let r = granted(req.model, units, worstUsd)
  if (tier === 'lighter' && lightModel !== req.model) {
    await moveAll(keys, -saving)
    r = granted(lightModel, lightUnits, lightWorst ?? worstUsd)
    if (userTier === 'lighter') logUserDownshift(scope, month, req.model, lightModel)
  }
  if (policy && scope.orgId && orgAfter != null) {
    const spent = unitsToUsd(orgAfter - (units - r.units))
    orgNotices(policy, scope.orgId, month, spent, orgTier === 'lighter' ? [{ kind: 'ai_downshifted', fromModel: req.model, toModel: lightModel }] : [])
  }
  return r
}

function keep(p: Promise<unknown>): void {
  try {
    after(() => p)
  } catch {
    // Outside a request (a script or a test): the write is already running.
  }
}

/**
 * Settle a reserved call. With usage, the counters move from the worst case to the real cost. Without usage (the call
 * failed): sent = false gives the whole reservation back (the API refused it before any output, nothing was billed);
 * sent = true keeps it (a stream that broke after it started may have billed tokens we cannot see).
 */
export function settleAiCall(r: AiReservation, outcome: { usage: ModelUsage; model?: string; stopReason?: string | null } | { failed: true; sent: boolean }): void {
  const { scope, month } = r
  const keys = counterKeys(scope, month)
  if ('failed' in outcome) {
    const kept = outcome.sent ? r.units : 0
    keep(Promise.allSettled([outcome.sent ? Promise.resolve() : moveAll(keys, -r.units), kept > 0 ? bumpCounter(featureCostService(scope.feature), month, kept) : Promise.resolve(0)]))
    if (kept > 0) addRunCost(unitsToUsd(kept))
    writeLedger({ scope, month, model: r.model, usage: null, costUsd: unitsToUsd(kept), reservedUsd: r.worstUsd, status: outcome.sent ? 'failed_kept' : 'failed_released' })
    return
  }
  const model = outcome.model ?? r.model
  // A response from a model we cannot price keeps the whole reservation: never $0.
  const costUsd = estimateCallCostUsd(model, outcome.usage) ?? r.worstUsd
  const actual = usdToUnits(costUsd)
  const delta = actual - r.units
  if (delta > 0) captureServerEvent(scope.userId ?? 'server-ai', 'ai_cost_over_reservation', { feature: scope.feature, model, worstUsd: r.worstUsd, costUsd })
  keep(Promise.allSettled([moveAll(keys, delta), bumpCounter(featureCostService(scope.feature), month, actual)]))
  addRunCost(costUsd)
  writeLedger({ scope, month, model, usage: outcome.usage, costUsd, reservedUsd: r.worstUsd, status: 'settled' })
  captureServerEvent(scope.userId ?? 'server-ai', 'model_call_cost', {
    feature: scope.feature,
    pool: scope.pool,
    userId: scope.userId,
    orgId: scope.orgId,
    mode: scope.mode,
    model,
    requestedModel: r.requestedModel,
    downshifted: r.model !== r.requestedModel,
    inputTokens: outcome.usage.input_tokens,
    outputTokens: outcome.usage.output_tokens,
    cacheReadTokens: outcome.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: outcome.usage.cache_creation_input_tokens ?? 0,
    costUsd,
    reservedUsd: r.worstUsd,
    durationMs: Date.now() - r.startedAt,
    month,
    ...(outcome.stopReason ? { stopReason: outcome.stopReason } : {}),
  })
}

/** One AiCallLedger row (prisma/manual/2026-12-21-ai-call-ledger.sql). Best effort: the counters are what enforce. */
function writeLedger(x: { scope: AiScope; month: string; model: string; usage: ModelUsage | null; costUsd: number; reservedUsd: number | null; status: string }): void {
  const u = x.usage
  keep(
    prisma.$executeRaw`INSERT INTO "AiCallLedger" ("id", "month", "pool", "userId", "orgId", "feature", "mode", "model", "inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens", "costUsd", "reservedUsd", "status")
      VALUES (${randomUUID()}, ${x.month}, ${x.scope.pool}, ${x.scope.userId}, ${x.scope.orgId}, ${x.scope.feature}, ${x.scope.mode}, ${x.model}, ${u?.input_tokens ?? 0}, ${u?.output_tokens ?? 0}, ${u?.cache_read_input_tokens ?? 0}, ${u?.cache_creation_input_tokens ?? 0}, ${x.costUsd}, ${x.reservedUsd}, ${x.status})`
      .then(() => undefined)
      .catch(() => undefined),
  )
}

/** This month's AI use for an organization and its budget setting, for its "Budget and usage" page. One counter read. */
export async function orgAiUsage(orgId: string, now = new Date()): Promise<{ spentUsd: number; policy: OrgBudgetPolicy; month: string }> {
  const month = monthKey(now)
  const [spent, policy] = await Promise.all([readCounter(ORG_COST_SERVICE, orgCostPeriod(orgId, month)), orgPolicy(orgId)])
  return { spentUsd: unitsToUsd(spent), policy, month }
}
