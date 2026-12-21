import { describe, expect, it } from 'vitest'
import { advance, cleanProfileUrl, describeRelocator, handoffDraft, introDraft, inviteDraft, mailtoHref, matchJobs, nextStep, readMatches, relocatorTodos, validateRelocator, withLog } from './relocators-core'

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null })

describe('validateRelocator', () => {
  it('needs a name and a way to reach them', () => {
    expect(validateRelocator(form({}))).toEqual({ error: expect.stringContaining('name') })
    expect(validateRelocator(form({ name: 'Ana Ruiz' }))).toEqual({ error: expect.stringContaining('email or a link') })
    expect(validateRelocator(form({ name: 'Ana Ruiz', email: 'nope' }))).toEqual({ error: expect.stringContaining('email') })
  })
  it('takes an email, cleans spacing and keeps the rest', () => {
    const r = validateRelocator(form({ name: '  Ana   Ruiz ', email: 'ANA@example.com', field: 'Finance manager', movingFrom: 'Dallas', timing: 'in about 3 months' }))
    expect(r).toEqual({ value: { name: 'Ana Ruiz', email: 'ana@example.com', profileUrl: null, field: 'Finance manager', movingFrom: 'Dallas', timing: 'in about 3 months', note: null } })
  })
  it('only takes a NextChapter or LinkedIn profile link', () => {
    expect(validateRelocator(form({ name: 'A B', profileUrl: 'https://evil.example.com/x' }))).toEqual({ error: expect.stringContaining('NextChapter or LinkedIn') })
    expect(cleanProfileUrl('linkedin.com/in/ana-ruiz/')).toBe('https://linkedin.com/in/ana-ruiz')
    expect(cleanProfileUrl('https://launchyournextchapter.com/p/ana?x=1')).toBe('https://launchyournextchapter.com/p/ana')
  })
})

describe('describeRelocator', () => {
  it('describes without the name', () => {
    expect(describeRelocator({ field: 'Finance manager', movingFrom: 'Dallas', timing: 'in about 3 months' })).toBe('a finance manager moving from Dallas (in about 3 months)')
    expect(describeRelocator({ field: 'Accountant', movingFrom: null, timing: null })).toBe('an accountant moving to the region')
    expect(describeRelocator({ field: null, movingFrom: null, timing: null })).toBe('a professional moving to the region')
  })
})

describe('advance', () => {
  it('moves forward only, and never out of a closed or finished state', () => {
    expect(advance('NEW', 'MATCHED')).toBe('MATCHED')
    expect(advance('INTRODUCED', 'MATCHED')).toBe('INTRODUCED')
    expect(advance('HIRED', 'INTRODUCED')).toBe('HIRED')
    expect(advance('CLOSED', 'MATCHED')).toBe('CLOSED')
  })
})

describe('matchJobs', () => {
  const jobs = [
    { id: '1', title: 'Senior Financial Analyst', companyName: 'Humana', url: null, location: 'Louisville, KY' },
    { id: '2', title: 'Store Manager', companyName: 'Kroger', url: null, location: 'Louisville, KY' },
    { id: '3', title: 'Finance Manager', companyName: 'GE Appliances', url: null, location: 'Louisville, KY' },
    { id: '4', title: 'Finance Manager', companyName: 'GE Appliances', url: null, location: 'Louisville, KY' },
    { id: '5', title: 'Financial Planning Manager', companyName: 'Norton Healthcare', url: null, location: 'Louisville, KY' },
  ]
  it('matches the field, not the level word, best first, member companies nudged up', () => {
    const m = matchJobs('Finance manager', jobs, ['Norton Healthcare'])
    expect(m.map((j) => j.id)).toEqual(['5', '3', '1'])
    expect(m.find((j) => j.id === '2')).toBeUndefined()
    expect(m[0].member).toBe(true)
  })
  it('returns nothing for a field of only generic words', () => {
    expect(matchJobs('Senior manager', jobs, [])).toEqual([])
    expect(matchJobs(null, jobs, [])).toEqual([])
  })
  it('reads stored matches defensively', () => {
    expect(readMatches([{ id: 'x', title: 'T', companyName: 'C', score: 1, member: true }, { bad: 1 }, null])).toEqual([{ id: 'x', title: 'T', companyName: 'C', url: null, location: null, score: 1, member: true }])
    expect(readMatches('nope')).toEqual([])
  })
})

describe('drafts', () => {
  const person = { name: 'Ana Ruiz', field: 'Finance manager', movingFrom: 'Dallas', timing: 'in about 3 months' }
  it('an intro is anonymous unless the person shared their profile', () => {
    const anon = introDraft({ org: 'One Louisville', company: 'Humana', to: 'hr@example.com', person, named: false, job: { title: 'Senior Analyst' }, sender: 'Kelly' })
    expect(anon.body).not.toContain('Ruiz')
    expect(anon.body).toContain('A finance manager moving from Dallas (in about 3 months) fits your Senior Analyst role')
    const named = introDraft({ org: 'One Louisville', company: 'Humana', to: null, person, named: true, job: null, sender: null })
    expect(named.body).toContain('Ana Ruiz, a finance manager')
  })
  it('a handoff to a partner follows the same rule', () => {
    expect(handoffDraft({ org: 'One Louisville', partner: 'KentuckianaWorks', to: null, person, named: false, ask: 'Can they join the next cohort?' }).body).not.toContain('Ruiz')
  })
  it('an invite carries the join link and the address to use', () => {
    const d = inviteDraft({ org: 'One Louisville', firstName: 'Ana', email: 'ana@example.com', joinUrl: 'https://launchyournextchapter.com/i/one-louisville/join', flaggedBy: 'Humana' })
    expect(d.body).toContain('Humana told us')
    expect(d.body).toContain('https://launchyournextchapter.com/i/one-louisville/join')
    expect(mailtoHref(d)).toMatch(/^mailto:ana%40example\.com\?subject=/)
  })
})

describe('to-dos', () => {
  const base = { id: 'r1', name: 'Ana Ruiz', field: 'Finance manager', movingFrom: 'Dallas', timing: null, email: 'ana@example.com', memberId: null, invitedAt: null, handedToPartnerId: null, sourceName: 'Humana', createdAt: new Date('2026-12-01') }
  it('says the next step for each open relocator, and nothing for finished ones', () => {
    expect(nextStep({ ...base, status: 'NEW' })).toBe('Invite them and match them to open jobs')
    expect(nextStep({ ...base, status: 'MATCHED' })).toBe('Introduce them to an employer')
    expect(nextStep({ ...base, status: 'HIRED' })).toBeNull()
    const t = relocatorTodos([{ ...base, status: 'NEW' }, { ...base, id: 'r2', status: 'CLOSED' }], (id) => `/x#${id}`)
    expect(t).toHaveLength(1)
    expect(t[0]).toMatchObject({ id: 'r1', href: '/x#r1', title: 'Invite them and match them to open jobs: Ana Ruiz' })
    expect(t[0].why).toBe('A finance manager moving from Dallas, flagged by Humana.')
  })
  it('keeps the log bounded', () => {
    let log: unknown = []
    for (let i = 0; i < 60; i++) log = withLog(log, { at: String(i), by: 'u', kind: 'STATUS', text: 't' })
    expect((log as unknown[]).length).toBe(50)
  })
})
