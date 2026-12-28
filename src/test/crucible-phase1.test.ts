import { describe, it, expect } from 'vitest'
import { isoWeekKey, weeklyChallenge } from '@/lib/crucible/weekly'
import { buildSkillProfile, type CrucibleSkillInput } from '@/lib/crucible/skill-profile'
import { MECHANISM_LESSON, NUMBER_TRAPS } from '@/lib/crucible/lesson-content'
import { lessonDrills } from '@/lib/crucible/lesson-drills'
import { linkedInAddUrl, proofUrl, BADGE_MIN_SCORE } from '@/lib/crucible/proof'
import { CRUCIBLE_QA_POOL, CRUCIBLE_DATASET_TASK, CRUCIBLE_PROMPT_TASK, CRUCIBLE_RESULTS_TASK, CRUCIBLE_FLUENCY_TASK } from '@/lib/crucible/variants'
import { oneClickUrl } from '@/lib/email/list-unsubscribe'

const base: CrucibleSkillInput = {
  qaTier: 'EASY', qaCaughtDefect: false, qaOverblocked: false, qaReason: null, resultsScore: null, promptScore: null,
  promptTier: 'EASY', datasetScore: null, datasetTier: 'EASY', fluencyScore: null, aiTools: null, aiChatCount: 0,
  clarity: null, finishedAllTasks: false, lessonCompleted: false, weeklyDone: 0,
}

describe('weekly challenge', () => {
  it('uses ISO week keys', () => {
    expect(isoWeekKey(new Date(Date.UTC(2026, 11, 21)))).toBe('2026-W52')
    expect(isoWeekKey(new Date(Date.UTC(2027, 0, 1)))).toBe('2026-W53')
    expect(isoWeekKey(new Date(Date.UTC(2026, 0, 5)))).toBe('2026-W02')
  })
  it('is the same all week, changes next week, and rotates tracks', () => {
    const mon = weeklyChallenge(new Date(Date.UTC(2026, 11, 21, 1)))
    const sun = weeklyChallenge(new Date(Date.UTC(2026, 11, 27, 22)))
    const next = weeklyChallenge(new Date(Date.UTC(2026, 11, 28, 1)))
    expect(sun.scenario.id).toBe(mon.scenario.id)
    expect(next.scenario.id).not.toBe(mon.scenario.id)
    expect(next.variant).not.toBe(mon.variant)
  })
  it('only uses standard and hard scenarios from the pool', () => {
    for (let w = 0; w < 60; w++) {
      const c = weeklyChallenge(new Date(Date.UTC(2026, 0, 5) + w * 7 * 86400000))
      expect(['MEDIUM', 'HARD']).toContain(c.scenario.tier)
      expect(CRUCIBLE_QA_POOL[c.variant][c.scenario.tier].some((s) => s.id === c.scenario.id)).toBe(true)
    }
  })
})

describe('skill profile', () => {
  it('every level is 0-100 or not measured, and every skill has evidence and a basis', () => {
    for (const input of [base, { ...base, qaCaughtDefect: true, qaTier: 'HARD' as const, resultsScore: 90, promptScore: 80, fluencyScore: 70, clarity: { prompt: 60 }, finishedAllTasks: true, weeklyDone: 9, lessonCompleted: true, qaReason: 'x' }]) {
      for (const s of buildSkillProfile(input)) {
        if (s.level != null) expect(s.level >= 0 && s.level <= 100, s.key).toBe(true)
        expect(s.evidence.length, s.key).toBeGreaterThan(0)
        expect(s.basis.length).toBeGreaterThan(0)
      }
    }
  })
  it('says not measured instead of inventing a number', () => {
    const comm = buildSkillProfile(base).find((s) => s.key === 'communication')!
    expect(comm.level).toBeNull()
  })
  it('lists follow-through as what they did, never as a number', () => {
    const w = buildSkillProfile({ ...base, finishedAllTasks: true, qaTier: 'MEDIUM', promptTier: 'HARD', qaReason: 'why', lessonCompleted: true, weeklyDone: 1 }).find((s) => s.key === 'workEthic')!
    expect(w.label).toBe('Follow-through')
    expect(w.level).toBeNull()
    expect(w.record).toBe(true)
    expect(w.evidence).toEqual(['Finished all five tasks.', 'Took on 3 harder versions after doing well.', 'Wrote the optional explanation.', 'Completed the lesson.', 'Answered 1 weekly challenge.'])
  })
})

describe('lesson', () => {
  it('drills come from two other non-code tracks, never the candidate\'s own', () => {
    for (const v of ['CODE', 'MARKETING', 'DATA', 'DESIGN', 'BUSINESS'] as const) {
      for (const id of ['a', 'session123', 'zzzz']) {
        const d = lessonDrills(v, id)
        expect(d).toHaveLength(2)
        expect(d[0].variant).not.toBe(d[1].variant)
        for (const x of d) {
          expect(x.variant).not.toBe(v)
          expect(x.variant).not.toBe('CODE')
        }
      }
    }
  })
  it('has a lesson for every defect mechanism used and valid number traps', () => {
    for (const v of Object.values(CRUCIBLE_QA_POOL)) for (const t of Object.values(v)) for (const s of t) {
      const m = s.content.checklistOptions.find((o) => o.isDefect)!.mechanism
      expect(MECHANISM_LESSON[m], s.id).toBeTruthy()
    }
    for (const t of NUMBER_TRAPS) expect(t.answer < t.options.length).toBe(true)
  })
  it('every task has candidate-facing strong-answer notes', () => {
    for (const c of [...Object.values(CRUCIBLE_PROMPT_TASK), ...Object.values(CRUCIBLE_DATASET_TASK), CRUCIBLE_RESULTS_TASK, CRUCIBLE_FLUENCY_TASK]) {
      expect(c.strongAnswer.length).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('proof and badge links', () => {
  it('builds a LinkedIn add-to-profile link pointing at the proof page', () => {
    const url = new URL(linkedInAddUrl({ variant: 'DATA', slug: 'abc123', issuedAt: new Date(Date.UTC(2026, 11, 21)) }))
    expect(url.hostname).toBe('www.linkedin.com')
    expect(url.searchParams.get('certUrl')).toBe(proofUrl('abc123'))
    expect(url.searchParams.get('issueMonth')).toBe('12')
    expect(BADGE_MIN_SCORE).toBe(75)
  })
  it('the weekly unsubscribe link takes one-click POSTs', () => {
    expect(oneClickUrl('https://launchyournextchapter.com/api/unsubscribe/nen-weekly/abc.def')).not.toBeNull()
  })
})
