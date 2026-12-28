import { describe, it, expect } from 'vitest'
import { CRUCIBLE_QA_POOL, getQaContent, pickQaScenarioId, type CrucibleVariantKey } from '@/lib/crucible/variants'
import { scoreQaSubmission, qaTierPassed } from '@/lib/crucible/scoring'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CrucibleDesignMockup } from '@/components/crucible/CrucibleDesignMockup'
import { CRUCIBLE_TIER_ORDER } from '@/lib/crucible/scoring-types'

const VARIANTS: CrucibleVariantKey[] = ['CODE', 'MARKETING', 'DATA', 'DESIGN', 'BUSINESS']
const all = VARIANTS.flatMap((v) => CRUCIBLE_TIER_ORDER.flatMap((t) => CRUCIBLE_QA_POOL[v][t].map((s) => ({ v, t, s }))))

describe('QA scenario pool', () => {
  it('has at least three scenarios per track per tier', () => {
    for (const v of VARIANTS) for (const t of CRUCIBLE_TIER_ORDER) expect(CRUCIBLE_QA_POOL[v][t].length, `${v}/${t}`).toBeGreaterThanOrEqual(3)
  })

  it('every scenario has one defect, one herring, a track-matching key and its tier in the pool it sits in', () => {
    for (const { v, t, s } of all) {
      const opts = s.content.checklistOptions
      expect(opts.filter((o) => o.isDefect).length, s.id).toBe(1)
      expect(opts.filter((o) => o.isHerring).length, s.id).toBe(1)
      expect(opts.some((o) => o.isDefect && o.isHerring), s.id).toBe(false)
      expect(s.content.key, s.id).toBe(v)
      expect(s.tier, s.id).toBe(t)
      expect(s.content.lines.length > 0 || !!s.content.visualMockup, s.id).toBe(true)
    }
  })

  it('scenario ids and option ids are unique', () => {
    const ids = all.map(({ s }) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    const optionIds = all.flatMap(({ s }) => s.content.checklistOptions.map((o) => o.id))
    expect(new Set(optionIds).size).toBe(optionIds.length)
  })

  it('option ids never give the answer away', () => {
    for (const { s } of all) for (const o of s.content.checklistOptions) expect(/defect|herring|correct|answer/i.test(o.id), o.id).toBe(false)
  })

  it('scores each scenario by its own defect: catch + block passes, missing it fails', () => {
    for (const { v, t, s } of all) {
      const defect = s.content.checklistOptions.find((o) => o.isDefect)!
      expect(qaTierPassed(scoreQaSubmission(v, t, { selectedOptionIds: [defect.id], verdict: 'BLOCK' }, s.id)), s.id).toBe(true)
      expect(qaTierPassed(scoreQaSubmission(v, t, { selectedOptionIds: [], verdict: 'BLOCK' }, s.id)), s.id).toBe(false)
    }
  })

  it('an unknown or missing scenario id falls back to the tier original', () => {
    expect(getQaContent('CODE', 'MEDIUM', 'nope')).toBe(CRUCIBLE_QA_POOL.CODE.MEDIUM[0].content)
    expect(getQaContent('CODE', 'MEDIUM')).toBe(CRUCIBLE_QA_POOL.CODE.MEDIUM[0].content)
  })

  it('only the CODE track shows code', () => {
    const codeLike = /console\.log|await db\.|function \(|const \w+ = require|=>\s*{/
    for (const { v, s } of all) {
      if (v === 'CODE') continue
      for (const o of s.content.checklistOptions) expect(codeLike.test(o.label), `${s.id}: ${o.label}`).toBe(false)
    }
  })

  it('every design mockup id renders', () => {
    for (const { s } of all) {
      if (!s.content.visualMockup) continue
      expect(renderToStaticMarkup(createElement(CrucibleDesignMockup, { id: s.content.visualMockup })).length, s.id).toBeGreaterThan(100)
    }
  })

  it('pickQaScenarioId avoids excluded ids when it can', () => {
    const pool = CRUCIBLE_QA_POOL.DATA.EASY.map((s) => s.id)
    for (let i = 0; i < 20; i++) expect(pickQaScenarioId('DATA', 'EASY', pool.slice(1))).toBe(pool[0])
  })
})
