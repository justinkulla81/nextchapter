import 'server-only'
import { captureServerEvent } from '@/lib/posthog/server'
import { COMMUTE_MILES } from '@/lib/jobs/relevance'
import { subFunctionLabel } from '@/lib/jobs/sub-functions'
import { skillKey } from '@/lib/profile/skill-matrix'
import { MatchDeadlineError, type MatchProfile, type MatchState } from '@/lib/personalization/match-compute'
import { loadMatchPair, type MatchPair, type PairTimings } from '@/lib/personalization/match-pair'
import { changedFields, profileFromInputs, type MatchInputs } from '@/lib/personalization/match-inputs'
import { currentMatchInputs, previousMatchInputs, recordMatchSnapshot } from '@/lib/personalization/match-snapshot'
import { diffVerdicts, isMatch, singleExclusions, topReasons, type ReasonContext, type RetuneResult, type RetuneTrigger } from '@/lib/personalization/match-verdict'
import { signalInputsFor } from '@/lib/personalization/know-you'
import { buildSignals } from '@/lib/personalization/signals'

/**
 * Re-runs the member's matching now and compares it with their matching before their last
 * change (the baseline the save kept, run against the same jobs, match-pair.ts). Everything returned is
 * computed here; nothing is estimated. Records a 'retune' snapshot and search_retuned.
 */
/** A retune still running after this long is stopped (the member gave up at 20 s; 60 s leaves room for a cold board load). */
export const RUN_LIMIT_MS = 60_000

export async function runRetune(profile: MatchProfile, trigger: RetuneTrigger): Promise<RetuneResult | null> {
  const started = Date.now()
  // Where the time went, carried on search_retuned so a slow run (285 s on 2026-11-03, 473 s on 2026-11-07) says whether it was the
  // board load, the rules or the matching. The member waits at most RETUNE_DEADLINE_MS, but the run goes on and reports when it ends.
  const nowInputs = await currentMatchInputs(profile)
  const prev = await previousMatchInputs(profile.id, nowInputs).catch(() => null)
  const inputsMs = Date.now() - started
  const beforeProfile = prev && !prev.unchanged ? ({ ...profileFromInputs(profile, prev.inputs), socOverride: prev.inputs.soc ?? undefined } as MatchProfile) : null
  // The member stops waiting at RETUNE_DEADLINE_MS (app/dashboard/retune-actions.ts); a run still going well past it only holds a server.
  // The matching loop stops at this limit (the 2026-11-10 run took 334 s with the board already in memory, cause not yet known).
  const deadlineAt = started + RUN_LIMIT_MS
  const timings: PairTimings = { after: {}, before: {}, beforeMs: null }
  let pair: MatchPair
  try {
    pair = await loadMatchPair(profile, beforeProfile && prev ? { profile: beforeProfile, dismiss: prev.inputs.dismiss } : null, { deadlineAt, timings })
  } catch (error) {
    if (!(error instanceof MatchDeadlineError)) throw error
    captureServerEvent(profile.id, 'search_retune_stopped', {
      trigger,
      ms: Date.now() - started,
      rowsDone: error.rowsDone,
      inputsMs,
      loadMs: timings.after.loadMs ?? null,
      memo: timings.after.memo ?? false,
      memoWaitMs: timings.after.memoWaitMs ?? null,
      classifierMs: timings.after.classifierMs ?? null,
      beforeLoadMs: timings.before.loadMs ?? null,
      beforeClassifierMs: timings.before.classifierMs ?? null,
    })
    return null
  }
  const { after, before, scope } = pair
  const { after: afterTiming, before: beforeTiming, beforeMs } = timings
  const atLeast = scope !== 'all'
  const computeMs = Date.now() - started - inputsMs
  if (!after) return null
  const member = after.classifier.member
  const ctx: ReasonContext = {
    city: member.geo?.anchor ? (profile.currentCity?.trim() ?? null) : null,
    commuteMiles: COMMUTE_MILES,
    fieldLabel: subFunctionLabel(member.subFunction) ?? member.functionLabel,
    industries: [...member.industries],
    atLeast,
    newTools: before && prev ? newToolsInAdded(profile, prev.inputs, before, after) : [],
  }
  const unchanged = !!prev?.unchanged
  const reasons = before
    ? topReasons(diffVerdicts(before.verdicts, after.verdicts), ctx)
    : unchanged || atLeast // part of the board says too little about what the rest of it was left out for
      ? []
      : topReasons(singleExclusions(after.verdicts), ctx).map((r) => r.replace(' removed — ', ' left out — '))
  const notes: string[] = []
  const count = (x: number) => `${x.toLocaleString()}${atLeast ? '+' : ''}`
  if (trigger === 'clearance' || (prev && changedFields(prev.inputs, nowInputs).some((f) => f.startsWith('clearance')))) {
    const gained = after.clearanceMet - (before?.clearanceMet ?? 0)
    if (gained > 0) notes.push(`${count(gained)} cleared job${gained === 1 && !atLeast ? '' : 's'} in your matches now show you qualify`)
    else if (after.clearanceAsked > 0 && after.clearanceMet === 0) notes.push(`${count(after.clearanceAsked)} of your matches ask for a clearance — each card says what it needs`)
  }
  const signals = buildSignals(signalInputsFor(profile, after)).filter((s) => s.known).length
  const ms = Date.now() - started
  const prior = before ? before.counts : unchanged ? after.counts : null
  const result: RetuneResult = {
    trigger,
    before: prior ? { matches: prior.matches, strong: prior.strong } : null,
    after: { matches: after.counts.matches, strong: after.counts.strong },
    checked: after.counts.checked,
    atLeast,
    reasons,
    signals,
    ms,
    notes,
  }
  const recordStarted = Date.now()
  await recordMatchSnapshot({
    candidateId: profile.id,
    kind: 'retune',
    trigger,
    inputs: nowInputs,
    state: { counts: after.counts, ms },
    detail: { before: result.before, atLeast, reasons, notes, changed: prev ? changedFields(prev.inputs, nowInputs) : [] },
  })
  captureServerEvent(profile.id, 'search_retuned', {
    trigger,
    before: result.before?.matches ?? null,
    after: result.after.matches,
    beforeStrong: result.before?.strong ?? null,
    afterStrong: result.after.strong,
    checked: result.checked,
    scope,
    ms,
    inputsMs,
    computeMs,
    recordMs: Date.now() - recordStarted,
    loadMs: afterTiming.loadMs ?? null,
    boardRows: afterTiming.rows ?? null,
    classifierMs: afterTiming.classifierMs ?? null,
    matchMs: afterTiming.matchMs ?? null,
    memo: afterTiming.memo ?? false,
    memoWaitMs: afterTiming.memoWaitMs ?? null,
    beforeMs,
    beforeLoadMs: beforeTiming.loadMs ?? null,
    beforeClassifierMs: beforeTiming.classifierMs ?? null,
    beforeMatchMs: beforeTiming.matchMs ?? null,
  })
  return result
}

/** Tools the member just added that the newly matched jobs ask for, most common first. */
function newToolsInAdded(profile: MatchProfile, before: MatchInputs, beforeState: MatchState, afterState: MatchState): string[] {
  const had = new Set(((before.fields.confirmedSkillsHave as string[] | undefined) ?? []).map(skillKey))
  const added = (profile.confirmedSkillsHave ?? []).filter((t) => !had.has(skillKey(t)))
  if (added.length === 0) return []
  const tally = new Map<string, number>()
  for (const [id, v] of afterState.verdicts) {
    if (!isMatch(v) || isMatch(beforeState.verdicts.get(id))) continue
    const skills = afterState.classifier.occupations.skills.get(id) ?? []
    for (const t of added) if (skills.includes(skillKey(t))) tally.set(t, (tally.get(t) ?? 0) + 1)
  }
  return [...tally].sort((a, b) => b[1] - a[1]).map(([t]) => t)
}
