import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLEAN_SCENARIOS } from '@/lib/crucible/scenarios/clean'
import { CRUCIBLE_QA_POOL, getQaContent, isCleanContent, pickQaScenarioId } from '@/lib/crucible/variants'
import { combineCrucibleScores, qaTierPassed, scoreQaSubmission } from '@/lib/crucible/scoring'
import { buildTaskView } from '@/lib/crucible/task-view'

const TIERS = { qa: 'MEDIUM', prompt: 'MEDIUM', dataset: 'MEDIUM', results: 'MEDIUM', fluency: 'MEDIUM' } as const

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f)
    return statSync(p).isDirectory() ? filesUnder(p) : /\.tsx?$/.test(p) ? [p] : []
  })
}

describe('answer keys stay on the server', () => {
  // A browser component that imports a value from the scenario library ships every answer key to the browser.
  const SECRET = /from\s+['"]@\/lib\/crucible\/(variants|lesson-drills|task-view|scenarios\/(?!industry-list)[\w-]+)['"]/
  const roots = ['src/components/crucible', 'src/app/noexperience'].map((r) => path.join(process.cwd(), r))
  const clientFiles = roots.flatMap(filesUnder).filter((f) => /^\s*['"]use client['"]/.test(readFileSync(f, 'utf8')))

  it('finds the client components', () => {
    expect(clientFiles.length).toBeGreaterThan(0)
  })

  it('no client component imports a value from the scenario library', () => {
    const offenders: string[] = []
    for (const f of clientFiles) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/import\s+(type\s+)?[^;]*?from\s+['"][^'"]+['"]/g)) {
        if (!SECRET.test(m[0])) continue
        // `import type { … }` (or every name marked `type`) is erased at build time.
        const typeOnly = !!m[1] || /\{([^}]*)\}/.exec(m[0])?.[1].split(',').every((n) => !n.trim() || /^\s*type\s/.test(n))
        if (!typeOnly) offenders.push(`${path.relative(process.cwd(), f)}: ${m[0].replace(/\s+/g, ' ')}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('the task view carries no answers, rubrics or model answers', () => {
    for (const s of [null, CRUCIBLE_QA_POOL.CODE.MEDIUM[0].id, 'clean-code-medium-1']) {
      const view = buildTaskView({ variant: 'CODE', qaTier: 'MEDIUM', qaScenarioId: s, promptTier: 'MEDIUM', datasetTier: 'MEDIUM', datasetTaskId: null })
      const json = JSON.stringify(view)
      for (const key of ['isDefect', 'isHerring', 'fixExplanation', 'herringExplanation', 'gradingRubric', 'strongAnswer', 'mechanism']) {
        expect(json, `${s}: ${key}`).not.toContain(`"${key}"`)
      }
    }
  })
})

describe('clean scenarios: sometimes the right call is ship', () => {
  it('one per track at MEDIUM, with no defect and one herring', () => {
    expect(new Set(CLEAN_SCENARIOS.map((s) => s.variant)).size).toBe(5)
    for (const s of CLEAN_SCENARIOS) {
      expect(isCleanContent(s.content), s.id).toBe(true)
      expect(s.content.checklistOptions.filter((o) => o.isHerring).length, s.id).toBe(1)
      expect(getQaContent(s.variant, s.tier, s.id)).toBe(s.content)
    }
  })

  it('the pool itself stays defect-only, so the weekly rotation does not move', () => {
    for (const tiers of Object.values(CRUCIBLE_QA_POOL)) {
      for (const list of Object.values(tiers)) for (const s of list) expect(isCleanContent(s.content), s.id).toBe(false)
    }
  })

  it('can be served at MEDIUM', () => {
    const exclude = CRUCIBLE_QA_POOL.CODE.MEDIUM.map((s) => s.id)
    expect(pickQaScenarioId('CODE', 'MEDIUM', exclude)).toBe('clean-code-medium-1')
  })

  it('shipping it with nothing flagged passes; blocking it fails', () => {
    const id = 'clean-code-medium-1'
    const herring = getQaContent('CODE', 'MEDIUM', id).checklistOptions.find((o) => o.isHerring)!.id
    const ship = scoreQaSubmission('CODE', 'MEDIUM', { selectedOptionIds: ['clean_cod_m1_none'], verdict: 'SHIP' }, id)
    expect(ship.clean).toBe(true)
    expect(ship.defectDetection).toBe('exact')
    expect(qaTierPassed(ship)).toBe(true)
    const shipNoting = scoreQaSubmission('CODE', 'MEDIUM', { selectedOptionIds: [herring], verdict: 'SHIP' }, id)
    expect(qaTierPassed(shipNoting)).toBe(true)
    const block = scoreQaSubmission('CODE', 'MEDIUM', { selectedOptionIds: [herring], verdict: 'BLOCK' }, id)
    expect(qaTierPassed(block)).toBe(false)
    const invented = scoreQaSubmission('CODE', 'MEDIUM', { selectedOptionIds: ['clean_cod_m1_a'], verdict: 'SHIP' }, id)
    expect(invented.defectDetection).toBe('none')
  })
})

describe('the first take', () => {
  const scenario = CRUCIBLE_QA_POOL.CODE.MEDIUM[0]
  const defect = scenario.content.checklistOptions.find((o) => o.isDefect)!.id
  const sub = { selectedOptionIds: [defect], verdict: 'BLOCK' as const }

  it('splits the 60 defect points 40 + 20 when it was collected', () => {
    const named = scoreQaSubmission('CODE', 'MEDIUM', { ...sub, firstTakeMatch: true }, scenario.id)
    expect(named.defectPoints).toBe(40)
    expect(named.firstTakePoints).toBe(20)
    const missed = scoreQaSubmission('CODE', 'MEDIUM', { ...sub, firstTakeMatch: false }, scenario.id)
    expect(missed.defectPoints).toBe(40)
    expect(missed.firstTakePoints).toBe(0)
    expect(named.rawPoints - missed.rawPoints).toBe(20)
  })

  it('leaves older attempts scored as before', () => {
    const old = scoreQaSubmission('CODE', 'MEDIUM', sub, scenario.id)
    expect(old.defectPoints).toBe(60)
    expect(old.firstTakePoints).toBeNull()
    const named = scoreQaSubmission('CODE', 'MEDIUM', { ...sub, firstTakeMatch: true }, scenario.id)
    expect(named.rawPoints).toBe(old.rawPoints)
  })
})

describe('a part the AI could not grade is left out, not scored', () => {
  const scenario = CRUCIBLE_QA_POOL.CODE.MEDIUM[0]
  const defect = scenario.content.checklistOptions.find((o) => o.isDefect)!.id
  const qa = scoreQaSubmission('CODE', 'MEDIUM', { selectedOptionIds: [defect], verdict: 'BLOCK' }, scenario.id)

  it('the other parts share its weight', () => {
    const all = combineCrucibleScores(qa, 80, 80, 80, 80, null, TIERS)
    const missing = combineCrucibleScores(qa, 80, 80, 80, null, null, TIERS)
    expect(missing.breakdown.ungraded).toEqual(['fluency'])
    expect(missing.breakdown.fluencyPoints).toBeNull()
    // QA 100 (weight .35) and three parts at 80 (.15 each), over the .8 that was graded.
    expect(missing.score).toBe(Math.round((100 * 0.35 + 80 * 0.45) / 0.8))
    expect(all.score).toBe(Math.round(100 * 0.35 + 80 * 0.65))
    expect(all.breakdown.ungraded).toEqual([])
  })

  it('an outage never pulls the score toward 50 or 0', () => {
    const strong = combineCrucibleScores(qa, 95, 95, 95, 95, null, TIERS)
    const outage = combineCrucibleScores(qa, 95, null, null, 95, null, TIERS)
    expect(Math.abs(outage.score - strong.score)).toBeLessThanOrEqual(1)
  })
})
