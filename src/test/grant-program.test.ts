import { describe, expect, it } from 'vitest'
import { KY_TALENT_GRANT, grantPeriod, grantProgramFor, pickGrantPeriod, priorGrantPeriod } from '@/lib/workforce/grant-config'
import { checkLead, matchesTargetJob, normalizeState, parseLeadImport, qualifiedLeads, type LeadCandidate } from '@/lib/workforce/grant-leads'
import { applicationsCounted, buildGrantProgram, countyColumn, countyTable, emptyGrantInput, grantProgramCsvRows, sampleGrantInput, METRICS } from '@/lib/workforce/grant-program'
import { audienceFromForm, hasTies, isMilitary } from '@/lib/workforce/signup-audience'
import { REGIONS } from '@/lib/regions/regions'

const cfg = KY_TALENT_GRANT
const region = REGIONS.find((r) => r.slug === cfg.regionSlug)!
const d = (s: string) => new Date(`${s}T12:00:00Z`)

function lead(over: Partial<LeadCandidate> = {}): LeadCandidate {
  return { email: 'pat@example.com', source: 'board', at: d('2027-03-01'), state: 'OH', anonymous: false, consent: true, targetJob: true, audience: { ties: false, military: false, midSenior: false }, county: '21111', ...over }
}

describe('qualified lead rules', () => {
  it('counts a person outside Kentucky, in a target job, with an email and permission', () => {
    expect(checkLead(lead(), cfg)).toEqual({ lead: true })
  })
  it('each condition on its own', () => {
    expect(checkLead(lead({ email: null }), cfg)).toEqual({ lead: false, miss: 'no_email' })
    expect(checkLead(lead({ email: 'not-an-email' }), cfg)).toEqual({ lead: false, miss: 'no_email' })
    expect(checkLead(lead({ consent: false }), cfg)).toEqual({ lead: false, miss: 'no_consent' })
    expect(checkLead(lead({ state: null }), cfg)).toEqual({ lead: false, miss: 'no_location' })
    expect(checkLead(lead({ state: 'KY' }), cfg)).toEqual({ lead: false, miss: 'in_state' })
    expect(checkLead(lead({ state: 'Kentucky' }), cfg)).toEqual({ lead: false, miss: 'in_state' })
    expect(checkLead(lead({ targetJob: false }), cfg)).toEqual({ lead: false, miss: 'not_target' })
  })
  it('a target audience stands in for a target job', () => {
    for (const audience of [{ ties: true, military: false, midSenior: false }, { ties: false, military: true, midSenior: false }, { ties: false, military: false, midSenior: true }]) {
      expect(checkLead(lead({ targetJob: false, audience }), cfg).lead).toBe(true)
    }
  })
  it('an anonymous person is never a lead, even with every other condition', () => {
    expect(checkLead(lead({ anonymous: true }), cfg)).toEqual({ lead: false, miss: 'anonymous' })
    expect(qualifiedLeads([lead({ anonymous: true })], cfg)).toHaveLength(0)
  })
  it('no consent is never a lead', () => {
    expect(qualifiedLeads([lead({ consent: false, audience: { ties: true, military: true, midSenior: true } })], cfg)).toHaveLength(0)
  })
  it('dedupes by lower-case email across sources: the earliest qualifying record keeps the lead', () => {
    const out = qualifiedLeads([
      lead({ email: 'Pat@Example.com', source: 'agency', at: d('2027-04-01') }),
      lead({ email: 'pat@example.com', source: 'campaign', at: d('2027-03-01') }),
      lead({ email: 'pat@example.com', source: 'board', at: d('2027-02-15'), consent: false }),
      lead({ email: 'sam@example.com' }),
    ], cfg)
    expect(out.map((l) => [l.email, l.source])).toEqual([['pat@example.com', 'campaign'], ['sam@example.com', 'board']])
  })
  it('matches target titles and industries from the config lists', () => {
    expect(matchesTargetJob(['Senior Process Engineer'], [], cfg)).toBe(true)
    expect(matchesTargetJob(['Distribution Center Manager'], [], cfg)).toBe(true)
    expect(matchesTargetJob(['Laboratory Technician'], [], cfg)).toBe(true)
    expect(matchesTargetJob(['Registered Nurse'], [], cfg)).toBe(false)
    expect(matchesTargetJob(['Accountant'], ['Automotive & Mobility'], cfg)).toBe(true)
    expect(matchesTargetJob([null, ''], [null], cfg)).toBe(false)
  })
  it('reads states by code or name', () => {
    expect(normalizeState('oh')).toBe('OH')
    expect(normalizeState('Texas')).toBe('TX')
    expect(normalizeState('Ontario')).toBeNull()
  })
})

describe('sign-up audience answers', () => {
  it('reads military and ties, "none" alone', () => {
    const f = (o: Record<string, string>) => (k: string) => o[k] ?? null
    expect(audienceFromForm(f({ audienceMilitary: 'military_spouse', audienceTies: 'grew_up,family' }), 'KY')).toEqual({ military: 'military_spouse', ties: ['grew_up', 'family'], tiesState: 'KY' })
    expect(audienceFromForm(f({ audienceTies: 'school,none' }), 'KY').ties).toEqual(['none'])
    expect(audienceFromForm(f({ audienceMilitary: 'general' }), 'KY')).toEqual({ military: null, ties: [], tiesState: null })
    expect(isMilitary('service_member')).toBe(true)
    expect(isMilitary('neither')).toBe(false)
    expect(hasTies(['none'])).toBe(false)
    expect(hasTies(['school'])).toBe(true)
  })
})

describe('lead import', () => {
  const head = 'email,name,state,target job or audience,consent,source\n'
  it('validates rows, rejects generic mailboxes, keeps rows without consent as not-a-lead, dedupes by email', () => {
    const csv = head + [
      'ana@example.com,Ana,OH,Mechanical Engineer,yes,Agency form',
      'ANA@example.com,Ana again,OH,Engineer,yes,Agency form',
      'info@example.com,,TX,Engineer,yes,',
      'ben@example.com,Ben,Ontario,Engineer,yes,',
      'cy@example.com,Cy,TX,Engineer,maybe,',
      'dee@example.com,Dee,TX,Engineer,no,',
      'eve@example.com,Eve,KY,Engineer,yes,',
      'old@example.com,Old,GA,Veteran,yes,',
      'fay@example.com,Fay,GA,Military spouse,yes,',
      'not an email,,,,,',
    ].join('\n')
    const r = parseLeadImport(csv, cfg, new Set(['old@example.com']))
    expect(r.fileError).toBeUndefined()
    expect(r.rows.map((x) => [x.email, x.isLead])).toEqual([['ana@example.com', true], ['dee@example.com', false], ['eve@example.com', false], ['fay@example.com', true]])
    expect(r.rows.find((x) => x.email === 'dee@example.com')!.reason).toBe('No permission to follow up')
    expect(r.duplicates).toBe(2)
    expect(r.leads).toBe(2)
    expect(r.errors.map((e) => e.line)).toEqual([4, 5, 6, 11])
  })
  it('refuses a file without an email column', () => {
    expect(parseLeadImport('name,state\nAna,OH', cfg, new Set()).fileError).toMatch(/email/)
  })
})

describe('periods', () => {
  it('has the state report boundaries, inclusive of the last day', () => {
    const [p1, p2, p3] = cfg.periods.map(grantPeriod)
    expect(p1.from.toISOString().slice(0, 10)).toBe('2027-02-01')
    expect(p1.to.toISOString().slice(0, 10)).toBe('2027-08-31')
    expect(p2.from.getTime()).toBe(p1.to.getTime())
    expect(p2.to.toISOString().slice(0, 10)).toBe('2028-03-02')
    expect(p3.from.getTime()).toBe(p2.to.getTime())
    expect(p3.to.toISOString().slice(0, 10)).toBe('2028-08-01')
  })
  it('picks the asked period, else the one holding today, else the first or last', () => {
    expect(pickGrantPeriod(cfg, '2028-03', d('2026-12-24')).key).toBe('2028-03')
    expect(pickGrantPeriod(cfg, null, d('2026-12-24')).key).toBe('2027-08')
    expect(pickGrantPeriod(cfg, null, new Date('2027-08-30T23:59:00Z')).key).toBe('2027-08')
    expect(pickGrantPeriod(cfg, null, new Date('2027-08-31T00:00:00Z')).key).toBe('2028-03')
    expect(pickGrantPeriod(cfg, 'nope', d('2029-01-01')).key).toBe('2028-final')
    expect(priorGrantPeriod(cfg, grantPeriod(cfg.periods[1])).key).toBe('2027-08')
  })
  it('applies to One Louisville through its region', () => {
    expect(grantProgramFor({ slug: region.ownerSlug!, orgType: 'ECONOMIC_DEVELOPMENT', enabledFeatures: {} })?.key).toBe(cfg.key)
    expect(grantProgramFor({ slug: 'someone-else', orgType: 'COLLEGE', enabledFeatures: {} })).toBeNull()
  })
})

describe('county breakout', () => {
  it('marks the grant counties with a subtotal and the region total', () => {
    const m = (pairs: [string | null, number][]) => new Map(pairs)
    const counts = Object.fromEntries(METRICS.map((x) => [x.key, m([['21111', 40], ['21029', 12], ['21093', 11], ['21179', 10], ['21211', 15], ['21185', 20], [null, 13]])])) as Parameters<typeof countyTable>[0]
    const t = countyTable(counts, region, cfg)
    expect(t.rows.slice(0, 5).map((r) => r.kind)).toEqual(['grant', 'grant', 'grant', 'grant', 'grant'])
    expect(t.rows[0].name).toBe('Jefferson County, KY')
    const sub = t.rows.find((r) => r.kind === 'grant_subtotal')!
    expect(sub.cells.leads.text).toBe('88')
    expect(t.rows.find((r) => r.kind === 'total')!.cells.leads.text).toBe('121')
    expect(t.rows.find((r) => r.kind === 'no_county')!.cells.leads.text).toBe('13')
  })
  it('never prints under 10, and withholds a second cell so one cannot be worked out', () => {
    const c = countyColumn([40, 4, 20, 30, 25], [50, 60], 12)
    expect(c.grant.map((x) => x.text)).toEqual(['40', 'Fewer than 10', 'Withheld', '30', '25'])
    expect(c.subtotal.text).toBe('119')
    // A withheld subtotal hides one more cell among the rest.
    const c2 = countyColumn([3, 0, 0, 0, 0], [50, 60], 12)
    expect(c2.subtotal.text).toBe('Fewer than 10')
    expect([...c2.others, c2.noCounty].filter((x) => x.value === null)).toHaveLength(1)
    expect(c2.total.text).toBe('125')
  })
  it('staff screens may use the staff threshold', () => {
    expect(countyColumn([6, 7, 8, 9, 10], [], 0, 5).grant.map((x) => x.text)).toEqual(['6', '7', '8', '9', '10'])
  })
})

describe('application lines and the report', () => {
  it('chooses what counts toward the goal from one setting', () => {
    expect(applicationsCounted({ applicationsCount: 'both' }, 30, 70)).toBe(100)
    expect(applicationsCounted({ applicationsCount: 'board' }, 30, 70)).toBe(30)
    expect(applicationsCounted({ applicationsCount: 'clicks' }, 30, 70)).toBe(70)
  })
  it('builds the honest application lines (a confirmed click is one of the clicks), goals from the grant start, and leads by source', () => {
    const input = emptyGrantInput()
    const p1 = grantPeriod(cfg.periods[0])
    for (let i = 0; i < 12; i++) input.applications.push({ at: d('2027-03-01'), title: 'Engineer', county: '21111' })
    input.clicks.push({ day: d('2027-03-02'), title: 'Engineer', county: '21111', clicks: 50, applyClicks: 20 })
    input.clicks.push({ day: d('2027-09-02'), title: 'Engineer', county: '21111', clicks: 50, applyClicks: 99 })
    for (let i = 0; i < 11; i++) input.leads.push(lead({ email: `p${i}@example.com`, source: 'campaign' }))
    input.leads.push(lead({ email: 'anon@example.com', anonymous: true }))
    const r = buildGrantProgram(input, cfg, region, p1, { now: d('2027-12-01') })
    expect(r.applications.map((l) => [l.key, l.cell.text])).toEqual([['board_applications', '12'], ['apply_clicks', '20'], ['confirmed', '0'], ['counted', '32']])
    expect(r.goals.applications.count.text).toBe('32')
    expect(r.goals.leads.count.text).toBe('11')
    expect(r.leads.bySource.find((s) => s.key === 'campaign')!.cell.text).toBe('11')
    expect(r.leads.bySource.find((s) => s.key === 'board')!.cell.text).toBe('0')
    expect(r.topTitles).toEqual([{ name: 'Engineer', cell: { value: 70, text: '70' } }])
    expect(grantProgramCsvRows(r).some((x) => x.section === 'By county' && x.item === 'Grant counties')).toBe(true)
  })
  it('demo sample figures are labeled and land near the goals by the end of the grant', () => {
    const final = grantPeriod(cfg.periods[2])
    const span = { from: d('2027-02-01'), to: final.to }
    const r = buildGrantProgram(sampleGrantInput(region, span.from, span.to), cfg, region, final, { sample: true, now: d('2028-09-01') })
    expect(r.sample).toBe(true)
    expect(r.goals.applications.count.value!).toBeGreaterThan(400)
    expect(r.goals.leads.count.value!).toBeGreaterThan(800)
    // The same day gives the same sample whatever window is asked for.
    const a = sampleGrantInput(region, d('2027-03-01'), d('2027-03-02'))
    const b = sampleGrantInput(region, d('2027-02-01'), d('2027-04-01'))
    const day = a.clicks[0].day.getTime()
    expect(b.clicks.filter((c) => c.day.getTime() === day)).toEqual(a.clicks.filter((c) => c.day.getTime() === day))
  })
})
