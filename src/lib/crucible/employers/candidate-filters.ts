// Employer candidate directory filters. Pure: turns the URL's query string
// into a Prisma where clause, so a shared link reproduces the same view.
// The base gate never changes: PASS, a resume on file, and the candidate's
// yes to sharing it.
import type { Prisma, CrucibleFunctionInterest, CrucibleVariant } from '@prisma/client'
import { US_STATES } from '@/lib/constants/us-states'
import { mapFunctionInterestToJobIntent } from './function-interest'

export const CANDIDATE_FILTER_KEYS = ['function', 'track', 'level', 'state', 'gradYear', 'availability'] as const
export type CandidateFilterKey = (typeof CANDIDATE_FILTER_KEYS)[number]
export type CandidateFilters = Partial<Record<CandidateFilterKey, string>>

export const AVAILABILITY_OPTIONS = [
  { value: 'NOW', label: 'Now' },
  { value: 'SOON', label: 'Within 3 months' },
  { value: 'LATER', label: 'Later' },
] as const
export type CrucibleAvailability = (typeof AVAILABILITY_OPTIONS)[number]['value']
export const AVAILABILITY_LABEL: Record<string, string> = Object.fromEntries(AVAILABILITY_OPTIONS.map((o) => [o.value, o.label]))

export const LEVEL_OPTIONS = [
  { value: 'HARD', label: 'Reached hard' },
  { value: 'MEDIUM', label: 'Reached standard or hard' },
] as const

const FUNCTIONS = new Set(['TECH', 'MARKETING', 'DATA', 'DESIGN', 'BUSINESS', 'GENERALIST'])
const TRACKS = new Set(['BUSINESS', 'MARKETING', 'DATA', 'DESIGN', 'CODE'])
const STATES = new Set(US_STATES.map((s) => s.code))

// Graduation years a candidate can pick: five back, four ahead.
export function gradYearOptions(now = new Date()): number[] {
  const y = now.getUTCFullYear()
  return Array.from({ length: 10 }, (_, i) => y + 4 - i)
}

export function isValidGradYear(year: number, now = new Date()): boolean {
  const opts = gradYearOptions(now)
  return Number.isInteger(year) && year >= opts[opts.length - 1] && year <= opts[0]
}

export function isValidStateCode(code: string): boolean {
  return STATES.has(code)
}

export function isValidAvailability(v: string): v is CrucibleAvailability {
  return AVAILABILITY_OPTIONS.some((o) => o.value === v)
}

export const BASE_CANDIDATE_WHERE = {
  branch: 'PASS',
  resumeFilePath: { not: null },
  resumeShareConsent: true,
} satisfies Prisma.CrucibleSessionWhereInput

// Unknown or malformed values are dropped, never passed to the database.
export function cleanCandidateFilters(raw: Record<string, string | undefined>): CandidateFilters {
  const out: CandidateFilters = {}
  if (raw.function && FUNCTIONS.has(raw.function)) out.function = raw.function
  if (raw.track && TRACKS.has(raw.track)) out.track = raw.track
  if (raw.level === 'HARD' || raw.level === 'MEDIUM') out.level = raw.level
  if (raw.state && STATES.has(raw.state)) out.state = raw.state
  if (raw.gradYear && /^\d{4}$/.test(raw.gradYear)) out.gradYear = raw.gradYear
  if (raw.availability && isValidAvailability(raw.availability)) out.availability = raw.availability
  return out
}

export function candidateWhere(f: CandidateFilters): Prisma.CrucibleSessionWhereInput {
  const and: Prisma.CrucibleSessionWhereInput[] = []
  if (f.function) and.push({ jobIntent: mapFunctionInterestToJobIntent(f.function as CrucibleFunctionInterest) })
  if (f.track) and.push({ variant: f.track as CrucibleVariant })
  if (f.level === 'HARD') and.push({ OR: [{ qaTier: 'HARD' }, { promptTier: 'HARD' }, { datasetTier: 'HARD' }] })
  if (f.level === 'MEDIUM')
    and.push({ OR: [{ qaTier: { in: ['MEDIUM', 'HARD'] } }, { promptTier: { in: ['MEDIUM', 'HARD'] } }, { datasetTier: { in: ['MEDIUM', 'HARD'] } }] })
  if (f.state) and.push({ locationState: f.state })
  if (f.gradYear) and.push({ gradYear: Number(f.gradYear) })
  if (f.availability) and.push({ availability: f.availability })
  return and.length ? { ...BASE_CANDIDATE_WHERE, AND: and } : { ...BASE_CANDIDATE_WHERE }
}

const TIER_RANK = { EASY: 0, MEDIUM: 1, HARD: 2 } as const
export type TierKey = keyof typeof TIER_RANK
export const TIER_LABEL: Record<TierKey, string> = { EASY: 'Warm-up', MEDIUM: 'Standard', HARD: 'Hard' }

// The hardest version of any task the candidate reached.
export function hardestTier(...tiers: TierKey[]): TierKey {
  return tiers.reduce<TierKey>((best, t) => (TIER_RANK[t] > TIER_RANK[best] ? t : best), 'EASY')
}

export const HIRING_OUTCOME_OPTIONS = [
  { value: 'INTERVIEWED', label: 'Interviewed' },
  { value: 'HIRED', label: 'Hired' },
  { value: 'PERFORMING', label: 'Hired and performing well' },
] as const
export type HiringOutcomeValue = (typeof HIRING_OUTCOME_OPTIONS)[number]['value']
export const HIRING_OUTCOME_LABEL: Record<string, string> = Object.fromEntries(HIRING_OUTCOME_OPTIONS.map((o) => [o.value, o.label]))
export function isHiringOutcome(v: string): v is HiringOutcomeValue {
  return HIRING_OUTCOME_OPTIONS.some((o) => o.value === v)
}

// Admin view: how many candidates reached each outcome and their average
// challenge score, next to the average for everyone employers can see.
export function summarizeHiringOutcomes(rows: { status: string; score: number | null }[]) {
  return HIRING_OUTCOME_OPTIONS.map((o) => {
    const scores = rows.filter((r) => r.status === o.value && typeof r.score === 'number').map((r) => r.score as number)
    const count = rows.filter((r) => r.status === o.value).length
    return {
      status: o.value,
      label: o.label,
      count,
      averageScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    }
  })
}
