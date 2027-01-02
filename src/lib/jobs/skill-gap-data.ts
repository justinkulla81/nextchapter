import 'server-only'
import { skillTerms } from '@/lib/profile/skill-matrix'
import { prisma } from '@/lib/prisma'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { boardHeld, loadBoardShortlist } from '@/lib/jobs/board-shortlist'
import { quickSource } from '@/lib/jobs/board-quick'
import { firstBoard } from '@/lib/jobs/first-board'
import { DataTimeoutError } from '@/lib/perf/timed'
import { computeBoardListingFitBucket } from '@/lib/jobs/job-fit-bucket'
import { FIT_BUCKET_SORT_RANK } from '@/lib/jobs/fit-bucket-types'
import { isDossierUnlocked } from '@/lib/scoring/dossier-unlock'
import { aggregateSkillGaps, jobSkillGap, skillGapByKind, type AggregatedSkillGap, type JobSkillGap, type SkillGapByKind } from '@/lib/jobs/job-skill-gap'
import { TRACK_RECORD_SKILL_SELECT, trackRecordSkills, withTrackRecord } from '@/lib/skills/track-record-skills'
import { isAiSkillLabel } from '@/lib/jobs/ai-view'

// The skills matrix (resume, confirmed skills, certifications, minus removed).
export function memberSkillKeywords(profile: { resumeKeywords: string[]; confirmedSkillsHave: string[]; certifications?: string[]; skillLevels?: unknown }): string[] {
  return skillTerms(profile)
}

const BEST_FIT_JOBS = 60
/** How long the whole board may take when the short read found no job that fits. */
const BOARD_WAIT_MS = 15_000

type BestFitGaps = { jobs: { companyKey: string; gap: JobSkillGap }[] }

/**
 * Per-job skill gaps across the member's best-fit open jobs (strong and good fits: a gap
 * against jobs the member would never be shortlisted for is noise, not a skill to build).
 * Null when none fit.
 *
 * A server that does not hold the board picks them from the member's field, level and places in the last few weeks (board-quick.ts), not
 * from every job: these are the best 60 to learn from, not a total. `wholeBoard`: always from every job, for a cron that compares weeks.
 */
async function loadBestFitGaps(candidateId: string, opts: { wholeBoard?: boolean } = {}): Promise<BestFitGaps | null> {
  const [profile, unlock] = await Promise.all([
    prisma.candidateProfile.findUniqueOrThrow({ where: { id: candidateId }, include: { trackRecordResponse: { select: TRACK_RECORD_SKILL_SELECT } } }),
    isDossierUnlocked(candidateId),
  ])
  const bestFits = async (rowsFrom?: Parameters<typeof loadBoardShortlist>[0]['rowsFrom']) => {
    const { open } = await loadBoardShortlist({ candidate: profile, isCandidatePlus: unlock.unlocked, size: BEST_FIT_JOBS, includeMidLevel: true, includeEarlyCareer: true, rowsFrom })
    return open.filter((p) => FIT_BUCKET_SORT_RANK[computeBoardListingFitBucket(profile, p)] <= 1)
  }
  const fits = opts.wholeBoard
    ? await bestFits()
    : await firstBoard({
        held: boardHeld(),
        full: () => bestFits(),
        quick: async () => {
          const found = await bestFits(quickSource({ candidate: profile, search: null, functionLabel: null, postedWithinHours: null, ai: false, signals: false, industry: null }).rowsFrom)
          return found.length > 0 ? found : null
        },
        late: () => new DataTimeoutError('skillGap', BOARD_WAIT_MS),
        waits: { full: BOARD_WAIT_MS },
      })
  if (fits.length === 0) return null
  // What their Track Record proves (P&L, budget, board) is not a gap.
  const keywords = memberSkillKeywords(withTrackRecord(profile, trackRecordSkills(profile.trackRecordResponse)))
  return {
    jobs: fits.map((p) => {
      const key = normalizeOrgName(p.companyName)
      return {
        companyKey: key || p.id,
        gap: jobSkillGap({
          title: p.title,
          description: p.description,
          skills: p.skills,
          aiSkillItems: p.aiSkillItems,
          memberKeywords: keywords,
        }),
      }
    }),
  }
}

/**
 * The member's skills gap across their best-fit open jobs: which skills those jobs ask
 * for that the member doesn't show. Null if it can't be computed — a report must never
 * fail because this did.
 */
export async function loadMemberSkillGap(candidateId: string): Promise<AggregatedSkillGap | null> {
  try {
    const fits = await loadBestFitGaps(candidateId)
    return fits ? aggregateSkillGaps(fits.jobs) : null
  } catch (error) {
    console.error('Could not compute skills gap for candidate', candidateId, error)
    return null
  }
}

/**
 * The same best-fit jobs, by skill with AI skills (the 24 items, ai-skills.ts) marked, for the
 * Learning page's AI skills / Other skills / All section. Null if it can't be computed — the
 * Learning page must never fail because this did.
 */
export async function loadMemberSkillGapByKind(candidateId: string, opts: { wholeBoard?: boolean } = {}): Promise<SkillGapByKind | null> {
  try {
    const fits = await loadBestFitGaps(candidateId, opts)
    return fits ? skillGapByKind(fits.jobs, isAiSkillLabel) : null
  } catch (error) {
    console.error('Could not compute skills gap by kind for candidate', candidateId, error)
    return null
  }
}
