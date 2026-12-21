import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  EMPTY_CURATION,
  MAX_PINNED,
  alertDue,
  alertLabel,
  alertMatches,
  applyCuration,
  boardCsvRows,
  boardEmployers,
  boardMonths,
  employerKey,
  filledAskAddress,
  filledAskDue,
  lastMonths,
  newsletterBlock,
  newsletterStat,
  pinBlocked,
  readCuration,
  shownCount,
} from '@/lib/regions/board-owner'

const job = (id: string, company: string) => ({ id, company, title: `Job ${id}` })
const DAY = 86_400_000

describe('board curation', () => {
  it('reads missing or broken settings as "show everything"', () => {
    expect(readCuration(null)).toEqual(EMPTY_CURATION)
    expect(readCuration({ boardCuration: 'x' })).toEqual(EMPTY_CURATION)
    const c = readCuration({ local: { a: 1 }, boardCuration: { mode: 'only', include: ['acme', 3, 'acme'], pinned: ['a', 'b', 'c', 'd', 'e', 'f'], filledAsk: false } })
    expect(c.mode).toBe('only')
    expect(c.include).toEqual(['acme'])
    expect(c.pinned).toHaveLength(MAX_PINNED)
    expect(c.filledAsk).toBe(false)
  })

  it('matches employers across case and suffixes', () => {
    expect(employerKey('Humana, Inc.')).toBe(employerKey('HUMANA'))
    expect(employerKey('Brown-Forman Corporation')).toBe('brown forman')
  })

  it('hides employers, keeps only included ones, and pins first in order', () => {
    const jobs = [job('1', 'Acme'), job('2', 'Beta LLC'), job('3', 'Gamma'), job('4', 'Acme')]
    expect(applyCuration(jobs, { ...EMPTY_CURATION, hide: ['beta'] }).map((j) => j.id)).toEqual(['1', '3', '4'])
    expect(applyCuration(jobs, { ...EMPTY_CURATION, mode: 'only', include: ['acme'] }).map((j) => j.id)).toEqual(['1', '4'])
    const pinned = applyCuration(jobs, { ...EMPTY_CURATION, pinned: ['3', '2'] })
    expect(pinned.map((j) => [j.id, j.pinned])).toEqual([['3', true], ['2', true], ['1', false], ['4', false]])
    // Hiding wins over pinning.
    expect(applyCuration(jobs, { ...EMPTY_CURATION, hide: ['gamma'], pinned: ['3'] }).map((j) => j.id)).toEqual(['1', '2', '4'])
  })

  it('caps pins and says why', () => {
    expect(pinBlocked({ ...EMPTY_CURATION, pinned: ['a'] }, 'a')).toMatch(/already/)
    expect(pinBlocked({ ...EMPTY_CURATION, pinned: ['a', 'b', 'c', 'd', 'e'] }, 'f')).toMatch(/Unpin one/)
    expect(pinBlocked(EMPTY_CURATION, 'f')).toBeNull()
  })

  it('lists employers by jobs, one row per employer', () => {
    const e = boardEmployers([{ company: 'Acme Inc' }, { company: 'ACME' }, { company: 'Acme Inc' }, { company: 'Beta' }])
    expect(e).toEqual([{ key: 'acme', name: 'Acme Inc', jobs: 3 }, { key: 'beta', name: 'Beta', jobs: 1 }])
  })
})

describe('"Filled?" follow-up', () => {
  const now = new Date('2026-12-21T12:00:00Z')
  it('asks once, when the job closes or after 30 days, never after 120', () => {
    expect(filledAskDue({ createdAt: new Date(+now - 10 * DAY), closedAt: null, askedAt: null }, now)).toBe(false)
    expect(filledAskDue({ createdAt: new Date(+now - 10 * DAY), closedAt: now, askedAt: null }, now)).toBe(true)
    expect(filledAskDue({ createdAt: new Date(+now - 31 * DAY), closedAt: null, askedAt: null }, now)).toBe(true)
    expect(filledAskDue({ createdAt: new Date(+now - 31 * DAY), closedAt: null, askedAt: now }, now)).toBe(false)
    expect(filledAskDue({ createdAt: new Date(+now - 130 * DAY), closedAt: now, askedAt: null }, now)).toBe(false)
  })
  it('skips held-back and malformed addresses', () => {
    const blocked = (e: string) => e.startsWith('careers@') || e === 'risky@acme.example'
    expect(filledAskAddress(['careers@acme.example', 'risky@acme.example', 'pat@acme.example'], blocked)).toBe('pat@acme.example')
    expect(filledAskAddress([null, 'not an email', 'careers@acme.example'], blocked)).toBeNull()
  })
})

describe('owner dashboard', () => {
  const months = lastMonths(3, new Date('2026-12-21T00:00:00Z'))
  it('builds the last months oldest first', () => expect(months).toEqual(['2026-10', '2026-11', '2026-12']))
  it('counts jobs in the month posted', () => {
    const rows = boardMonths([new Date('2026-11-03'), new Date('2026-12-01'), new Date('2025-01-01')], [
      { postedAt: new Date('2026-12-02'), views: 40, applications: 5, filled: 'yes', viaBoard: 'yes' },
      { postedAt: new Date('2026-12-05'), views: 10, applications: 1, filled: 'yes', viaBoard: 'no' },
      { postedAt: new Date('2026-10-05'), views: 3, applications: 0, filled: 'no', viaBoard: null },
    ], months)
    expect(rows[2]).toEqual({ month: '2026-12', employers: 1, jobs: 2, views: 50, applications: 6, filled: 2, filledViaBoard: 1 })
    expect(rows[1].employers).toBe(1)
  })
  it('holds back counts under 10 outside staff and always in the CSV', () => {
    expect(shownCount(3, true)).toBe('3')
    expect(shownCount(3, false)).toBe('Fewer than 10')
    expect(shownCount(0, false)).toBe('0')
    expect(boardCsvRows([{ month: '2026-12', employers: 2, jobs: 12, views: 0, applications: 9, filled: 1, filledViaBoard: 1 }])[0]).toEqual({ month: '2026-12', employers_signed_up: '<10', jobs_posted: '12', views: '0', applications: '<10', filled: '<10', filled_through_board: '<10' })
  })
})

describe('region job alerts', () => {
  const j = { title: 'Senior Accountant', company: 'Humana', industry: 'healthcare', intern: false }
  it('matches every keyword word and the field', () => {
    expect(alertMatches(j, { keyword: 'accountant', industry: '' })).toBe(true)
    expect(alertMatches(j, { keyword: 'senior humana', industry: 'healthcare' })).toBe(true)
    expect(alertMatches(j, { keyword: 'nurse', industry: '' })).toBe(false)
    expect(alertMatches(j, { keyword: '', industry: 'logistics' })).toBe(false)
    expect(alertMatches({ ...j, intern: true }, { keyword: '', industry: '' })).toBe(false)
  })
  it('labels and spaces the emails a week apart', () => {
    expect(alertLabel({ keyword: '', industryLabel: null })).toBe('all new jobs')
    expect(alertLabel({ keyword: 'nurse', industryLabel: 'Healthcare and life sciences' })).toBe('nurse jobs in healthcare and life sciences')
    const now = new Date('2026-12-21T12:00:00Z')
    expect(alertDue(null, now)).toBe(true)
    expect(alertDue(new Date(+now - 2 * DAY), now)).toBe(false)
    expect(alertDue(new Date(+now - 7 * DAY), now)).toBe(true)
  })
})

describe('newsletter block', () => {
  const input = {
    regionName: 'Greater Louisville', orgName: 'One Louisville', boardUrl: 'https://launchyournextchapter.com/jobs/region/louisville-ky', alertsUrl: 'https://launchyournextchapter.com/jobs/region/louisville-ky/alerts', monthLabel: 'December 2026',
    jobs: [{ title: 'Nurse <RN>', company: 'Norton', city: 'Louisville', url: 'https://launchyournextchapter.com/jobs/1' }],
    employers: [{ name: 'Norton', jobs: 40 }, { name: 'UPS', jobs: 30 }], newJobs: 1200, priorJobs: 1000,
  }
  it('states one stat with the change', () => {
    expect(newsletterStat(input)).toBe('1,200 new jobs posted in Greater Louisville in the last 30 days, 20% more than the month before.')
    expect(newsletterStat({ ...input, priorJobs: 0 })).toBe('1,200 new jobs posted in Greater Louisville in the last 30 days.')
  })
  it('escapes the HTML and drafts three posts, the X one short', () => {
    const b = newsletterBlock(input)
    expect(b.html).toContain('Nurse &lt;RN&gt;')
    expect(b.html).not.toContain('<RN>')
    expect(b.social.map((s) => s.channel)).toEqual(['LinkedIn', 'Facebook', 'X'])
    expect(b.social[2].text.length).toBeLessThanOrEqual(280)
    expect(b.social[0].text).toContain('Norton and UPS are among')
  })
})

describe('demo organizations', () => {
  it('never set the live public board or email employers', () => {
    const src = readFileSync('src/lib/regions/board-owner-server.ts', 'utf8')
    expect(src).toMatch(/WHERE slug = \$\{region\.ownerSlug\} AND "isDemo" = false/)
    expect(src).toMatch(/id: \{ in: instIds \}, isDemo: false/)
  })
  it('cannot change the settings from a guest pass (every action needs a write seat)', () => {
    const src = readFileSync('src/app/i/[slug]/(portal)/board-owner-actions.ts', 'utf8')
    expect(src).toContain("requireWorkspace(slug, 'hub', { write: true })")
  })
})
