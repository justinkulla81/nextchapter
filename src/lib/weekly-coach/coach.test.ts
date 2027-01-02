import { describe, expect, it, vi } from 'vitest'
import { buildCoach, pickKind, type CoachFacts } from './coach'
import { hasClearAsk, sentHourOf } from './clear-ask'
import { bestTimeLine, fractionalLine, learningLine } from './noticed'
import { isInterview, shouldAsk, whenWords } from './upcoming'
import { composeList } from './list-compose'

vi.mock('server-only', () => ({}))

const sam = { id: 'c1', name: 'Sam Ortiz', company: 'Northlake Media', email: 'sam@example.com' }
const base: CoachFacts = {
  firstName: 'Maya', daysIn: 40, weeklyGoal: 4, applications: 12, applicationInterviews: 0, messages: 8, messageInterviews: 0, replies: 4,
  asksChecked: 0, asksClear: 0, titled: 0, topTitle: null, topPlace: null, topCount: 0, topInterviews: 0, tooWide: false, tooHigh: false,
  insider: null, people: [sam], savedJobs: [], widen: [], lastWeek: null,
}
const f = (over: Partial<CoachFacts>): CoachFacts => ({ ...base, ...over })
const widen = [{ name: 'A nearby job: Program manager', fact: 'x', href: '/x' }]

describe('pickKind', () => {
  it('waits for enough activity', () => {
    expect(pickKind(f({ applications: 2, messages: 1, daysIn: 5 }), null)).toBe('new')
    expect(pickKind(f({ applications: 2, messages: 1, daysIn: 40 }), null)).toBe('few')
    expect(pickKind(f({ applications: 0, messages: 0, daysIn: 90 }), null)).toBe('new')
  })
  it('finds each problem', () => {
    expect(pickKind(f({ asksChecked: 6, asksClear: 2, messages: 6, replies: 1 }), null)).toBe('ask')
    expect(pickKind(f({ applications: 14, messages: 3 }), null)).toBe('networking')
    expect(pickKind(f({ applications: 60, messages: 3 }), null)).toBe('volume')
    expect(pickKind(f({ tooHigh: true }), null)).toBe('level')
    expect(pickKind(f({ titled: 12, topCount: 11, widen }), null)).toBe('narrow')
    expect(pickKind(f({ tooWide: true }), null)).toBe('wide')
    expect(pickKind(f({ applications: 5, messages: 6 }), null)).toBe('few')
    expect(pickKind(f({ messageInterviews: 2 }), null)).toBe('steady')
  })
  it('keeps the week’s choice, but lets the starter step give way', () => {
    expect(pickKind(f({ applications: 14, messages: 3 }), 'few')).toBe('few')
    expect(pickKind(f({ applications: 14, messages: 3 }), 'new')).toBe('networking')
  })
  it('does not call a search narrow when that search is getting interviews', () => {
    expect(pickKind(f({ titled: 12, topCount: 11, topInterviews: 1, applicationInterviews: 1, widen }), null)).not.toBe('narrow')
  })
})

describe('buildCoach', () => {
  it('uses the insider at a company they applied to, and their own numbers', () => {
    const v = buildCoach(f({ applications: 14, messages: 3, messageInterviews: 1, insider: { ...sam, jobTitle: 'Director of Operations', jobCompany: 'Northlake Media' } }))
    expect(v.headline).toBe('Your messages are working better than your applications.')
    expect(v.why).toContain('3 messages led to 1 interview.')
    expect(v.panel?.note).toContain('the Director of Operations role at Northlake Media')
    expect(hasClearAsk(v.panel!.note!)).toBe(true)
  })
  it('never credits messages with interviews they did not bring', () => {
    expect(buildCoach(f({ applications: 14, messages: 0 })).why).toContain('no messages')
  })
  it('always offers a way to act, for every kind and with nobody on file', () => {
    for (const over of [{ applications: 0, messages: 0 }, { applications: 14, messages: 0 }, { applications: 60, messages: 1 }, { tooHigh: true }, { tooWide: true }, { applications: 5, messages: 6 }, { messageInterviews: 2 }, { titled: 12, topCount: 12, widen }, { asksChecked: 5, asksClear: 0, replies: 0 }]) {
      const v = buildCoach(f({ ...over, people: [] }))
      expect(v.panel || v.href, v.kind).toBeTruthy()
      expect(JSON.stringify(v)).not.toMatch(/undefined|null at|NaN/)
    }
  })
  it('falls back when the held choice has nothing left to show', () => {
    expect(buildCoach(f({ widen: [] }), 'narrow').kind).not.toBe('narrow')
  })
  it('claims a win only when a reply came', () => {
    expect(buildCoach(f({ lastWeek: { acted: true, messages: 2, replies: 1 } })).win).toBe('Last week you wrote to 2 people and got 1 reply. Keep going.')
    expect(buildCoach(f({ lastWeek: { acted: true, messages: 2, replies: 2 } })).win).toContain('2 replies')
    expect(buildCoach(f({ lastWeek: { acted: true, messages: 2, replies: null } })).win).toBeNull()
    expect(buildCoach(f({ lastWeek: { acted: false, messages: 2, replies: 2 } })).win).toBeNull()
  })
})

describe('hasClearAsk', () => {
  it('reads a small specific request as clear', () => {
    for (const t of ['Hi Sam, hope all is well. Could we talk for 15 minutes next week?', 'I saw you know Dana at Acme. Would you introduce me to her? It would mean a lot.', 'Are you free Thursday to compare notes on the operations team there?', 'Do you know anyone at Harbor Health on the operations side who might talk?']) expect(hasClearAsk(t), t).toBe(true)
  })
  it('reads an open-ended note as unclear, and a very short one as unknown', () => {
    expect(hasClearAsk('Hi Sam, I am looking for a new role. Let me know if you hear of anything that might fit me.')).toBe(false)
    expect(hasClearAsk('Thanks!')).toBeNull()
  })
  it('ignores the message being replied to', () => {
    expect(hasClearAsk('Thanks so much, it was really good to hear from you. I appreciate it a lot.\n\nOn Mon, Jan 4, 2027 at 9:00 AM Sam <s@example.com> wrote:\n> could we talk for 15 minutes?')).toBe(false)
  })
  it('reads the sender’s own hour', () => {
    expect(sentHourOf('Mon, 4 Jan 2027 09:12:00 -0500')).toBe(9)
    expect(sentHourOf('Mon, 4 Jan 2027 09:12:00 GMT')).toBeNull()
    expect(sentHourOf(null)).toBeNull()
  })
})

describe('what we noticed', () => {
  const sent = (n: number, replied: number, hour: number) => Array.from({ length: n }, (_, i) => ({ hour, replied: i < replied }))
  it('names a best time only with enough messages and a clear gap', () => {
    expect(bestTimeLine([...sent(12, 5, 9), ...sent(11, 1, 19)])).toContain('5 of your 12 morning messages')
    expect(bestTimeLine([...sent(12, 5, 9), ...sent(5, 0, 19)])).toBeNull()
    expect(bestTimeLine([...sent(12, 5, 9), ...sent(12, 4, 19)])).toBeNull()
  })
  it('reads courses and fractional work', () => {
    const c = { kind: 'LEARNING' as const, name: 'Coursera', stage: 'LEARNING', courseTitle: 'Data analysis', quiet: false }
    expect(learningLine([c, c], 0)).toContain('Balance')
    expect(learningLine([c], 3)).toContain('Data analysis is in progress')
    expect(fractionalLine([{ kind: 'WORK', name: 'Upwork', stage: 'SIGNED_UP', courseTitle: null, quiet: false }])).toContain('Upwork')
    expect(fractionalLine([])).toBeNull()
  })
})

describe('upcoming events', () => {
  const now = new Date('2027-01-05T03:00:00Z') // Monday evening in New York
  it('says the day on the calendar’s own clock', () => {
    expect(whenWords('2027-01-04T23:00', new Date('2027-01-05T04:00:00Z'), now)).toBe('today at 11 PM')
    expect(whenWords('2027-01-05T10:00', new Date('2027-01-05T15:00:00Z'), now)).toBe('tomorrow at 10 AM')
    expect(whenWords('2027-01-07T14:30', new Date('2027-01-07T19:30:00Z'), now)).toBe('Thursday at 2:30 PM')
    expect(whenWords('2027-01-15T12:00', new Date('2027-01-15T17:00:00Z'), now)).toBe('January 15 at 12 PM')
  })
  const e = { id: 'e1', title: 'Acme / Maya', startTime: new Date('2027-01-05T15:00:00Z'), startLocal: '2027-01-05T10:00', eventType: 'NEEDS_REVIEW', confidence: 'low', companyName: 'Acme', counterpartName: null, answer: null as string | null }
  it('asks when unsure and trusts the answer', () => {
    expect(shouldAsk(e)).toBe(true)
    expect(isInterview({ ...e, answer: 'interview' })).toBe(true)
    expect(isInterview({ ...e, eventType: 'INTERVIEW', confidence: 'high' })).toBe(true)
    expect(isInterview({ ...e, eventType: 'INTERVIEW', confidence: 'high', answer: 'no' })).toBe(false)
  })
  it('sorts the list, and leaves out what was ticked', () => {
    const l = composeList({
      now, upcoming: [e, { ...e, id: 'e2', answer: 'interview' }],
      followUps: [{ kind: 'meeting', sourceId: 'm1', contactName: 'Priya Shah', contactEmail: 'p@example.com', contactId: null, date: new Date('2027-01-04T15:00:00Z'), subject: 'Coffee', gmailHref: 'https://mail.google.com' }],
      waiting: [{ id: 'a1', title: 'COO', companyName: 'Lattice', appliedAt: new Date('2027-01-03T00:00:00Z') }, { id: 'a2', title: null, companyName: 'Harbor', appliedAt: new Date('2026-12-20T00:00:00Z') }],
      platforms: [], done: new Set(['app:a2']),
    })
    expect(l.today.map((x) => x.key)).toEqual(['ask:e1', 'prep:e2', 'fu:m1'])
    expect(l.week).toEqual([])
    expect(l.waiting[0].title).toBe('Lattice')
  })
})
