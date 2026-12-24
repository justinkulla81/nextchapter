import { beforeAll, describe, expect, it } from 'vitest'
import {
  ASK_AFTER_MS, MAX_ASK_LINES, askAnswerOf, cleanHireMonth, countsAsEmployerView, distinctViewers, hireCheckQuestion, mergeApplyLines,
  pickAsks, profileViewsLine, shouldAsk, splitHireReports, whoKey, type AskRow,
} from './apply-confirm'
import { makeToken, readToken } from './apply-confirm-tokens'
import { KY_TALENT_GRANT } from '@/lib/workforce/grant-config'
import { applicationsCounted, buildGrantProgram, emptyGrantInput } from '@/lib/workforce/grant-program'
import { grantPeriod } from '@/lib/workforce/grant-config'
import { REGIONS } from './regions'

const now = new Date('2027-03-10T12:00:00Z')
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000)
const row = (over: Partial<AskRow> = {}): AskRow => ({ id: 'a1', postingId: 'p1', title: 'Process Engineer', companyName: 'Acme', lastClickedAt: ago(24), askedAt: null, answer: null, ...over })

beforeAll(() => {
  process.env.LINK_SIGNING_SECRET = process.env.LINK_SIGNING_SECRET || 'test-secret'
})

describe('who clicked', () => {
  it('keys a member or a subscriber, never an anonymous click', () => {
    expect(whoKey({ candidateId: 'c1' })).toBe('c:c1')
    expect(whoKey({ leadId: 'l1' })).toBe('l:l1')
    expect(whoKey({})).toBeNull()
  })
})

describe('ask once per job', () => {
  it('asks about a click in the last 14 days, not one just made', () => {
    expect(shouldAsk(row(), now)).toBe(true)
    expect(shouldAsk(row({ lastClickedAt: new Date(now.getTime() - ASK_AFTER_MS + 1000) }), now)).toBe(false)
    expect(shouldAsk(row({ lastClickedAt: ago(15 * 24) }), now)).toBe(false)
  })
  it('never asks again once asked, or once answered', () => {
    expect(shouldAsk(row({ askedAt: ago(1) }), now)).toBe(false)
    expect(shouldAsk(row({ answer: 'yes' }), now)).toBe(false)
    expect(shouldAsk(row({ answer: 'no' }), now)).toBe(false)
  })
  it('takes at most three jobs, newest first, one line per job, skipping jobs answered elsewhere', () => {
    const rows = [1, 2, 3, 4, 5].map((i) => row({ id: `a${i}`, postingId: `p${i}`, lastClickedAt: ago(i * 10) }))
    rows.push(row({ id: 'dup', postingId: 'p1', lastClickedAt: ago(48) }))
    const picked = pickAsks(rows, now, new Set(['p2']))
    expect(picked).toHaveLength(MAX_ASK_LINES)
    expect(picked.map((r) => r.postingId)).toEqual(['p1', 'p3', 'p4'])
  })
  it('merges the board asks with the existing prompt, at most three, no job twice', () => {
    const board = [1, 2, 3].map((i) => ({ trackedJobId: `t${i}`, title: `Job ${i}`, companyName: 'Acme' }))
    expect(mergeApplyLines(board, { trackedJobId: 't9', title: 'Other', companyName: null })).toHaveLength(3)
    expect(mergeApplyLines(board.slice(0, 1), { trackedJobId: 't1', title: 'Job 1', companyName: 'Acme' })).toEqual([{ trackedJobId: 't1', job: 'Job 1 at Acme' }])
    expect(mergeApplyLines([], { trackedJobId: 't9', title: 'Other', companyName: null })).toEqual([{ trackedJobId: 't9', job: 'Other' }])
  })
  it('maps My jobs answers onto Yes / No', () => {
    expect(askAnswerOf('applied')).toBe('yes')
    expect(askAnswerOf('not_yet')).toBe('no')
    expect(askAnswerOf('not_interested')).toBe('no')
  })
})

describe('signed, expiring links', () => {
  it('reads back its own id until it expires', () => {
    const t = makeToken('board-ask', 'ask_123456', now, 30)
    expect(readToken('board-ask', t, now)).toBe('ask_123456')
    expect(readToken('board-ask', t, new Date(now.getTime() + 31 * 86_400_000))).toBeNull()
  })
  it('refuses another purpose, a changed id or a changed expiry', () => {
    const t = makeToken('board-ask', 'ask_123456', now)
    const [id, exp, sig] = t.split('.')
    expect(readToken('board-sub', t, now)).toBeNull()
    expect(readToken('board-ask', `ask_999999.${exp}.${sig}`, now)).toBeNull()
    expect(readToken('board-ask', `${id}.zzzzzz.${sig}`, now)).toBeNull()
    expect(readToken('board-ask', null, now)).toBeNull()
  })
})

describe('employers viewed your profile', () => {
  const real = { mode: 'own', isNcAdmin: false, isDemo: false, staffSeats: 0, employerProfileId: 'e1', sampleEmployer: false }
  it('counts a real employer login only', () => {
    expect(countsAsEmployerView(real)).toBe(true)
    expect(countsAsEmployerView({ ...real, isNcAdmin: true })).toBe(false)
    expect(countsAsEmployerView({ ...real, mode: 'view-as' })).toBe(false)
    expect(countsAsEmployerView({ ...real, mode: 'demo-guest' })).toBe(false)
    expect(countsAsEmployerView({ ...real, isDemo: true })).toBe(false)
    expect(countsAsEmployerView({ ...real, staffSeats: 1 })).toBe(false)
    expect(countsAsEmployerView({ ...real, sampleEmployer: true })).toBe(false)
    expect(countsAsEmployerView({ ...real, employerProfileId: null })).toBe(false)
  })
  it('counts distinct employers, leaving out the person’s own employer login', () => {
    const rows = [{ employerProfileId: 'e1' }, { employerProfileId: 'e1' }, { employerProfileId: 'e2' }, { employerProfileId: 'mine' }]
    expect(distinctViewers(rows)).toBe(3)
    expect(distinctViewers(rows, new Set(['mine']))).toBe(2)
  })
  it('shows the line only for one view or more, by region, never naming anyone', () => {
    expect(profileViewsLine(0, 'Greater Louisville')).toBeNull()
    expect(profileViewsLine(3, 'Greater Louisville')).toBe('Employers in Greater Louisville viewed your profile this week: 3')
    expect(profileViewsLine(1, null)).toBe('Employers viewed your profile this week: 1')
  })
})

describe('the employer’s monthly hire question', () => {
  it('asks about the month the note covers', () => {
    expect(hireCheckQuestion('One Louisville', 'November 2026')).toBe('Did you hire anyone through the One Louisville board in November 2026?')
  })
  it('takes a start month in the last year only', () => {
    expect(cleanHireMonth('2027-02', now)).toBe('2027-02')
    expect(cleanHireMonth('2027-05', now)).toBeNull()
    expect(cleanHireMonth('2024-01', now)).toBeNull()
    expect(cleanHireMonth('March', now)).toBeNull()
  })
  it('a Yes with a person is a hire (each person once), a Yes with a job only is a filled job, a No counts nowhere', () => {
    const at = (d: string) => new Date(`${d}T00:00:00Z`)
    const r = splitHireReports([
      { answer: 'yes', memberId: 'm1', postingId: 'p1', answeredAt: at('2027-03-05'), countyFips: '21111' },
      { answer: 'yes', memberId: 'm1', postingId: 'p2', answeredAt: at('2027-03-01'), countyFips: '21029' },
      { answer: 'yes', memberId: null, postingId: 'p3', answeredAt: at('2027-03-02'), countyFips: null },
      { answer: 'yes', memberId: null, postingId: 'p3', answeredAt: at('2027-03-04'), countyFips: null },
      { answer: 'no', memberId: null, postingId: null, answeredAt: at('2027-03-02'), countyFips: null },
    ])
    expect([...r.hires.keys()]).toEqual(['m1'])
    expect(r.hires.get('m1')).toEqual({ at: at('2027-03-01'), county: '21029' })
    expect([...r.filled.keys()]).toEqual(['p3'])
  })
})

describe('confirmed applications in the grant report', () => {
  const cfg = KY_TALENT_GRANT
  const region = REGIONS.find((r) => r.slug === cfg.regionSlug)!
  const d = (s: string) => new Date(`${s}T12:00:00Z`)
  const input = () => {
    const i = emptyGrantInput()
    for (let n = 0; n < 12; n++) i.applications.push({ at: d('2027-03-01'), title: 'Engineer', county: '21111' })
    i.clicks.push({ day: d('2027-03-02'), title: 'Engineer', county: '21111', clicks: 50, applyClicks: 40 })
    for (let n = 0; n < 10; n++) i.confirmed.push({ at: d('2027-03-09'), county: '21111' })
    return i
  }
  it('never adds a confirmed click to the clicks it is one of', () => {
    expect(applicationsCounted({ applicationsCount: 'both' }, 12, 40, 10)).toBe(52)
    expect(applicationsCounted({ applicationsCount: 'clicks' }, 12, 40, 10)).toBe(40)
    expect(applicationsCounted({ applicationsCount: 'board' }, 12, 40, 10)).toBe(12)
    expect(applicationsCounted({ applicationsCount: 'confirmed' }, 12, 40, 10)).toBe(22)
  })
  it('shows a third line with its share of the clicks, and the default goal is board + clicks', () => {
    const r = buildGrantProgram(input(), cfg, region, grantPeriod(cfg.periods[0]), { now: d('2027-12-01') })
    expect(r.applications.map((l) => [l.key, l.cell.text])).toEqual([['board_applications', '12'], ['apply_clicks', '40'], ['confirmed', '10'], ['counted', '52']])
    expect(r.applications.find((l) => l.key === 'confirmed')!.note).toContain('25% of the Apply clicks')
    expect(r.goals.applications.count.text).toBe('52')
  })
  it('the stricter setting counts board applications and confirmed clicks', () => {
    const r = buildGrantProgram(input(), { ...cfg, applicationsCount: 'confirmed' }, region, grantPeriod(cfg.periods[0]), { now: d('2027-12-01') })
    expect(r.goals.applications.count.text).toBe('22')
  })
  it('a confirmed count under 10 is withheld, and so is its share', () => {
    const i = input()
    i.confirmed = i.confirmed.slice(0, 4)
    const r = buildGrantProgram(i, cfg, region, grantPeriod(cfg.periods[0]), { now: d('2027-12-01') })
    const line = r.applications.find((l) => l.key === 'confirmed')!
    expect(line.cell.text).toBe('Fewer than 10')
    expect(line.note).not.toContain('%')
  })
})
