// A partner group's results, worked out from its sessions. Pure (no
// database): cohort-data.ts loads the rows, the dashboard and the funder
// export read this. One person is one chain of attempts (a retake points to
// the attempt before it), so retakes are never counted as new people.
import { scoreQaSubmission } from '@/lib/crucible/scoring'
import { buildSkillProfile } from '@/lib/crucible/skill-profile'
import { BADGE_MIN_SCORE } from '@/lib/crucible/proof'
import type { CrucibleVariantKey } from '@/lib/crucible/variants'
import type { CrucibleTierKey, CrucibleVerdictValue } from '@/lib/crucible/scoring-types'
import type { DolAreaKey } from './dol-framework'

export interface CohortSessionRow {
  id: string
  cohortId: string | null
  retryOfId: string | null
  email: string | null
  leaderboardDisplayName: string | null
  startedAt: Date
  completedAt: Date | null
  score: number | null
  variant: CrucibleVariantKey | null
  qaTier: CrucibleTierKey
  qaScenarioId: string | null
  selectedOptionIds: unknown
  verdict: CrucibleVerdictValue | null
  qaReason: string | null
  promptScore: number | null
  promptTier: CrucibleTierKey
  datasetScore: number | null
  datasetTier: CrucibleTierKey
  resultsScore: number | null
  fluencyScore: number | null
  aiTools: unknown
  aiChatCount: number
  clarityScores: unknown
  lessonCompletedAt: Date | null
  employedReportedAt: Date | null
  // Employers' reported outcomes for this attempt.
  outcomes: string[]
}

export interface CohortPerson {
  key: string
  label: string
  email: string | null
  cohortId: string | null
  attempts: number
  startedAt: Date
  finished: boolean
  firstScore: number | null
  bestScore: number | null
  badge: boolean
  lessonCompleted: boolean
  // The score before the lesson and on the retake after it.
  before: number | null
  after: number | null
  employed: 'self-reported' | 'employer-reported' | null
  interviewed: boolean
  areas: Partial<Record<DolAreaKey, number | boolean | null>>
}

export interface CohortSummary {
  started: number
  finished: number
  completionRate: number | null
  averageFirstScore: number | null
  averageBestScore: number | null
  badges: number
  lessonCompleted: number
  gains: { pairs: number; averageBefore: number | null; averageAfter: number | null; averageGain: number | null; improved: number }
  employed: number
  employedSelf: number
  employedByEmployer: number
  interviewed: number
  areas: Record<DolAreaKey, { value: number | null; unit: 'score' | 'share'; n: number }>
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)
const share = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null)

const usedAi = (s: CohortSessionRow) => {
  const tools = (s.aiTools as { tools?: string[] } | null)?.tools ?? []
  return s.aiChatCount > 0 || tools.some((t) => t && !/none/i.test(t))
}

function areasFor(s: CohortSessionRow): CohortPerson['areas'] {
  const qa = scoreQaSubmission(
    s.variant ?? 'BUSINESS',
    s.qaTier,
    { selectedOptionIds: Array.isArray(s.selectedOptionIds) ? (s.selectedOptionIds as string[]) : [], verdict: s.verdict ?? 'SHIP' },
    s.qaScenarioId
  )
  const aiTools = (s.aiTools as { tools?: string[]; bestMove?: string } | null) ?? null
  const skills = buildSkillProfile({
    qaTier: s.qaTier,
    qaCaughtDefect: qa.defectDetection === 'exact',
    qaOverblocked: qa.herringOutcome === 'overblocked',
    qaClean: qa.clean,
    qaReason: s.qaReason,
    resultsScore: s.resultsScore,
    promptScore: s.promptScore,
    promptTier: s.promptTier,
    datasetScore: s.datasetScore,
    datasetTier: s.datasetTier,
    fluencyScore: s.fluencyScore,
    aiTools: aiTools ? { tools: aiTools.tools ?? [], bestMove: aiTools.bestMove ?? '' } : null,
    aiChatCount: s.aiChatCount,
    clarity: s.clarityScores as { prompt?: number; dataset?: number; results?: number } | null,
    finishedAllTasks: s.fluencyScore != null,
    lessonCompleted: !!s.lessonCompletedAt,
    weeklyDone: 0,
  })
  const level = (k: string) => skills.find((x) => x.key === k)?.level ?? null
  return {
    understand: !!s.lessonCompletedAt,
    explore: usedAi(s),
    direct: level('aiFluency'),
    evaluate: level('judgment'),
    responsibly: s.verdict ? qa.verdictPoints > 0 : null,
  }
}

export function groupPeople(rows: CohortSessionRow[]): CohortPerson[] {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const rootOf = (r: CohortSessionRow) => {
    let cur = r
    for (let i = 0; i < 20 && cur.retryOfId && byId.has(cur.retryOfId); i++) cur = byId.get(cur.retryOfId)!
    return cur.id
  }
  const chains = new Map<string, CohortSessionRow[]>()
  for (const r of rows) {
    const k = rootOf(r)
    chains.set(k, [...(chains.get(k) ?? []), r])
  }

  return [...chains.entries()].map(([key, list], i) => {
    const sorted = [...list].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
    const scored = sorted.filter((s) => s.score != null)
    const latestFinished = [...scored].reverse()[0] ?? null
    // Before and after: an attempt whose lesson was finished, and the retake that followed it.
    let before: number | null = null
    let after: number | null = null
    for (const s of sorted) {
      if (s.score == null || !s.lessonCompletedAt) continue
      const retake = sorted.find((r) => r.retryOfId === s.id && r.score != null)
      if (retake) {
        before = s.score
        after = retake.score
        break
      }
    }
    const employerHired = sorted.some((s) => s.outcomes.some((o) => o === 'HIRED' || o === 'PERFORMING'))
    const self = sorted.some((s) => !!s.employedReportedAt)
    const first = sorted[0]
    return {
      key,
      label: first.leaderboardDisplayName ?? first.email ?? `Participant ${i + 1}`,
      email: sorted.find((s) => s.email)?.email ?? null,
      cohortId: first.cohortId,
      attempts: sorted.length,
      startedAt: first.startedAt,
      finished: scored.length > 0,
      firstScore: scored[0]?.score ?? null,
      bestScore: scored.length ? Math.max(...scored.map((s) => s.score as number)) : null,
      badge: scored.some((s) => (s.score as number) >= BADGE_MIN_SCORE),
      lessonCompleted: sorted.some((s) => !!s.lessonCompletedAt),
      before,
      after,
      employed: employerHired ? 'employer-reported' : self ? 'self-reported' : null,
      interviewed: sorted.some((s) => s.outcomes.length > 0),
      // The lesson and AI use count on any attempt (the retake after the lesson has no lesson of its own); scores on the latest one.
      areas: latestFinished
        ? {
            ...areasFor(latestFinished),
            understand: sorted.some((s) => !!s.lessonCompletedAt),
            explore: sorted.some(usedAi),
          }
        : {},
    }
  })
}

export function summarizeCohort(people: CohortPerson[]): CohortSummary {
  const finished = people.filter((p) => p.finished)
  const pairs = people.filter((p) => p.before != null && p.after != null)
  const num = (xs: (number | boolean | null | undefined)[]) => xs.filter((x): x is number => typeof x === 'number')
  const bools = (xs: (number | boolean | null | undefined)[]) => xs.filter((x): x is boolean => typeof x === 'boolean')
  const areaShare = (k: DolAreaKey) => {
    const b = bools(finished.map((p) => p.areas[k]))
    return { value: share(b.filter(Boolean).length, b.length), unit: 'share' as const, n: b.length }
  }
  const areaScore = (k: DolAreaKey) => {
    const n = num(finished.map((p) => p.areas[k]))
    return { value: avg(n), unit: 'score' as const, n: n.length }
  }
  return {
    started: people.length,
    finished: finished.length,
    completionRate: share(finished.length, people.length),
    averageFirstScore: avg(num(finished.map((p) => p.firstScore))),
    averageBestScore: avg(num(finished.map((p) => p.bestScore))),
    badges: people.filter((p) => p.badge).length,
    lessonCompleted: people.filter((p) => p.lessonCompleted).length,
    gains: {
      pairs: pairs.length,
      averageBefore: avg(pairs.map((p) => p.before as number)),
      averageAfter: avg(pairs.map((p) => p.after as number)),
      averageGain: avg(pairs.map((p) => (p.after as number) - (p.before as number))),
      improved: pairs.filter((p) => (p.after as number) > (p.before as number)).length,
    },
    employed: people.filter((p) => p.employed).length,
    employedSelf: people.filter((p) => p.employed === 'self-reported').length,
    employedByEmployer: people.filter((p) => p.employed === 'employer-reported').length,
    interviewed: people.filter((p) => p.interviewed).length,
    areas: {
      understand: areaShare('understand'),
      explore: areaShare('explore'),
      direct: areaScore('direct'),
      evaluate: areaScore('evaluate'),
      responsibly: areaShare('responsibly'),
    },
  }
}

// One row per person for the funder export. Columns follow the shape of
// the WIOA performance questions (enrolled, completed, skill gain,
// credential, employment) without claiming to be WIOA performance data.
export function cohortCsv(people: CohortPerson[], cohortNames: Map<string, string>): string {
  const header = [
    'participant',
    'email',
    'group',
    'started',
    'attempts',
    'finished',
    'first_score',
    'best_score',
    'nen_badge',
    'lesson_completed',
    'score_before_lesson',
    'score_after_lesson',
    'skill_gain',
    'employment',
    'dol_direct_ai_score',
    'dol_evaluate_outputs_score',
  ]
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  const lines = people.map((p) =>
    [
      p.label,
      p.email,
      p.cohortId ? cohortNames.get(p.cohortId) ?? '' : '',
      p.startedAt.toISOString().slice(0, 10),
      p.attempts,
      p.finished ? 'yes' : 'no',
      p.firstScore,
      p.bestScore,
      p.badge ? 'yes' : 'no',
      p.lessonCompleted ? 'yes' : 'no',
      p.before,
      p.after,
      p.before != null && p.after != null ? p.after - p.before : '',
      p.employed ?? '',
      typeof p.areas.direct === 'number' ? p.areas.direct : '',
      typeof p.areas.evaluate === 'number' ? p.areas.evaluate : '',
    ]
      .map(esc)
      .join(',')
  )
  return [header.join(','), ...lines].join('\n')
}
