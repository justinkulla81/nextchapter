import { describe, expect, it } from 'vitest'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { candidateRank, notABid, orderCandidates, runQueue } from '@/lib/bid-evaluator/queue'
import { fromWire, wireProfileSchema } from '@/lib/bid-evaluator/profile'

type K = 'FEDERAL' | 'BOARD_BID' | 'CRM_GRANT'
const c = (sourceKind: K, title: string, url: string, due: string | null) => ({ sourceKind, title, url, dueAt: due ? new Date(due) : null })

describe('bid evaluator queue order', () => {
  const rebid = c('CRM_GRANT', 'Possible re-bid: National Experienced Workforce Solutions (NEW Solutions)', 'https://www.example.org/award/1', '2026-12-29')
  const award = c('CRM_GRANT', 'Possible re-bid: NEW Solutions', 'https://www.usaspending.gov/award/ASST_NON_P22AC01844_014', '2026-12-28')
  const taxCredit = c('CRM_GRANT', 'Missouri Technology Corporation — Missouri Angel Investment Tax Credit (MAITC)', 'https://www.missouritechnology.com/maitc/', '2027-01-01')
  const grant = c('CRM_GRANT', 'Nebraska Department of Labor — Workforce Development Grant Program', 'https://dol.nebraska.gov/x', '2027-01-02')
  const board = c('BOARD_BID', 'RFP: WIOA dislocated worker training', 'https://board.example.org/rfp.pdf', '2027-02-01')
  const fed = c('FEDERAL', 'Reemployment grant', 'https://www.grants.gov/x', '2027-01-15')
  const fedNoDate = c('FEDERAL', 'Rolling notice', 'https://sam.gov/x', null)

  it('puts board bids and federal notices first, soonest due first, and re-bid guesses last', () => {
    const out = orderCandidates([rebid, grant, board, fedNoDate, fed])
    expect(out.map((x) => x.title)).toEqual([fed.title, board.title, fedNoDate.title, grant.title, rebid.title])
  })

  it('drops CRM deals that are not bids', () => {
    expect(notABid(award)).toMatch(/usaspending/)
    expect(notABid(taxCredit)).toMatch(/tax credit/)
    expect(notABid(grant)).toBeNull()
    expect(notABid({ ...board, title: 'Tax credit outreach RFP' })).toBeNull() // only CRM deals are judged
    expect(orderCandidates([award, taxCredit, grant])).toEqual([grant])
    expect(candidateRank(rebid)).toBe(2)
  })
})

describe('bid evaluator run', () => {
  const limits = { budget: 10, maxAttempts: 30, maxFailures: 3, maxMs: 600_000 }

  it('does not spend the daily budget on unreadable pages', async () => {
    const queue = Array.from({ length: 20 }, (_, i) => i)
    const t = await runQueue(queue, limits, async (i) => ({ verdict: i < 6 ? 'UNREAD' : 'GO' }))
    expect(t).toMatchObject({ unread: 6, evaluated: 10, failed: 0, attempted: 16 })
  })

  it('stops after a few errors and does not count them as evaluations', async () => {
    let calls = 0
    const t = await runQueue([1, 2, 3, 4, 5, 6], limits, async () => { calls++; throw new Error('400 schema') })
    expect(t).toMatchObject({ evaluated: 0, failed: 3 })
    expect(calls).toBe(3)
  })

  it('caps page fetches in a run when nothing can be read', async () => {
    const t = await runQueue(Array.from({ length: 100 }, (_, i) => i), limits, async () => ({ verdict: 'UNREAD' }))
    expect(t.attempted).toBe(30)
    expect(t.evaluated).toBe(0)
  })

  it('does nothing when the day is spent', async () => {
    const t = await runQueue([1, 2], { ...limits, budget: 0 }, async () => ({ verdict: 'GO' }))
    expect(t.attempted).toBe(0)
  })
})

describe('bid evaluator model schema', () => {
  it('stays under the API limit of 16 nullable or union fields', () => {
    const s = JSON.stringify(zodOutputFormat(wireProfileSchema).schema)
    const unions = (s.match(/"anyOf"/g) ?? []).length + (s.match(/"type":\[/g) ?? []).length
    expect(unions).toBeLessThanOrEqual(16)
  })

  it('turns empty text back into null and keeps required text', () => {
    const wire = {
      isSolicitation: true, kind: 'RFP', status: 'OPEN', title: 'T', issuer: '', state: 'KY', summary: '',
      dates: { due: '2027-01-15', dueText: '', questionsDue: '', preBidConference: '', rolling: false },
      submission: { method: '', format: '', pageLimit: '' },
      whoCanApply: { applicantTypes: [], forProfitAllowed: 'YES', collegesOnly: false, individualsOnly: false, quote: '' },
      trainingList: { required: 'NO', listName: '', howToGetOn: '', quote: '' },
      subcontracting: { allowed: 'YES', limit: '', expectedPrimes: [], quote: '' },
      place: { inStateRequired: false, registrationRequired: '', inStatePreference: false, regionalKnowledgeScored: false, onSiteRequired: false, remoteAllowed: 'YES', quote: '' },
      serviceLines: { training: { eligible: 'YES', why: '' }, software: { eligible: 'NO', why: '' }, coaching: { eligible: 'UNCLEAR', why: '' } },
      trainees: { who: '', includesProfessionals: 'YES', youthOnly: false, count: '' },
      trainingSubject: '',
      results: { measures: [], payTiedToResults: false },
      requirements: { yearsInBusinessMin: null, pastPerformanceRequired: '', soc2: 'NOT_MENTIONED', securityOther: '', accessibility: '', insurance: [], certificationsRequired: [], bonusCertifications: [], samUeiRequired: false, auditRequired: false, matchRequired: '', otherKnockouts: [], quote: '' },
      money: { contractType: '', ceilingUsd: 50000, term: '', paidAfterSpending: false, rateCaps: '', quote: '' },
      incumbentsOrPastWinners: [], scoring: [{ criterion: 'Approach', points: null }], minimumScore: '',
      responseComponents: [{ name: 'Narrative', type: 'NARRATIVE', pageLimit: '', required: true }],
      contact: { name: 'Pat Doe', email: '', phone: '' },
    }
    expect(wireProfileSchema.safeParse(wire).success).toBe(true)
    const p = fromWire(wire)
    expect(p.issuer).toBeNull()
    expect(p.state).toBe('KY')
    expect(p.summary).toBe('')
    expect(p.whoCanApply.quote).toBeNull()
    expect(p.responseComponents[0].pageLimit).toBeNull()
    expect(p.contact).toEqual({ name: 'Pat Doe', email: null, phone: null })
    expect(p.money.ceilingUsd).toBe(50000)
  })
})
