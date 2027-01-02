import { describe, expect, it } from 'vitest'
import { AI_SKILL_ITEMS, aiSkillGap } from '@/lib/skills/ai-skills'
import { skillTerms } from '@/lib/profile/skill-matrix'
import { answerGap, gapWithAnswers } from '@/lib/skills/gap-answers'

const none = { have: [], build: [], levels: {} }
const gap = {
  jobsConsidered: 20,
  jobsWithSkillData: 14,
  missing: [
    { term: 'p&l ownership', jobs: 9 },
    { term: 'sql', jobs: 6 },
  ],
  have: [{ term: 'budgeting', jobs: 7 }],
}
const member = { resumeKeywords: ['Budgeting'], confirmedSkillsHave: [] as string[], certifications: [], skillLevels: {}, skillsToBuild: [] as string[] }

describe('answerGap', () => {
  it('puts a skill on one list at a time, and takes it back', () => {
    const build = answerGap(none, 'sql', 'build')
    expect(build).toMatchObject({ have: [], build: ['sql'] })
    const have = answerGap(build, 'SQL', 'have')
    expect(have).toMatchObject({ have: ['SQL'], build: [] })
    expect(answerGap(have, 'sql', 'build')).toMatchObject({ have: [], build: ['sql'] })
    expect(answerGap(have, 'sql', null)).toMatchObject({ have: [], build: [] })
  })
  it('restores a skill they had removed and leaves the others alone', () => {
    const s = { have: ['Excel'], build: ['Python'], levels: { sql: { removed: true } } }
    expect(answerGap(s, 'sql', 'have')).toEqual({ have: ['Excel', 'sql'], build: ['Python'], levels: {} })
  })
})

describe('gapWithAnswers', () => {
  it('leaves an unanswered gap as it is', () => {
    expect(gapWithAnswers(gap, member)).toEqual({
      rows: [
        { skill: 'p&l ownership', employers: 9, answer: null },
        { skill: 'sql', employers: 6, answer: null },
      ],
      have: gap.have,
    })
  })
  it('moves a skill they say they have out of the stored gap', () => {
    const r = gapWithAnswers(gap, { ...member, confirmedSkillsHave: ['p&l ownership'] })
    expect(r.rows.map((x) => x.skill)).toEqual(['sql'])
    expect(r.have.map((x) => x.term)).toEqual(['p&l ownership', 'budgeting'])
  })
  it('keeps a skill they are learning, marked', () => {
    expect(gapWithAnswers(gap, { ...member, skillsToBuild: ['SQL'] }).rows[1]).toEqual({ skill: 'sql', employers: 6, answer: 'build' })
  })
  it('a claimed AI skill stops counting as missing when the gap is next worked out', () => {
    for (const { id, label } of AI_SKILL_ITEMS) {
      const claimed = { ...member, confirmedSkillsHave: [label] }
      expect(aiSkillGap([id], skillTerms(claimed)).have, id).toEqual([label])
      expect(gapWithAnswers({ ...gap, missing: [{ term: label, jobs: 3 }] }, claimed).rows, id).toEqual([])
    }
  })
})
