import { describe, it, expect } from 'vitest'
import type { ProspectInput } from '@/lib/crm/org-prospect'
import { bandFor, dealTypeForPipeline, deadlineStage, readLeadScores, rollUp, type DealScore } from '@/lib/crm/lead-score/core'
import {
  NO_CONTACTS, partsFromBreakdown, scoreCollege, scoreEmployerHiring, scoreEmployerOutplacement, scoreGrant, scoreInvestment, scoreRfp,
  scoreWorkforce, type StandingFacts,
} from '@/lib/crm/lead-score/scorers'
import { leadScript, nextStepFor } from '@/lib/crm/lead-score/scripts'

const now = new Date('2026-12-22T12:00:00Z')
const days = (n: number) => new Date(now.getTime() + n * 86_400_000)
const standing: StandingFacts = { dealStatus: null, ownerGrade: 'UNGRADED', meetings: 0 }
const employer: ProspectInput = {
  layoff: { notices: 0, employees: null, daysSinceLatest: null, hiringAgain: false },
  openRoles: 0, seniorRoles: 0, candidatesApplied: 0, candidatesWhoWorkedHere: 0,
  contacts: 0, decisionMakers: 0, routesIn: 0, meetings: 0, daysSinceLastTouch: null,
  inTheNews: 0, leadQuality: 'UNGRADED', dealStatus: null, opportunities: 0,
}
const chamberParts = { parts: [
  { key: 'funding', label: 'Funding', points: 8.6, max: 15, note: '$1.8M revenue', known: true },
  { key: 'workforce', label: 'Workforce partner', points: 4, max: 8, note: 'Not known: its website did not load', known: false },
] }

describe('rollUp', () => {
  const s = (type: DealScore['type'], score: number): DealScore => ({ type, score, band: bandFor(score), parts: [], why: '', source: 't' })

  it('the best deal type wins and every type is kept, best first', () => {
    const r = rollUp([s('EMPLOYER_HIRING', 15), s('WORKFORCE', 67), s('RFP', 40)])
    expect(r.leadScore).toBe(67)
    expect(r.leadDealType).toBe('WORKFORCE')
    expect(r.leadScores.map((x) => x.type)).toEqual(['WORKFORCE', 'RFP', 'EMPLOYER_HIRING'])
  })

  it('keeps the best of several scores of one type (two bids: the better one)', () => {
    const r = rollUp([s('RFP', 30), s('RFP', 55)])
    expect(r.leadScores).toHaveLength(1)
    expect(r.leadScore).toBe(55)
  })

  it('no type means no score', () => {
    expect(rollUp([])).toEqual({ leadScore: null, leadDealType: null, leadScores: [] })
  })

  it('reads stored JSON back and drops junk', () => {
    expect(readLeadScores([{ type: 'GRANT', score: 50, parts: [] }, { type: 'NOPE', score: 1 }, null])).toHaveLength(1)
    expect(readLeadScores('x')).toEqual([])
  })
})

describe('bands', () => {
  it('reads hot, warm, cool and cold, and lost is always cold', () => {
    expect([bandFor(60), bandFor(40), bandFor(20), bandFor(19.9)]).toEqual(['hot', 'warm', 'cool', 'cold'])
    expect(bandFor(95, true)).toBe('cold')
  })
})

describe('pipeline deal types', () => {
  it('maps each pipeline to its deal type', () => {
    expect(dealTypeForPipeline('outplacement')).toBe('EMPLOYER_OUTPLACEMENT')
    expect(dealTypeForPipeline('grants', 'AI literacy fund')).toBe('GRANT')
    expect(dealTypeForPipeline('grants', 'RFP for One-Stop Operator')).toBe('RFP')
    expect(dealTypeForPipeline('fundraising', 'Seed', 'INVESTMENT_FIRM')).toBe('INVESTMENT')
    expect(dealTypeForPipeline('fundraising', 'Program', 'GRANT')).toBe('GRANT')
    expect(dealTypeForPipeline('job_seekers')).toBeNull()
  })
})

describe('deadlines: open, after the award (up to a year), then out', () => {
  it('classifies by days since the deadline', () => {
    expect(deadlineStage(days(10), now)).toBe('open')
    expect(deadlineStage(null, now)).toBe('open')
    expect(deadlineStage(days(-200), now)).toBe('after_award')
    expect(deadlineStage(days(-400), now)).toBe('expired')
  })
})

describe('workforce', () => {
  it('a chamber scores by its chamber lead score, not the employer rating', () => {
    const w = scoreWorkforce({ stored: [{ score: 66.9, parts: partsFromBreakdown(chamberParts), source: 'chamber lead score' }], initiative: null, text: 'Greater Seattle Chamber of Commerce', contacts: NO_CONTACTS, standing })
    expect(w.score).toBe(66.9)
    expect(w.band).toBe('hot')
    expect(w.source).toBe('chamber lead score')
    expect(w.parts[1].note).toBe('Not known: its website did not load')
    const e = scoreEmployerHiring(employer)
    expect(rollUp([e, w]).leadDealType).toBe('WORKFORCE')
  })

  it('the best stored score wins when a body is both a chamber and an EDO', () => {
    const w = scoreWorkforce({ stored: [
      { score: 70.8, parts: [], source: 'chamber lead score' }, { score: 71, parts: [], source: 'economic development fit score' },
    ], initiative: { score: 27.4, title: 'Live in Lou' }, text: 'One Louisville', contacts: NO_CONTACTS, standing })
    expect(w.score).toBe(71)
    expect(w.why).toContain('chamber lead score 71')
  })

  it('falls back to the template with mission fit when nothing is stored', () => {
    const w = scoreWorkforce({ stored: [], initiative: null, text: 'County workforce development board, rapid response', contacts: { ...NO_CONTACTS, named: 2, emailable: 1 }, standing })
    expect(w.source).toMatch(/template/)
    expect(w.score).toBeGreaterThan(40)
  })
})

describe('employer', () => {
  it('hiring leaves the layoff trigger out; outplacement uses it', () => {
    const p = { ...employer, layoff: { notices: 2, employees: 400, daysSinceLatest: 30, hiringAgain: false }, openRoles: 0 }
    expect(scoreEmployerHiring(p).parts.some((x) => x.label === 'Layoff trigger')).toBe(false)
    expect(scoreEmployerOutplacement(p, null).parts[0].label).toBe('Layoff trigger')
    expect(scoreEmployerOutplacement(p, null).score).toBeGreaterThan(scoreEmployerHiring(p).score)
  })

  it('takes the outplacement lead score when there is an open lead', () => {
    const o = scoreEmployerOutplacement(employer, { score: 72.5, why: 'right size', title: 'Acme — 300 roles' })
    expect(o.score).toBe(72.5)
    expect(o.source).toBe('outplacement lead score')
  })

  it('an owner grade of D reads cold whatever the signals', () => {
    expect(scoreEmployerHiring({ ...employer, openRoles: 40, contacts: 5, decisionMakers: 2, leadQuality: 'D' }).band).toBe('cold')
  })
})

describe('college', () => {
  it('reuses the college rank and caps at 100', () => {
    const c = scoreCollege({ score: 112, tier: 'A', parts: { fit: 27, size: 16, contacts: 0, interest: 0, relationship: 40, notes: ['P1 contact'] }, contacts: NO_CONTACTS, standing })
    expect(c.score).toBe(100)
    expect(c.parts.find((p) => p.label === 'Fit')?.note).toBe('P1 contact')
  })
})

describe('grant', () => {
  const base = { text: 'Foundation funding workforce reskilling for laid-off workers', eligibility: 'FOR_PROFIT_ELIGIBLE', amount: 250_000, subject: 'Future of Work Fund', contacts: { ...NO_CONTACTS, named: 1, emailable: 1 }, standing, now }

  it('an open deadline scores above the same grant after its award, which still scores', () => {
    const open = scoreGrant({ ...base, deadline: days(60) })
    const after = scoreGrant({ ...base, deadline: days(-90) })
    expect(open.score).toBeGreaterThan(after.score)
    expect(after.score).toBeGreaterThan(40)
    expect(after.stage).toBe('after_award')
    expect(after.parts.find((p) => p.label === 'Timing')?.note).toMatch(/after the award/)
  })

  it('nonprofit-only scores lower than open to us', () => {
    expect(scoreGrant({ ...base, deadline: days(60), eligibility: 'NONPROFIT_ONLY' }).score).toBeLessThan(scoreGrant({ ...base, deadline: days(60) }).score)
  })
})

describe('rfp', () => {
  const base = { title: 'RFP for dislocated worker career coaching services', listedOpen: true, bidContact: 'Pat Doe', contacts: NO_CONTACTS, standing, winner: null, now }

  it('an open related bid with time to respond scores well', () => {
    const r = scoreRfp({ ...base, deadline: days(30) })
    expect(r.score).toBeGreaterThan(55)
    expect(r.stage).toBe('open')
  })

  it('after the deadline it is an after-award target with the subcontract angle', () => {
    const r = scoreRfp({ ...base, deadline: days(-60) })
    expect(r.stage).toBe('after_award')
    expect(r.parts[0].note).toMatch(/winner|next cycle/)
    expect(r.score).toBeGreaterThan(0)
  })
})

describe('investment', () => {
  it('a seed fund with a matching thesis and a warm contact beats an unknown fund', () => {
    const good = scoreInvestment({ stageFocus: ['SEED'], checkMin: 250_000, checkMax: 1_000_000, thesis: 'future of work and AI', contacts: { ...NO_CONTACTS, named: 1, emailable: 1, warm: 1 }, standing })
    const bare = scoreInvestment({ stageFocus: [], checkMin: null, checkMax: null, thesis: '', contacts: NO_CONTACTS, standing })
    expect(good.score).toBeGreaterThan(80)
    expect(bare.score).toBeLessThan(40)
  })
})

describe('scripts', () => {
  const grant = scoreGrant({ text: 'workforce', eligibility: null, amount: null, deadline: days(-30), subject: 'Workforce Pathways RFP', contacts: NO_CONTACTS, standing, now })
  it('has a template for every deal type and the after-award case', () => {
    const rfp = scoreRfp({ title: 'One-Stop Operator RFP', listedOpen: false, deadline: days(-30), bidContact: null, contacts: NO_CONTACTS, standing, winner: null, now })
    expect(leadScript({ orgName: 'X Board', firstName: 'Sam', dataPoint: null, score: rfp }).body).toMatch(/^Hi Sam,\n\nCongrats on the award for One-Stop Operator RFP/)
    expect(leadScript({ orgName: 'Y Fund', firstName: null, dataPoint: null, score: grant }).body).toMatch(/next round/)
    for (const type of ['EMPLOYER_OUTPLACEMENT', 'EMPLOYER_HIRING', 'WORKFORCE', 'COLLEGE', 'GRANT', 'RFP', 'INVESTMENT'] as const) {
      const s = leadScript({ orgName: 'Org', firstName: null, dataPoint: 'It has 3 open roles', score: { type, score: 50, band: 'warm', parts: [], why: '', source: '' } })
      expect(s.body).toContain('I noticed it has 3 open roles')
      expect(s.subject.length).toBeGreaterThan(0)
    }
  })

  it('the next step asks for a contact first, and never treats an unverified address as emailable', () => {
    expect(nextStepFor(grant, { named: false, emailable: false })).toMatch(/^Find the program officer/)
    expect(nextStepFor(grant, { named: true, emailable: false })).toMatch(/no deliverable address/)
  })
})
