import { classifyTitleLevelGroup, type MarketLevelGroup } from '@/lib/jobs/level-groups'
import { classifyTitleRung } from '@/lib/jobs/job-seniority'
import { stageOfRung, type CareerStage } from '@/lib/jobs/career-stage'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { subFunctionFor, subFunctionLabel } from '@/lib/jobs/sub-functions'
import { normalizeFunctionValue } from '@/lib/constants/candidate-profile-normalize'
import { isVagueTargetRole } from '@/lib/constants/onboarding'
import { memberIndustryBuckets } from '@/lib/profile/industry-reading'
import { US_STATES } from '@/lib/constants/us-states'

// What "open roles for your target" means when we count our own job board (MarketTargetStat): the kind of work, the level the title
// names, and the member's state. Counts are by state, never by city or commute distance, and the label says exactly what was counted.
// Pure; the read is in own-counts.ts.

export interface OwnCountInput {
  roleType: string | null
  primaryFunction: string | null
  city: string | null
  state: string | null
  targetIndustries?: string[]
}

export interface OwnCountTarget {
  fn: string
  subFunction: string | null
  /** Empty = every level (the title names none). */
  stages: CareerStage[]
  /** Two-letter state; null = the whole US. */
  geo: string | null
  /** Industry buckets for the narrower count; null when the member's industries are unknown. */
  industries: string[] | null
  /** What was counted, to print after a number: "director-level Operations roles in Massachusetts". */
  label: string
}

const GROUP_STAGES: Record<MarketLevelGroup, CareerStage[]> = {
  SENIOR_LEADERSHIP: ['VP', 'EXECUTIVE'],
  DIRECTOR: ['DIRECTOR'],
  MANAGER: ['SENIOR_IC_MGR', 'SENIOR_MANAGER'],
}
const GROUP_WORDS: Record<MarketLevelGroup, string> = {
  SENIOR_LEADERSHIP: 'VP-and-above',
  DIRECTOR: 'director-level',
  MANAGER: 'manager-level',
}

/** Function names on the board that a profile or title may spell another way. */
const FN_ALIASES: Record<string, string> = {
  'people and hr': 'Human Resources',
  data: 'Data & Analytics',
  'project management': 'Operations',
}

function boardFunction(value: string | null): string | null {
  const v = normalizeFunctionValue(value)
  if (!v || /^(general|other)$/i.test(v)) return null
  return FN_ALIASES[v.toLowerCase()] ?? v
}

/** The target to count, or null when we can't say what or where (no function, or a place outside the US). */
export function ownCountTarget(input: OwnCountInput): OwnCountTarget | null {
  const st = input.state?.trim().toLowerCase()
  const state = st ? US_STATES.find((s) => s.code.toLowerCase() === st || s.name.toLowerCase() === st) ?? null : null
  // A city or state we can't place in the US ("London", "Dubai") is not the national market.
  if (!state && (input.state?.trim() || input.city?.trim())) return null

  const title = input.roleType?.trim() && !isVagueTargetRole(input.roleType) ? input.roleType.trim() : null
  // Senior titles read as "Executive Leadership" by their rank alone; the member's own function says what they lead.
  // So does a title that names that function ("Cloud Marketplace Operations Manager"). A counselor is not legal counsel.
  const fromTitle = title && !/\bcounsel(l)?ors?\b/i.test(title) ? boardFunction(inferFunctionFromTitle(title)) : null
  const own = boardFunction(input.primaryFunction)
  const ownWins = own && (fromTitle === 'Executive Leadership' || title?.toLowerCase().includes(own.toLowerCase()))
  const fn = ownWins ? own : fromTitle ?? own
  if (!fn) return null

  const subFunction = subFunctionFor({ title: title ?? (/^project management$/i.test(input.primaryFunction ?? '') ? 'Project Manager' : null), fn })
  // The Executive Leadership function is a level already.
  const group = title && fn !== 'Executive Leadership' ? classifyTitleLevelGroup(title) : null
  const stages = group ? [...GROUP_STAGES[group]] : []
  // "Product Manager" is an individual contributor by our ladder: count the stage the board files that title under too.
  const stage = group === 'MANAGER' ? stageOfRung(classifyTitleRung(title).rung) : null
  if (stage && !stages.includes(stage)) stages.push(stage)

  const buckets = input.targetIndustries?.length ? memberIndustryBuckets({ targetIndustries: input.targetIndustries }) : []
  const place = !state ? 'the US' : state.code === 'DC' ? 'Washington, DC' : state.name
  const label = `${group ? `${GROUP_WORDS[group]} ` : ''}${subFunctionLabel(subFunction) ?? fn} roles in ${place}`
  return { fn, subFunction, stages, geo: state?.code ?? null, industries: buckets.length > 0 ? buckets : null, label }
}

/** Key for the weekly history of a member's counts. "own" keeps it apart from the counts taken from another provider before 2027. */
export function ownCountKey(t: OwnCountTarget): { targetRoleQuery: string; location: string } {
  return {
    targetRoleQuery: ['own', t.fn, t.subFunction ?? '', [...t.stages].sort().join('+')].join('|').toLowerCase(),
    location: (t.geo ?? 'us').toLowerCase(),
  }
}
