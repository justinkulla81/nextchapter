// What a member's Track Record answers already prove, in the words job postings are read with (SKILL_TERMS), so a skill gap never
// lists something they told us they have done. Only answers that say it outright count: a big team does not prove "team building".
// Pure; tests in src/test/track-record-skills.test.ts.

import type { TrackRecordBoardExposure, TrackRecordDollarBand, TrackRecordPnlAccountability } from '@prisma/client'
import { skillKey, type SkillMatrixInput } from '@/lib/profile/skill-matrix'

export const TRACK_RECORD_SKILL_SELECT = { pnlAccountability: true, budgetOwned: true, boardExposure: true } as const

export interface TrackRecordAnswers {
  pnlAccountability: TrackRecordPnlAccountability | null
  budgetOwned: TrackRecordDollarBand | null
  boardExposure: TrackRecordBoardExposure | null
}

export function trackRecordSkills(t: TrackRecordAnswers | null | undefined): string[] {
  if (!t) return []
  const pnl = t.pnlAccountability === 'PNL'
  const budget = pnl || t.pnlAccountability === 'BUDGET' || (t.budgetOwned !== null && t.budgetOwned !== 'NONE')
  const board = t.boardExposure === 'PRESENTED_TO' || t.boardExposure === 'MEMBER_OF'
  return [...(pnl ? ['p&l ownership'] : []), ...(budget ? ['budgeting'] : []), ...(board ? ['board reporting'] : [])]
}

/**
 * The member's skills with those added. What they said about the skill itself wins: one they want to learn is left out here,
 * and one they removed from their skills is left out by the skills matrix.
 */
export function withTrackRecord<T extends SkillMatrixInput & { skillsToBuild: string[] }>(member: T, proven: string[]): T {
  const learning = new Set(member.skillsToBuild.map(skillKey))
  const add = proven.filter((s) => !learning.has(s))
  return add.length ? { ...member, confirmedSkillsHave: [...(member.confirmedSkillsHave ?? []), ...add] } : member
}
