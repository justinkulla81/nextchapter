// An organization's monthly AI budget and what happens past it (owner decisions 2026-12-21: the customer decides; by default
// we move to a lighter model instead of raising the budget; prices confirmed: $300 base, $250 billed per overage block).
//
//   - base: the included pool, $300 a month of model cost by default (AI_ORG_MONTHLY_CAP_USD), or the organization's
//     AiOrgBudget.monthlyUsd set by NextChapter admins;
//   - mode (Institution.enabledFeatures.aiBudget, set by the organization's admin on "Budget and usage"):
//       'lock' (the default): at the base, calls move to the lighter model;
//       'overage': calls keep the full model until base + the approved blocks are used (one block = $150 of model cost,
//       AI_OVERAGE_BLOCK_USD; billed at $250 a block, AI_OVERAGE_BLOCK_PRICE_USD), then move to the lighter model;
//   - hard stop, in every mode: the full-model limit + half the base. Past it the organization's AI calls pause until the
//     month turns, and the rest of the site works.
// Worst case of model cost per organization per month: lock = 1.5 x base ($450 for $300); overage = base + blocks x $150 +
// 0.5 x base ($1,050 for $300 with 4 blocks).
//
// A member's own cap works the same way: past it ($5, or $25 paid or coached), the member's calls move to the lighter model,
// and at 1.5 x the cap they pause.
//
// Pure: the counters, the model switch and the notices live in user-scope.ts and org-pool-notify.ts.

export type AiBudgetMode = 'lock' | 'overage'

/** The block counts an organization's admin can approve: adjacent buttons on "Budget and usage". */
export const OVERAGE_BLOCK_CHOICES = [1, 2, 4] as const
export const DEFAULT_BLOCK_USD = 150
export const DEFAULT_BLOCK_PRICE_USD = 250
/** The hard stop sits this share of the base past the full-model limit. */
export const HARD_STOP_SHARE = 0.5
export const ORG_ALERT_SERVICE = 'ai-org-alert'

export interface OrgBudgetPolicy {
  baseUsd: number
  mode: AiBudgetMode
  /** Approved blocks; 0 when locked. */
  overageBlocks: number
  blockUsd: number
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? ''))
  return Number.isFinite(n) && n >= 0 ? n : null
}

export function blockUsdFromEnv(env: Record<string, string | undefined> = process.env): number {
  const n = num(env.AI_OVERAGE_BLOCK_USD)
  return n && n > 0 ? n : DEFAULT_BLOCK_USD
}

/** What a block is billed at (config, never hard-coded copy). */
export function blockPriceUsdFromEnv(env: Record<string, string | undefined> = process.env): number {
  const n = num(env.AI_OVERAGE_BLOCK_PRICE_USD)
  return n && n > 0 ? n : DEFAULT_BLOCK_PRICE_USD
}

/** The organization's setting as stored in enabledFeatures.aiBudget; anything unreadable is the safe default, locked. */
export function budgetSettingFrom(enabledFeatures: unknown): { mode: AiBudgetMode; overageBlocks: number } {
  const raw = (enabledFeatures as { aiBudget?: { mode?: unknown; overageBlocks?: unknown } } | null)?.aiBudget
  const blocks = num(raw?.overageBlocks)
  if (raw?.mode === 'overage' && blocks && (OVERAGE_BLOCK_CHOICES as readonly number[]).includes(blocks)) return { mode: 'overage', overageBlocks: blocks }
  return { mode: 'lock', overageBlocks: 0 }
}

export function orgPolicyFrom(input: { baseUsd: number; enabledFeatures: unknown; env?: Record<string, string | undefined> }): OrgBudgetPolicy {
  const s = budgetSettingFrom(input.enabledFeatures)
  return { baseUsd: input.baseUsd, mode: s.mode, overageBlocks: s.overageBlocks, blockUsd: blockUsdFromEnv(input.env) }
}

/** Spend up to which calls use the model they asked for. */
export const fullModelLimitUsd = (p: OrgBudgetPolicy): number => p.baseUsd + (p.mode === 'overage' ? p.overageBlocks * p.blockUsd : 0)

/** Spend past which calls pause. Always exists, so cost is always bounded. */
export const hardStopUsd = (p: OrgBudgetPolicy): number => fullModelLimitUsd(p) + HARD_STOP_SHARE * p.baseUsd

/** The overage blocks started once spend reaches spentUsd (block 1 starts the moment spend passes the base). */
export function blocksStarted(p: OrgBudgetPolicy, spentUsd: number): number {
  if (p.mode !== 'overage' || spentUsd <= p.baseUsd) return 0
  return Math.min(p.overageBlocks, Math.ceil((spentUsd - p.baseUsd) / p.blockUsd))
}

export type Tier = 'full' | 'lighter' | 'paused'

/**
 * Which tier a call runs in, from the counters once they include it. afterFull is spend including this call at its
 * full-model worst case; afterLighter the same with the lighter model's worst case. Pure.
 */
export function tierFor(input: { afterFullUsd: number; afterLighterUsd: number; fullLimitUsd: number; hardStopUsd: number }): Tier {
  if (input.afterFullUsd <= input.fullLimitUsd) return 'full'
  if (input.afterLighterUsd <= input.hardStopUsd) return 'lighter'
  return 'paused'
}

/**
 * The lighter model for a model: Opus goes to Sonnet, Sonnet to Haiku, Haiku stays. Sonnet 5 is the Opus step because it
 * takes the same request options the Opus models do (thinking off included).
 */
export function lighterModel(model: string): string {
  if (/^claude-opus-/.test(model)) return 'claude-sonnet-5'
  if (/^claude-sonnet-/.test(model)) return 'claude-haiku-5-5'
  return model
}

/**
 * The request for the lighter model: the model swapped, and the options the lighter model does not take adjusted
 * (Haiku 5.5 has no between-tools thinking; it turns thinking off instead, which it takes at effort high or below).
 */
export function lighterRequest<T extends { model: string }>(req: T, toModel: string): T {
  if (toModel === req.model) return req
  const next = { ...req, model: toModel } as T & { thinking?: { type?: string }; output_config?: { effort?: string } }
  if (/^claude-haiku-5/.test(toModel)) {
    if (next.thinking?.type === 'between_tools') next.thinking = { type: 'disabled' }
    const effort = next.output_config?.effort
    if (next.thinking?.type === 'disabled' && (effort === 'xhigh' || effort === 'max')) next.output_config = { ...next.output_config, effort: 'high' }
  }
  return next
}

/** 80%, 100%, downshift, each block, the hard stop: one notice of each per organization per month (a block per number). */
export type OrgBudgetNoticeKind = 'ai_budget_80' | 'ai_budget_100' | 'ai_downshifted' | 'ai_overage_block' | 'ai_budget_paused'

/** The thresholds passed at spentUsd that may need a notice. Pure; user-scope.ts dedupes them with a counter. */
export function thresholdsPassed(p: OrgBudgetPolicy, spentUsd: number): { kind: OrgBudgetNoticeKind; block?: number }[] {
  const out: { kind: OrgBudgetNoticeKind; block?: number }[] = []
  if (spentUsd >= 0.8 * p.baseUsd) out.push({ kind: 'ai_budget_80' })
  if (spentUsd >= p.baseUsd) out.push({ kind: 'ai_budget_100' })
  for (let b = 1; b <= blocksStarted(p, spentUsd); b++) out.push({ kind: 'ai_overage_block', block: b })
  return out
}
