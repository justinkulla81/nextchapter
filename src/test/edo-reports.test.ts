import { describe, expect, it } from 'vitest'
import { REPORT_MIN_CELL, STAFF_MIN_CELL, reportCount, reportCountText, reportShare, suppressColumn } from '@/lib/privacy/reporting'
import {
  OTHER, REGION, UNKNOWN, buildBoardSummary, buildCampaignReport, buildEmployerReport, buildGrantReport, buildMarketTracker, campaignFromCookie, campaignTarget,
  cleanTarget, csvRows, halfPeriod, linkKey, monthPeriod, periodsFor, readCampaignLinks, readCampaignSpend, readTrackedMarkets, whyItMoved,
  type PersonRow,
} from '@/lib/workforce/edo-reports'
import { buildAttraction, readHousehold, readIntent, sampleAttraction, timingBucket, type IncomingPerson } from '@/lib/workforce/edo-attraction'

const NOW = new Date('2026-12-21T12:00:00Z')
const d = (s: string) => new Date(`${s}T12:00:00Z`)

function person(over: Partial<PersonRow> = {}): PersonRow {
  return { listedAt: d('2026-08-01'), joinedAt: d('2026-08-02'), market: REGION, openToMove: false, firstResumeAt: null, applications: [], landedAt: null, ...over }
}
const many = (n: number, over: Partial<PersonRow>) => Array.from({ length: n }, () => person(over))

describe('the reporting privacy rule', () => {
  it('is 10 outside staff, 5 for staff-only views', () => {
    expect(REPORT_MIN_CELL).toBe(10)
    expect(STAFF_MIN_CELL).toBe(5)
  })
  it('never prints a count from 1 to 9', () => {
    expect(reportCount(0)).toBe(0)
    for (let n = 1; n < 10; n++) expect(reportCount(n)).toBeNull()
    expect(reportCount(10)).toBe(10)
    expect(reportCountText(3)).toBe('Fewer than 10')
    expect(reportCountText(1200)).toBe('1,200')
  })
  it('withholds a share whose part or whole is small', () => {
    expect(reportShare(3, 100)).toBeNull()
    expect(reportShare(12, 9)).toBeNull()
    expect(reportShare(0, 40)).toBe(0)
    expect(reportShare(20, 40)).toBe(0.5)
  })
  it('withholds a second cell when only one is hidden, so it cannot be subtracted out', () => {
    expect(suppressColumn([40, 3, 25, 12])).toEqual([40, null, 25, null])
    expect(suppressColumn([40, 3, 4, 12])).toEqual([40, null, null, 12])
    expect(suppressColumn([40, 0, 25])).toEqual([40, 0, 25])
  })
})

describe('periods', () => {
  it('splits the year in halves', () => {
    expect(halfPeriod(NOW).label).toBe('July to December 2026')
    expect(halfPeriod(NOW, 1).label).toBe('January to June 2026')
    expect(halfPeriod(NOW, 2).label).toBe('July to December 2025')
  })
  it('gives the month and the one before it', () => {
    const { current, prior } = periodsFor('campaign', NOW)
    expect(current.label).toBe('December 2026')
    expect(prior.label).toBe('November 2026')
    expect(monthPeriod(d('2026-01-15'), 1).label).toBe('December 2025')
  })
})

describe('why it moved', () => {
  it('names the part that drove the change', () => {
    const why = whyItMoved('Sign-ups', 40, 20, [{ name: 'Dallas', cur: 30, prev: 10 }, { name: 'Chicago', cur: 10, prev: 10 }])
    expect(why).toContain('Up 20 from 20')
    expect(why).toContain('Dallas (10 to 30)')
  })
  it('does not print a small part’s counts', () => {
    const why = whyItMoved('Sign-ups', 40, 30, [{ name: 'Nashville', cur: 8, prev: 1 }])
    expect(why).toContain('Nashville.')
    expect(why).not.toMatch(/1 to 8/)
  })
  it('says when there are too few to compare', () => {
    expect(whyItMoved('Sign-ups', 4, 2, [])).toContain('Too few people')
    expect(whyItMoved('Sign-ups', 40, null, [])).toContain('first period')
  })
})

describe('state grant report', () => {
  const markets = [{ key: '19100', name: 'Dallas-Fort Worth' }]
  const { current, prior } = periodsFor('grant', NOW)
  const people = [
    ...many(15, { market: '19100', openToMove: true, firstResumeAt: d('2026-08-03'), applications: [d('2026-09-01'), d('2026-10-01')] }),
    ...many(12, { market: REGION }),
    ...many(3, { market: OTHER }),
    ...many(10, { joinedAt: d('2026-03-01'), listedAt: d('2026-03-01'), market: '19100' }),
    ...many(11, { market: REGION, landedAt: d('2026-11-01') }),
  ]
  const r = buildGrantReport(people, markets, current, prior)
  const line = (k: string) => r.lines.find((l) => l.key === k)!

  it('opens with sign-ups and why they moved', () => {
    expect(r.headline.value).toBe('41')
    expect(r.headline.why).toContain('Up 31 from 10')
    expect(r.headline.why).toContain('your region')
  })
  it('counts qualified interest: outside the region, open to moving, résumé on file', () => {
    expect(line('qualified').text).toBe('15')
    expect(line('resumes').text).toBe('15')
    expect(line('applications').text).toBe('30')
    expect(line('hires').text).toBe('11')
  })
  it('never prints "Not collected yet": a line shows only when it has data', () => {
    expect(r.lines.some((l) => /not collected/i.test(l.text) || /not collected/i.test(l.note ?? ''))).toBe(false)
    expect(r.lines.some((l) => l.key === 'relocation_timing')).toBe(false)
    expect(r.lines.some((l) => l.key === 'seen')).toBe(false)
  })
  it('wires relocation timing from the region question once enough people answered', () => {
    const joined = current.from
    const timed = [...many(12, { joinedAt: joined, movingHere: true, timing: '0_3' }), ...many(4, { joinedAt: joined, movingHere: true, timing: '6_12' })]
    const t = buildGrantReport([...people, ...timed], markets, current, prior).lines.find((l) => l.key === 'relocation_timing')!
    expect(t.text).toBe('12')
    expect(t.note).toContain('16')
    expect(buildGrantReport([...people, ...many(5, { joinedAt: joined, movingHere: true, timing: '0_3' })], markets, current, prior).lines.some((l) => l.key === 'relocation_timing')).toBe(false)
  })
  it('withholds small markets and one more so none can be worked out', () => {
    const other = r.byMarket.find((m) => m.key === OTHER)!
    expect(other.signedUp.text).toBe('Fewer than 10')
    expect(r.byMarket.find((m) => m.key === UNKNOWN)!.signedUp.text).toBe('0')
    expect(r.byMarket.filter((m) => m.signedUp.value === null).length).toBe(2)
  })
  it('exports what the screen shows, with no names', () => {
    const rows = csvRows(r, 'grant')
    expect(rows.some((x) => x.value === 'Fewer than 10')).toBe(true)
    expect(JSON.stringify(rows)).not.toMatch(/@|firstName|lastName/)
  })
})

describe('board summary', () => {
  it('has three numbers and twelve months, small months withheld', () => {
    const b = buildBoardSummary([...many(12, { joinedAt: d('2026-11-05') }), ...many(2, { joinedAt: d('2026-10-05') })], [], NOW)
    expect(b.numbers).toHaveLength(3)
    expect(b.chart).toHaveLength(12)
    expect(b.chart[10]).toEqual({ month: 'Nov', value: 12 })
    expect(b.chart[9].value).toBeNull()
  })
})

describe('campaign report', () => {
  const links = [{ key: 'dallas-li', label: 'Dallas LinkedIn', market: '19100', target: null }, { key: 'chi-fb', label: 'Chicago Facebook', market: null, target: null }, { key: 'nash-x', label: 'Nashville X', market: null, target: null }]
  const { current } = periodsFor('campaign', NOW)
  it('gives cost per sign-up only on a safe count', () => {
    const r = buildCampaignReport(links, new Map([['dallas-li', { visits: 400, signups: 20 }], ['chi-fb', { visits: 90, signups: 4 }], ['nash-x', { visits: 30, signups: 2 }]]), new Map([['dallas-li', { visits: 100, signups: 10 }]]), { 'dallas-li': 1000, 'chi-fb': 300 }, current, (k) => k ?? 'Any market', '2026-12-21')
    expect(r.rows[0].costPerSignup).toBe(50)
    expect(r.rows[1].costPerSignup).toBeNull()
    expect(r.rows[1].signups.text).toBe('Fewer than 10')
    expect(r.headline.value).toBe('26')
  })
  it('reads links and spend from the organization settings, dropping bad entries', () => {
    expect(readCampaignLinks({ campaignLinks: [{ key: 'a', label: 'A', market: '19100', target: 'https://evil.example/x' }, { nope: 1 }] })).toEqual([{ key: 'a', label: 'A', market: '19100', target: null }])
    expect(readCampaignSpend({ campaignSpend: { '2026-12': { a: 100, b: -5, c: 'x' } } }, '2026-12')).toEqual({ a: 100 })
    expect(linkKey('Dallas LinkedIn ad!')).toBe('dallas-linkedin-ad')
  })
  it('only sends visitors to this site', () => {
    expect(cleanTarget('/demo/louisville-talent')).toBe('/demo/louisville-talent')
    expect(cleanTarget('https://launchyournextchapter.com/jobs')).toBe('/jobs')
    expect(cleanTarget('//evil.example')).toBeNull()
    expect(cleanTarget('https://evil.example')).toBeNull()
    expect(campaignTarget(null, 'one-lou')).toBe('/i/one-lou')
  })
  it('credits a sign-up only to the organization the cookie names', () => {
    expect(campaignFromCookie('one-lou|dallas-li', 'one-lou')).toBe('dallas-li')
    expect(campaignFromCookie('other|dallas-li', 'one-lou')).toBeNull()
    expect(campaignFromCookie('one-lou|<script>', 'one-lou')).toBeNull()
  })
})

describe('market tracker', () => {
  const m = (cbsa: string, name: string, per1k: number | null) => ({ cbsa, name, openings: 1000, openingsPer1k: per1k, layoffsPer1k: 0.5, aiOpeningExposure: 0.3, payMed: 90000, wcGrowth: 0.02 })
  it('compares the region with the tracked markets', () => {
    const r = buildMarketTracker(m('31140', 'Louisville', 20), [m('19100', 'Dallas', 30), m('34980', 'Nashville', 26)], { notices: 2, workers: 300, prevWorkers: 100 }, periodsFor('market', NOW).current, '2026-12')
    expect(r.headline.value).toBe('20.0')
    expect(r.headline.why).toContain('8.0 fewer than the average of the 2 markets you track (28.0)')
    expect(r.headline.why).toContain('Dallas leads')
    expect(r.headline.why).toContain('200 more than last month')
    expect(r.rows[0].own).toBe(true)
  })
  it('reads tracked markets fail-soft', () => {
    expect(readTrackedMarkets(null)).toEqual([])
    expect(readTrackedMarkets({ trackedMarkets: ['19100', { cbsa: '34980' }, 'x', '19100'] })).toEqual(['19100', '34980'])
  })
})

describe('employer report', () => {
  it('withholds a lone small employer and one more', () => {
    const r = buildEmployerReport([{ name: 'A', connected: true, applicants: 30, relocating: 12, prevApplicants: 0 }, { name: 'B', connected: true, applicants: 4, relocating: 0, prevApplicants: 0 }, { name: 'C', connected: true, applicants: 15, relocating: 0, prevApplicants: 0 }], periodsFor('employer', NOW).current)
    expect(r.rows.map((x) => x.applicants.value)).toEqual([30, null, null])
  })
  it('withholds small employers and their relocating counts', () => {
    const r = buildEmployerReport(
      [
        { name: 'Humana', connected: true, applicants: 30, relocating: 12, prevApplicants: 20 },
        { name: 'GE Appliances', connected: true, applicants: 4, relocating: 1, prevApplicants: 0 },
        { name: 'Norton Healthcare', connected: true, applicants: 3, relocating: 2, prevApplicants: 0 },
        { name: 'UPS', connected: true, applicants: 15, relocating: 0, prevApplicants: 10 },
        { name: 'Brown-Forman', connected: false, applicants: 0, relocating: 0, prevApplicants: 0 },
      ],
      periodsFor('employer', NOW).current,
    )
    expect(r.rows[0]).toMatchObject({ name: 'Humana', relocatingShare: 0.4 })
    expect(r.rows.find((x) => x.name === 'GE Appliances')!.applicants.text).toBe('Fewer than 10')
    expect(r.headline.value).toBe('52')
    expect(r.headline.why).toContain('Humana')
  })
})

describe('incoming talent (attraction dashboard)', () => {
  const { current, prior } = periodsFor('attraction', NOW)
  const demand = [{ skill: 'SQL', group: 'AI and data' as const, postings: 50, share: 0.5 }, { skill: 'Excel', group: 'Tools and systems' as const, postings: 30, share: 0.3 }]
  const inc = (n: number, over: Partial<IncomingPerson>): IncomingPerson[] =>
    Array.from({ length: n }, () => ({ joinedAt: d('2026-11-20'), market: '19100', intent: 'yes', timing: 'Within 3 months', household: 2, keywords: ['SQL'], field: 'Finance', ...over }) as IncomingPerson)
  const markets = [{ key: '19100', name: 'Dallas-Fort Worth' }, { key: '34980', name: 'Nashville' }]

  it('counts only people from outside the region, never residents', () => {
    const r = buildAttraction([...inc(12, {}), ...inc(30, { market: REGION })], markets, demand, current, prior)
    expect(r.headline.value).toBe('12')
    expect(r.empty).toBe(false)
    const dallas = r.byMarket.find((m) => m.key === '19100')!
    expect(dallas.signups.text).toBe('12')
    expect(dallas.households.text).toBe('12')
    expect(dallas.people.text).toBe('24')
    expect(r.skills.find((s) => s.skill === 'SQL')!.incomingShare).toBe(1)
  })
  it('withholds small markets and shows the empty state with a labeled sample before month 1', () => {
    const r = buildAttraction(inc(4, { market: '34980' }), markets, demand, current, prior)
    expect(r.empty).toBe(true)
    expect(r.headline.value).toBe('Fewer than 10')
    expect(r.skills).toEqual([])
    const s = sampleAttraction(markets, demand, current, prior)
    expect(s.sample).toBe(true)
    expect(s.empty).toBe(false)
  })
  it('reads move plans however the profile stores them', () => {
    expect(readIntent('Yes, planning', false)).toBe('yes')
    expect(readIntent('considering', false)).toBe('maybe')
    expect(readIntent(null, true)).toBe('maybe')
    expect(readIntent(undefined, false)).toBeNull()
    expect(timingBucket('0-3 months')).toBe('Within 3 months')
    expect(timingBucket('3-6 months')).toBe('3 to 6 months')
    expect(timingBucket('6-12 months')).toBe('6 to 12 months')
    expect(timingBucket('not sure')).toBe('Later or not sure')
    expect(readHousehold('3')).toBe(3)
    expect(readHousehold(40)).toBeNull()
  })
})
