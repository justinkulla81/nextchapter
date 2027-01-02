import { describe, expect, it, vi } from 'vitest'
import { SKILL_TERMS } from '@/lib/companies/skills-extraction'
import { memberKeywordsOf } from '@/lib/applications/skill-snapshot-data'
import { matchAsks, skillsHash } from '@/lib/applications/skill-snapshot'
import { scoreSkills, type MatchCandidate, type MatchJob } from '@/lib/jobs/job-match'
import { jobSkillGap } from '@/lib/jobs/job-skill-gap'
import { skillTerms } from '@/lib/profile/skill-matrix'
import { gapWithAnswers } from '@/lib/skills/gap-answers'
import { trackRecordSkills, withTrackRecord, type TrackRecordAnswers } from '@/lib/skills/track-record-skills'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

const blank: TrackRecordAnswers = { pnlAccountability: null, budgetOwned: null, boardExposure: null }
const all = trackRecordSkills({ pnlAccountability: 'PNL', budgetOwned: 'OVER_100M', boardExposure: 'MEMBER_OF' })
const member = { resumeKeywords: ['Excel'], confirmedSkillsHave: [] as string[], certifications: [], skillLevels: {} as unknown, skillsToBuild: [] as string[] }

describe('trackRecordSkills', () => {
  it('reads only what the answers say', () => {
    expect(all).toEqual(['p&l ownership', 'budgeting', 'board reporting'])
    expect(trackRecordSkills({ ...blank, pnlAccountability: 'BUDGET' })).toEqual(['budgeting'])
    expect(trackRecordSkills({ ...blank, budgetOwned: 'UNDER_100K', pnlAccountability: 'NEITHER' })).toEqual(['budgeting'])
    expect(trackRecordSkills({ ...blank, boardExposure: 'PRESENTED_TO' })).toEqual(['board reporting'])
  })
  it('proves nothing from no answer or a "none"', () => {
    for (const t of [null, undefined, blank, { pnlAccountability: 'NEITHER', budgetOwned: 'NONE', boardExposure: 'NONE' } as const]) expect(trackRecordSkills(t)).toEqual([])
  })
  it('uses the exact words postings are read with', () => {
    for (const s of all) expect(SKILL_TERMS).toContain(s)
  })
})

describe('withTrackRecord', () => {
  const gapFor = (m: typeof member) => jobSkillGap({ title: 'COO', description: null, skills: ['p&l ownership', 'board reporting', 'sox'], memberKeywords: skillTerms(withTrackRecord(m, all)) })
  it('a job no longer counts what they have done as missing', () => {
    expect(gapFor(member).missing).toEqual(['sox'])
  })
  it('a skill they want to learn, or removed, stays missing', () => {
    expect(gapFor({ ...member, skillsToBuild: ['P&L ownership'] }).missing).toEqual(['p&l ownership', 'sox'])
    expect(gapFor({ ...member, skillLevels: { 'p&l ownership': { removed: true } } }).missing).toEqual(['p&l ownership', 'sox'])
  })
  it('applies on top of a gap stored before they answered', () => {
    const stored = { jobsConsidered: 9, jobsWithSkillData: 9, missing: [{ term: 'p&l ownership', jobs: 5 }, { term: 'sox', jobs: 2 }], have: [] }
    const r = gapWithAnswers(stored, withTrackRecord(member, all))
    expect(r.rows.map((x) => x.skill)).toEqual(['sox'])
    expect(r.have).toEqual([{ term: 'p&l ownership', jobs: 5 }])
  })
})

describe('individual jobs and applications', () => {
  it('a job\'s match and gaps no longer lists it', () => {
    const job = { title: 'COO', description: null, skills: ['p&l ownership', 'budgeting', 'sox'], aiSkillItems: null } as unknown as MatchJob
    const c = { ...member, yearsExperience: null, hasJD: false, hasMD: false, hasDO: false } as unknown as MatchCandidate & { skillsToBuild: string[] }
    expect(scoreSkills(c, job).missing).toEqual(['p&l ownership', 'budgeting', 'sox'])
    expect(scoreSkills(withTrackRecord(c, all), job).missing).toEqual(['sox'])
  })
  it('an application is matched again once they answer', () => {
    const before = memberKeywordsOf({ ...member, trackRecordResponse: null })
    const after = memberKeywordsOf({ ...member, trackRecordResponse: { ...blank, pnlAccountability: 'PNL' } })
    expect(skillsHash(after)).not.toBe(skillsHash(before))
    const asks = { skills: ['p&l ownership', 'sox'], tools: [], aiSkills: [] }
    expect(matchAsks(asks, before).missing).toContain('p&l ownership')
    expect(matchAsks(asks, after).missing).toEqual(['sox'])
  })
})
