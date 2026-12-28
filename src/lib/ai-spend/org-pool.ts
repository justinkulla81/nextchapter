// An organization's monthly AI budget and what happens past it. Internal only (owner decision 2026-12-21): organizations
// never see or choose it; their plan says "AI help is included for normal use, under fair use." Overage blocks are not
// offered.
//
//   - base: the included pool, $300 a month of model cost by default (AI_ORG_MONTHLY_CAP_USD), or the organization's
//     AiOrgBudget.monthlyUsd set by NextChapter admins (https://launchyournextchapter.com/support/admin/ai-spend);
//   - past the base, calls move to the lighter model;
//   - hard stop: the base + half the base. Past it the organization's AI calls pause until the month turns, and the rest of
//     the site works.
// Worst case of model cost per organization per month: 1.5 x base ($450 for $300).
//
// A member's own cap works the same way: past it ($5, or $25 paid or coached), the member's calls move to the lighter model,
// and at 1.5 x the cap they pause.
//
// Pure: the counters, the model switch and the notices (to NextChapter's own admins) live in user-scope.ts and
// org-pool-notify.ts. Institution.enabledFeatures.aiBudget, set by the old org-facing choice, is no longer read.

/** The hard stop sits this share of the base past the full-model limit. */
export const HARD_STOP_SHARE = 0.5
export const ORG_ALERT_SERVICE = 'ai-org-alert'

export interface OrgBudgetPolicy {
  baseUsd: number
}

export function orgPolicyFrom(input: { baseUsd: number }): OrgBudgetPolicy {
  return { baseUsd: input.baseUsd }
}

/** Spend up to which calls use the model they asked for. */
export const fullModelLimitUsd = (p: OrgBudgetPolicy): number => p.baseUsd

/** Spend past which calls pause. Always exists, so cost is always bounded. */
export const hardStopUsd = (p: OrgBudgetPolicy): number => fullModelLimitUsd(p) + HARD_STOP_SHARE * p.baseUsd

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

/** 80%, 100%, downshift, the hard stop: one notice of each per organization per month, to NextChapter's own admins. */
export type OrgBudgetNoticeKind = 'ai_budget_80' | 'ai_budget_100' | 'ai_downshifted' | 'ai_budget_paused'

/** The thresholds passed at spentUsd that may need a notice. Pure; user-scope.ts dedupes them with a counter. */
export function thresholdsPassed(p: OrgBudgetPolicy, spentUsd: number): { kind: OrgBudgetNoticeKind }[] {
  const out: { kind: OrgBudgetNoticeKind }[] = []
  if (spentUsd >= 0.8 * p.baseUsd) out.push({ kind: 'ai_budget_80' })
  if (spentUsd >= p.baseUsd) out.push({ kind: 'ai_budget_100' })
  return out
}
