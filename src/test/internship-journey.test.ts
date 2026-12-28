import { describe, expect, it } from 'vitest'
import { professionalInternship } from '@/lib/internships/professional'
import { mergeBoardRows, internshipDeadlineText } from '@/lib/internships/board-rows'
import { internCohortSummary, countText, converted, type CohortIntern } from '@/lib/internships/cohort'

describe('professionalInternship: word stems in the field and veto lists', () => {
  // The lists are plain strings joined into one RegExp; "\w" in a plain string used to lose its backslash, so
  // "engineer\w*" matched only "engineer" and "Engineering Intern" fell out (2026-12-21).
  it.each(['Actuarial Intern', 'Engineering Internship', 'Intern, Engineering 2027', 'Packaging Engineering Intern', 'Cybersecurity Intern', 'Recruiting Intern', 'Investments Summer Intern', 'Auditing Intern'])('keeps %s', (t) => {
    expect(professionalInternship(t)).toBe(true)
  })
  it.each(['Housekeeping Intern', 'Janitorial Services Intern', 'Landscaping Engineering Intern', 'Retail Store Intern', 'Sales Associate Intern', 'Unpaid Marketing Intern', 'Part-Time Finance Intern'])('drops %s', (t) => {
    expect(professionalInternship(t)).toBe(false)
  })
})

const row = (id: string, over: Partial<Parameters<typeof mergeBoardRows>[0][number]> = {}) => ({
  id, title: `Intern ${id}`, companyName: 'Acme', location: 'Louisville, KY', remote: false, field: 'finance', term: 'summer', termYear: 2027,
  deadline: null, url: `https://acme.example/${id}`, salaryMin: null, salaryMax: null, payPeriod: null, postedAt: null, sourceName: null, ...over,
})

describe('student internship board: merging the two sources', () => {
  it('puts the soonest deadline first, no deadline last, newest first among those', () => {
    const out = mergeBoardRows(
      [row('a', { deadline: new Date('2027-02-01') }), row('b'), row('c', { deadline: new Date('2027-01-10') })],
      [row('d', { postedAt: new Date('2026-12-20') })],
      {}, 10,
    )
    expect(out.map((r) => r.id)).toEqual(['c', 'a', 'd', 'b'])
  })
  it('drops a board row with the same url or the same title at the same employer, and filters board rows by field and term', () => {
    const out = mergeBoardRows(
      [row('a')],
      [row('x', { url: 'https://acme.example/a' }), row('y', { title: 'intern a', companyName: 'ACME ' }), row('z', { field: 'software' }), row('w', { term: 'fall' }), row('v')],
      { field: 'finance', term: 'summer' }, 10,
    )
    expect(out.map((r) => `${r.source}:${r.id}`)).toEqual(['list:a', 'board:v'])
  })
  it('says how soon a deadline is', () => {
    const now = new Date('2027-01-01T12:00:00Z')
    expect(internshipDeadlineText(null, now)).toBeNull()
    expect(internshipDeadlineText(new Date('2027-01-05T00:00:00Z'), now)).toBe('Apply by Jan 5: closes in 4 days')
    expect(internshipDeadlineText(new Date('2027-03-01T00:00:00Z'), now)).toBe('Apply by Mar 1')
  })
})

const d = (s: string) => new Date(`${s}T00:00:00Z`)
const intern = (i: number, over: Partial<CohortIntern> = {}): CohortIntern => ({
  name: `Intern ${i}`, consented: false, employer: 'Big Co', field: null, endedAt: d('2026-08-15'),
  hire: null, ...over,
})

describe('intern cohort: counts of 10 or more, names only with consent', () => {
  const now = d('2026-12-21')
  it('suppresses a cohort under 10 entirely', () => {
    const s = internCohortSummary(Array.from({ length: 9 }, (_, i) => intern(i, { consented: true })), now)
    expect(s.suppressed).toBe(true)
    expect(s.interns).toBeNull()
    expect(s.byEmployer).toEqual([])
    expect(countText(s.interns)).toBe('Fewer than 10')
    // A consented intern may still be named to the organization.
    expect(s.named).toHaveLength(9)
  })
  it('shows employers with 10+ interns and folds the rest into a line that is itself hidden under 10', () => {
    const rows = [...Array.from({ length: 12 }, (_, i) => intern(i)), ...Array.from({ length: 4 }, (_, i) => intern(100 + i, { employer: 'Small Co' }))]
    const s = internCohortSummary(rows, now)
    expect(s.interns).toBe(16)
    expect(s.byEmployer).toEqual([{ employer: 'Big Co', interns: 12 }])
    expect(s.otherEmployers).toBeNull()
    expect(s.named).toEqual([])
  })
  it('counts intern-to-hire at the same employer and in the region, within six months', () => {
    expect(converted(intern(1, { hire: { employer: 'big co', inRegion: false, startedAt: d('2026-09-01') } }))).toBe('same_employer')
    expect(converted(intern(1, { hire: { employer: 'Other', inRegion: true, startedAt: d('2026-09-01') } }))).toBe('in_region')
    expect(converted(intern(1, { hire: { employer: 'Other', inRegion: false, startedAt: d('2026-09-01') } }))).toBeNull()
    expect(converted(intern(1, { hire: { employer: 'Big Co', inRegion: true, startedAt: d('2027-06-01') } }))).toBeNull()
  })
  it('hides a hired count under 10 and the share unless the hired group is 10+', () => {
    const rows = Array.from({ length: 20 }, (_, i) => intern(i, { hire: i < 4 ? { employer: 'Big Co', inRegion: true, startedAt: d('2026-09-01') } : null }))
    const s = internCohortSummary(rows, now)
    expect(s.finished).toBe(20)
    expect(s.hiredSameEmployer).toBeNull()
    expect(s.conversionShare).toBeNull()
    const more = internCohortSummary(Array.from({ length: 20 }, (_, i) => intern(i, { hire: i < 12 ? { employer: 'Big Co', inRegion: true, startedAt: d('2026-09-01') } : null })), now)
    expect(more.hiredSameEmployer).toBe(12)
    expect(more.conversionShare).toBe(60)
  })
})
