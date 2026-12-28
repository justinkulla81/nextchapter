import { describe, expect, it } from 'vitest'
import { companyContacts, followUpDate, layoffTodos, rapidResponseDraft, sendableEmail, validateOrgContact } from './layoff-outreach-core'

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null })

describe('sendableEmail', () => {
  it('offers only an address Hunter called deliverable', () => {
    expect(sendableEmail('a@x.com', 'deliverable')).toBe('a@x.com')
    expect(sendableEmail('a@x.com', 'valid')).toBe('a@x.com')
    expect(sendableEmail('a@x.com', 'risky')).toBeNull()
    expect(sendableEmail('a@x.com', 'accept_all')).toBeNull()
    expect(sendableEmail('a@x.com', null)).toBeNull()
    expect(sendableEmail(null, 'deliverable')).toBeNull()
  })
})

describe('companyContacts', () => {
  const row = (personId: string, fullName: string, title: string | null, status: string | null = 'deliverable') => ({ personId, fullName, title, email: `${personId}@x.com`, emailVerifiedStatus: status, phone: null, linkedinUrl: null })
  it('puts the head of HR first, then HR, then the rest; sendable addresses first within each', () => {
    const c = companyContacts([row('1', 'Zed Ops', 'VP Operations'), row('2', 'Amy Recruit', 'Talent Acquisition Partner', 'risky'), row('3', 'Bo HR', 'Talent Acquisition Lead'), row('4', 'Cy Chief', 'Chief People Officer'), row('4', 'Cy Chief', 'Chief People Officer')])
    expect(c.map((x) => x.name)).toEqual(['Cy Chief', 'Bo HR', 'Amy Recruit', 'Zed Ops'])
    expect(c.find((x) => x.name === 'Amy Recruit')?.email).toBeNull()
  })
})

describe('validateOrgContact', () => {
  it('needs a name and an email or a phone', () => {
    expect(validateOrgContact(form({}))).toEqual({ error: expect.stringContaining('name') })
    expect(validateOrgContact(form({ name: 'Pat Lee' }))).toEqual({ error: expect.stringContaining('email or a phone') })
    expect(validateOrgContact(form({ name: 'Pat Lee', phone: '502-555-0100', shareWithNc: 'on' }))).toEqual({ value: { name: 'Pat Lee', title: null, email: null, phone: '502-555-0100', note: null, shareWithNc: true } })
  })
})

describe('followUpDate', () => {
  it('is three working days later', () => {
    expect(followUpDate(new Date('2026-12-18T15:00:00Z')).toISOString().slice(0, 10)).toBe('2026-12-23') // Fri → Wed
    expect(followUpDate(new Date('2026-12-21T09:00:00Z')).toISOString().slice(0, 10)).toBe('2026-12-24') // Mon → Thu
  })
})

describe('rapidResponseDraft', () => {
  it('greets the contact, names the layoff and carries the sign-up page', () => {
    const d = rapidResponseDraft({ org: 'One Louisville', employer: 'Acme Corp', contactName: 'Pat Lee', contactEmail: 'pat@acme.example.com', workers: 1200, signUpUrl: 'https://launchyournextchapter.com/i/one-louisville/rapid/abc', sender: 'Kelly' })
    expect(d.to).toBe('pat@acme.example.com')
    expect(d.body.startsWith('Hi Pat,')).toBe(true)
    expect(d.body).toContain('the 1,200 people affected')
    expect(d.body).toContain('/rapid/abc')
    expect(rapidResponseDraft({ org: 'O', employer: 'Acme', contactName: null, contactEmail: null, workers: null, signUpUrl: null, sender: null }).body.startsWith('Hi Acme team,')).toBe(true)
  })
})

describe('layoffTodos', () => {
  const n = (id: string, employer: string) => ({ id, employer, county: 'Jefferson', state: 'KY', employees: 120, noticeDate: new Date('2026-12-10') })
  it('asks for outreach on untouched notices and a follow-up once the date comes', () => {
    const now = new Date('2026-12-21T13:00:00Z')
    const t = layoffTodos([n('a', 'Acme'), n('b', 'Beta'), n('c', 'Gamma')], [
      { warnNoticeId: 'b', kind: 'OFFER', followUpOn: new Date('2026-12-20T12:00:00Z'), doneAt: null, contactName: 'Pat Lee' },
      { warnNoticeId: 'c', kind: 'OFFER', followUpOn: new Date('2026-12-28T12:00:00Z'), doneAt: null, contactName: null },
      { warnNoticeId: 'a', kind: 'CONTACT', followUpOn: null, doneAt: null, contactName: 'X' },
    ], (id) => `/h#${id}`, now)
    expect(t.map((x) => [x.kind, x.warnNoticeId])).toEqual([['follow_up', 'b'], ['reach_out', 'a']])
    expect(t[0].why).toContain('Pat Lee')
    expect(t[1].why).toBe('120 workers in Jefferson, KY. No one on your team has reached out yet.')
  })
})
