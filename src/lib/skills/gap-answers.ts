// "Do you have this?" on Why hire me › Close the gaps. A missing skill is either one the member has and does not show, or one
// to learn, and only they can say which. Pure and client-safe; tests in src/test/skill-gap-answers.test.ts.

import { memberHasSkill, type AggregatedSkillGap } from '@/lib/jobs/job-skill-gap'
import { skillTerms, type SkillMatrixInput } from '@/lib/profile/skill-matrix'
import { applyClaim, claimOf, removeClaim, type ClaimKind, type ClaimState } from '@/lib/skills/claim'

/** The member's answer replaces any earlier one; null takes it back. */
export function answerGap(s: ClaimState, skill: string, answer: ClaimKind | null): ClaimState {
  const cleared = removeClaim(removeClaim(s, skill, 'have'), skill, 'build')
  return answer ? applyClaim(cleared, skill, answer) : cleared
}

export interface GapRow {
  skill: string
  employers: number
  /** "build" when they already said they want to learn it. */
  answer: ClaimKind | null
}

/**
 * The stored gap (held for hours) with the member's answers since then applied: a skill they now have moves to what they
 * bring, and one they are learning keeps its place, marked.
 */
export function gapWithAnswers(gap: AggregatedSkillGap, member: SkillMatrixInput & { skillsToBuild: string[] }): { rows: GapRow[]; have: AggregatedSkillGap['have'] } {
  const terms = skillTerms(member)
  const nowHave = gap.missing.filter((m) => memberHasSkill(m.term, terms))
  return {
    rows: gap.missing
      .filter((m) => !nowHave.includes(m))
      .map((m) => ({ skill: m.term, employers: m.jobs, answer: claimOf({ have: [], build: member.skillsToBuild }, m.term) })),
    have: [...gap.have, ...nowHave].sort((a, b) => b.jobs - a.jobs || a.term.localeCompare(b.term)),
  }
}
