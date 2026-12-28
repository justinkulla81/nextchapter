// The scored contest brief an employer approves. Pure: shape, limits and
// the weighted total. The AI calls that draft and grade it are in
// contest-ai.ts.
import { z } from 'zod'

export const CONTEST_CRITERIA_MIN = 2
export const CONTEST_CRITERIA_MAX = 5
// Drafting costs a model call; an employer can redraft a few times.
export const CONTEST_BRIEF_DRAFT_LIMIT = 5
// A candidate can update an entry while the contest is open; only the
// first few versions are graded, so resubmitting is not a free retry loop.
export const CONTEST_ENTRY_GRADE_LIMIT = 3
export const CONTEST_SUBMISSION_MAX_CHARS = 8000

export const contestCriterionSchema = z.object({
  name: z.string().min(1).max(80),
  weight: z.number().int().min(5).max(100),
  lookFor: z.string().min(1).max(600),
})

export const contestBriefSchema = z.object({
  brief: z.string().min(1).max(2500),
  deliverable: z.string().min(1).max(600),
  timeGuide: z.string().min(1).max(80),
  criteria: z.array(contestCriterionSchema).min(CONTEST_CRITERIA_MIN).max(CONTEST_CRITERIA_MAX),
  strongAnswer: z.array(z.string().min(1).max(400)).min(1).max(5),
})

export type CrucibleContestBrief = z.infer<typeof contestBriefSchema>
export type CrucibleContestCriterion = z.infer<typeof contestCriterionSchema>

export interface CrucibleContestGrade {
  feedback: string
  criteria: { name: string; score: number; note: string }[]
  fallback: boolean
}

// Weights an employer types need not add up to 100; they are scaled so
// they do, keeping their proportions. Rounding leftovers go to the first.
export function normalizeWeights<T extends { weight: number }>(criteria: T[]): T[] {
  const total = criteria.reduce((a, c) => a + Math.max(0, c.weight), 0)
  if (total <= 0) {
    const even = Math.floor(100 / criteria.length)
    return criteria.map((c, i) => ({ ...c, weight: i === 0 ? 100 - even * (criteria.length - 1) : even }))
  }
  const scaled = criteria.map((c) => ({ ...c, weight: Math.round((Math.max(0, c.weight) / total) * 100) }))
  const drift = 100 - scaled.reduce((a, c) => a + c.weight, 0)
  if (scaled.length) scaled[0] = { ...scaled[0], weight: scaled[0].weight + drift }
  return scaled
}

// The entry's score: each criterion's 0-100 grade times its weight. Done
// here, not by the model, so the total always follows the approved weights.
export function weightedContestScore(criteria: CrucibleContestCriterion[], grades: { name: string; score: number }[]): number {
  const byName = new Map(grades.map((g) => [g.name.trim().toLowerCase(), g.score]))
  let total = 0
  let weight = 0
  criteria.forEach((c, i) => {
    const s = byName.get(c.name.trim().toLowerCase()) ?? grades[i]?.score
    if (typeof s !== 'number') return
    total += Math.max(0, Math.min(100, s)) * c.weight
    weight += c.weight
  })
  return weight ? Math.round(total / weight) : 0
}

export function parseStoredBrief(value: unknown): CrucibleContestBrief | null {
  const r = contestBriefSchema.safeParse(value)
  return r.success ? r.data : null
}

export function parseStoredGrade(value: unknown): CrucibleContestGrade | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Partial<CrucibleContestGrade>
  if (typeof v.feedback !== 'string' || !Array.isArray(v.criteria)) return null
  return { feedback: v.feedback, criteria: v.criteria, fallback: !!v.fallback }
}
