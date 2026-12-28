import { describe, expect, it } from 'vitest'
import { CRUCIBLE_INDUSTRIES, INDUSTRY_SCENARIOS, industryScenarios } from '@/lib/crucible/scenarios/industries'
import { CRUCIBLE_DATASET_TASK, CRUCIBLE_QA_POOL, NC_LAYOFFS_DATASET, NC_LAYOFFS_DATASET_ID, allQaScenarios, getDatasetTask, getQaContent, pickQaScenarioId } from '@/lib/crucible/variants'
import { qaTierPassed, scoreQaSubmission } from '@/lib/crucible/scoring'
import { judgeLibrary, leaked, type ScenarioCounts } from '@/lib/crucible/library-rules'
import { weeklyChallenge } from '@/lib/crucible/weekly'

describe('industry scenarios', () => {
  it('cover every industry on the warm-up and standard levels', () => {
    for (const i of CRUCIBLE_INDUSTRIES) {
      expect(industryScenarios(i.key, 'EASY').length, i.key).toBeGreaterThan(0)
      expect(industryScenarios(i.key, 'MEDIUM').length, i.key).toBeGreaterThan(0)
    }
  })

  it('each has one defect, one herring, a none option, neutral ids, and no code', () => {
    for (const s of INDUSTRY_SCENARIOS) {
      const o = s.content.checklistOptions
      expect(o.filter((x) => x.isDefect).length, s.id).toBe(1)
      expect(o.filter((x) => x.isHerring).length, s.id).toBe(1)
      expect(o.some((x) => x.id.endsWith('_none')), s.id).toBe(true)
      for (const x of o) expect(/defect|herring|correct|answer/i.test(x.id), x.id).toBe(false)
      expect(s.content.lines.length).toBeGreaterThan(3)
    }
  })

  it('ids are unique across the whole library', () => {
    const all = allQaScenarios()
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length)
    const opts = all.flatMap((s) => s.content.checklistOptions.map((o) => o.id))
    expect(new Set(opts).size).toBe(opts.length)
  })

  it('scores on any track: catch + block passes, missing it fails', () => {
    for (const s of INDUSTRY_SCENARIOS) {
      const defect = s.content.checklistOptions.find((o) => o.isDefect)!
      for (const v of ['CODE', 'DESIGN', 'BUSINESS'] as const) {
        expect(getQaContent(v, s.tier, s.id)).toBe(s.content)
        expect(qaTierPassed(scoreQaSubmission(v, s.tier, { selectedOptionIds: [defect.id], verdict: 'BLOCK' }, s.id)), s.id).toBe(true)
        expect(qaTierPassed(scoreQaSubmission(v, s.tier, { selectedOptionIds: [], verdict: 'BLOCK' }, s.id)), s.id).toBe(false)
      }
    }
  })

  it('picks the industry on its levels and the track pool on hard mode', () => {
    const easy = pickQaScenarioId('MARKETING', 'EASY', [], 'energy')
    expect(industryScenarios('energy', 'EASY').map((s) => s.id)).toContain(easy)
    expect(CRUCIBLE_QA_POOL.MARKETING.HARD.map((s) => s.id)).toContain(pickQaScenarioId('MARKETING', 'HARD', [], 'energy'))
    expect(CRUCIBLE_QA_POOL.DATA.EASY.map((s) => s.id)).toContain(pickQaScenarioId('DATA', 'EASY', [], 'not-an-industry'))
    // A retired (excluded) industry scenario falls back to the track pool.
    const ids = industryScenarios('hr', 'EASY').map((s) => s.id)
    expect(CRUCIBLE_QA_POOL.DATA.EASY.map((s) => s.id)).toContain(pickQaScenarioId('DATA', 'EASY', ids, 'hr'))
  })

  it('leaves the weekly rotation alone', () => {
    const w = weeklyChallenge(new Date('2026-12-21T12:00:00Z'))
    expect(INDUSTRY_SCENARIOS.map((s) => s.id)).not.toContain(w.scenario.id)
  })
})

describe('real-data dataset', () => {
  it('is served only on the standard level for sessions that got it', () => {
    expect(getDatasetTask('MEDIUM', NC_LAYOFFS_DATASET_ID)).toBe(NC_LAYOFFS_DATASET)
    expect(getDatasetTask('MEDIUM', null)).toBe(CRUCIBLE_DATASET_TASK.MEDIUM)
    expect(getDatasetTask('EASY', NC_LAYOFFS_DATASET_ID)).toBe(CRUCIBLE_DATASET_TASK.EASY)
  })

  it('has the figures the rubric relies on', () => {
    const info = NC_LAYOFFS_DATASET.rows.find((r) => String(r[0]).startsWith('Information'))!
    const mfg = NC_LAYOFFS_DATASET.rows.find((r) => r[0] === 'Manufacturing')!
    expect(Number(mfg[1])).toBeGreaterThan(Number(info[1]) * 2)
    expect(NC_LAYOFFS_DATASET.gradingRubric).toContain('359')
    expect(NC_LAYOFFS_DATASET.gradingRubric).toContain('50,000')
  })
})

describe('scenario library rules', () => {
  const c = (o: Partial<ScenarioCounts>): ScenarioCounts => ({ scenarioId: 's1', pool: 'BUSINESS:EASY', answers: 100, solved: 50, recentAnswers: 40, recentSolved: 38, ...o })

  it('flags a jump in solve rate as a leak, with enough answers', () => {
    expect(leaked(c({}))).toBe(true)
    expect(leaked(c({ recentAnswers: 10, recentSolved: 10 }))).toBe(false)
    expect(leaked(c({ solved: 85, recentSolved: 38 }))).toBe(false)
  })

  it('never empties a pool below two', () => {
    const live = new Map([['BUSINESS:EASY', ['s1', 's2', 's3']]])
    const v = judgeLibrary([c({ scenarioId: 's1' }), c({ scenarioId: 's2' })], live, new Set())
    expect(v.filter((x) => x.retire).map((x) => x.scenarioId)).toEqual(['s1'])
  })

  it('retires industry scenarios freely (their level falls back to the track pool)', () => {
    const v = judgeLibrary([c({ scenarioId: 'ind-x', pool: null })], new Map(), new Set())
    expect(v[0].retire).toBe(true)
    expect(v[0].reason).toMatch(/jumped/)
  })
})
