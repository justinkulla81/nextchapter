import { describe, expect, it } from 'vitest'
import {
  OTHER, REGION, UNKNOWN, REPORTS, buildActivityReport, buildBoardSummary, buildGrantReport, csvRows, gapLine, monthPeriod, originFrom, originSplit, quarterPeriod, type PersonRow,
} from '@/lib/workforce/edo-reports'
import { PLAN_ITEMS, completeItemForReport, completeItemForTab, completeMode, planItemsIn } from '@/lib/regions/plan-items'
import { getWorkspace, tabForOrgType } from '@/lib/higher-ed/workspaces'

const NOW = new Date('2026-12-21T12:00:00Z')
const d = (s: string) => new Date(`${s}T12:00:00Z`)
function person(over: Partial<PersonRow> = {}): PersonRow {
  return { listedAt: d('2026-12-01'), joinedAt: d('2026-12-02'), market: REGION, openToMove: false, firstResumeAt: null, applications: [], landedAt: null, ...over }
}
const many = (n: number, over: Partial<PersonRow>) => Array.from({ length: n }, () => person(over))

describe('movers, returners and locals', () => {
  it('reads what the person said at sign-up', () => {
    expect(originFrom({ market: OTHER, comeHome: true, intent: null })).toBe('returner')
    expect(originFrom({ market: REGION, comeHome: true, intent: 'yes' })).toBe('returner')
    expect(originFrom({ market: REGION, comeHome: false, intent: 'yes' })).toBe('mover')
    expect(originFrom({ market: REGION, comeHome: false, intent: 'no' })).toBe('local')
    expect(originFrom({ market: '31140', comeHome: false, intent: null })).toBe('mover')
    expect(originFrom({ market: UNKNOWN, comeHome: false, intent: null })).toBe('unknown')
    // "Have you lived in the <region> area before?": yes makes a returner; no or skipped keeps the rule before it.
    expect(originFrom({ market: OTHER, comeHome: false, intent: 'yes', livedBefore: 'yes' })).toBe('returner')
    expect(originFrom({ market: OTHER, comeHome: false, intent: 'maybe', livedBefore: 'yes' })).toBe('returner')
    expect(originFrom({ market: OTHER, comeHome: false, intent: 'yes', livedBefore: 'no' })).toBe('mover')
    expect(originFrom({ market: OTHER, comeHome: false, intent: 'yes', livedBefore: null })).toBe('mover')
    expect(originFrom({ market: REGION, comeHome: false, intent: 'no', livedBefore: 'yes' })).toBe('local')
  })
  it('splits counts, and withholds both cells of a pair when one is small', () => {
    const s = originSplit([...many(20, { origin: 'mover' }), ...many(12, { origin: 'returner' }), ...many(30, { origin: 'local' }), ...many(15, { origin: 'unknown' })])
    expect([s.mover.value, s.returner.value, s.local.value, s.unknown.value, s.outside.value, s.total.value]).toEqual([20, 12, 30, 15, 32, 77])
    const t = originSplit([...many(20, { origin: 'mover' }), ...many(3, { origin: 'returner' }), ...many(30, { origin: 'local' }), ...many(15, { origin: 'unknown' })])
    expect(t.returner.text).toBe('Fewer than 10')
    expect(t.mover.value).toBeNull()
    expect(t.mover.text).toBe('Withheld')
    expect(t.outside.value).toBe(23)
    expect(t.local.value).toBe(30)
  })
  it('is in the board summary and the grant report', () => {
    const people = [...many(12, { origin: 'mover', market: OTHER }), ...many(11, { origin: 'local' })]
    expect(buildBoardSummary(people, [], NOW).split?.outside.value).toBe(12)
    const g = buildGrantReport(people, [], monthPeriod(NOW), monthPeriod(NOW, 1))
    expect(g.split?.[0].split.local.value).toBe(11)
    expect(csvRows(g, 'grant').some((r) => r.section === 'Movers, returners and locals')).toBe(true)
  })
})

describe('monthly activity', () => {
  const links = [{ key: 'dallas', label: 'Dallas ad', market: '19100', target: null }, { key: 'comehome-uofl', label: 'Come home: UofL', market: null, target: null, partnerId: 'p1' }]
  const counts = new Map([['dallas', { visits: 300, signups: 12 }], ['comehome-uofl', { visits: 40, signups: 2 }]])
  const people = [...many(14, { origin: 'mover', market: OTHER, applications: [d('2026-12-05')] }), ...many(20, { origin: 'local' })]
  const r = buildActivityReport({ people, period: monthPeriod(NOW), prior: monthPeriod(NOW, 1), links, counts, suggested: null, boardViews: 55, trackingFrom: '2026-12-21' })
  it('counts people, applications and sources', () => {
    expect(r.headline.value).toBe('34')
    expect(r.rows.find((x) => x.key === 'applied')!.split.mover.value).toBe(14)
    expect(r.applications.value).toBe(14)
    expect(r.sources.map((s) => s.key)).toEqual(['dallas', 'come-home', 'board'])
    // Sign-ups not credited to a link: 34 - 12 - 2.
    expect(r.sources.find((s) => s.key === 'board')!.signups.value).toBe(20)
  })
  it('exports the quarterly CSV with the split as columns', () => {
    const rows = csvRows(r, 'activity')
    expect(rows[0]).toMatchObject({ item: 'Signed up', movers: '14', locals: '20' })
    expect(rows.some((x) => x.item === 'Views of jobs posted through your board' && x.visits === 55)).toBe(true)
  })
  it('shows board visitors by source, not split, and puts them in the CSV', () => {
    const v = buildActivityReport({ people, period: monthPeriod(NOW), prior: monthPeriod(NOW, 1), links, counts, suggested: null, boardViews: null, trackingFrom: '2026-12-21', boardVisits: [{ source: 'search', visits: 40 }, { source: 'link:dallas', visits: 90 }, { source: 'site:liveinlou.com', visits: 15 }, { source: 'direct', visits: 0 }] })
    expect(v.boardVisitors!.total).toBe(145)
    expect(v.boardVisitors!.rows.map((x) => x.label)).toEqual(['Campaign link: Dallas ad', 'Search engines', 'liveinlou.com'])
    const rows = csvRows(v, 'activity').filter((x) => x.section === 'Board visitors')
    expect(rows.map((x) => x.visits)).toEqual([90, 40, 15, 145])
    expect(rows.every((x) => x.movers === null)).toBe(true)
    expect(r.boardVisitors).toBeNull()
  })
  it('has quarters for the state report', () => {
    expect(quarterPeriod(NOW).from.toISOString().slice(0, 10)).toBe('2026-10-01')
    expect(quarterPeriod(NOW, 1).label).toMatch(/^Q3 2026/)
    expect(quarterPeriod(new Date('2027-02-01T00:00:00Z'), 1).label).toMatch(/^Q4 2026/)
  })
  it('the gap line counts people who say they are moving here', () => {
    const g = gapLine([...many(11, { movingHere: true }), ...many(5, {})], monthPeriod(NOW), null)
    expect(g.saying.value).toBe(11)
    expect(g.confirmed).toBeNull()
  })
})

describe('the plan list', () => {
  it('has three columns and the owner’s items', () => {
    expect(planItemsIn('asked').map((i) => i.key)).toEqual(['board', 'alerts', 'setup'])
    expect(planItemsIn('included').some((i) => i.key === 'member-value' && i.href === 'hub/membervalue')).toBe(true)
    expect(planItemsIn('included').some((i) => i.key === 'founding-partner')).toBe(true)
    expect(planItemsIn('complete').length).toBe(5)
    // Owner, 2026-12-21: recruiting where the layoffs are is included with the board, not Complete.
    expect(planItemsIn('included').find((i) => i.key === 'recruit-layoffs')?.label).toBe('Recruiting where the layoffs are')
    expect(new Set(PLAN_ITEMS.map((i) => i.key)).size).toBe(PLAN_ITEMS.length)
  })
  it('sorts every report into one level', () => {
    const advanced = REPORTS.filter((r) => completeItemForReport(r.key)).map((r) => r.key)
    expect(advanced.sort()).toEqual(['employer', 'grant', 'movers'])
    expect(completeItemForReport('partner')?.key).toBe('jobs-report')
    expect(completeItemForReport('recruiting')).toBeNull()
    expect(completeItemForReport('activity')).toBeNull()
  })
  it('gates Complete pages that exist', () => {
    for (const i of PLAN_ITEMS) for (const t of i.tabs ?? []) {
      const [ws, tab] = t.split(':')
      expect(getWorkspace(ws)?.tabs.some((x) => x.key === tab), t).toBe(true)
    }
    expect(completeItemForTab('hub', 'newcomers')?.key).toBe('newcomers')
    expect(completeItemForTab('hub', 'region')).toBeNull()
  })
  it('shows everything on a demo, previews on a real organization without Complete, and leaves other organizations alone', () => {
    const base = { plan: 'PAID', orgType: 'ECONOMIC_DEVELOPMENT', enabledFeatures: {} }
    expect(completeMode({ ...base, isDemo: true })).toBe('demo')
    expect(completeMode({ ...base, isDemo: false })).toBe('off')
    expect(completeMode({ ...base, isDemo: false, enabledFeatures: { partnerPackage: 'complete' } })).toBe('on')
    expect(completeMode({ ...base, isDemo: false, orgType: 'WORKFORCE_BOARD' })).toBe('na')
    expect(completeMode({ ...base, isDemo: false, orgType: 'COLLEGE' })).toBe('na')
  })
  it('gates a chamber exactly as an economic development organization', () => {
    const base = { plan: 'PAID', orgType: 'CHAMBER', enabledFeatures: {} }
    expect(completeMode({ ...base, isDemo: true })).toBe('demo')
    expect(completeMode({ ...base, isDemo: false })).toBe('off')
    expect(completeMode({ ...base, isDemo: false, enabledFeatures: { partnerPackage: 'complete' } })).toBe('on')
  })
  it('shows "Your plan" to chambers and economic development organizations only', () => {
    const plan = getWorkspace('wfhub')?.tabs.find((t) => t.key === 'plan')
    expect(plan).toBeTruthy()
    expect(tabForOrgType(plan!, 'CHAMBER')).toBe(true)
    expect(tabForOrgType(plan!, 'ECONOMIC_DEVELOPMENT')).toBe(true)
    expect(tabForOrgType(plan!, 'WORKFORCE_BOARD')).toBe(false)
    expect(tabForOrgType(plan!, 'COLLEGE')).toBe(false)
    expect(tabForOrgType(plan!, 'COMMUNITY_ORG')).toBe(false)
  })
})
