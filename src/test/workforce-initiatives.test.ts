import { describe, expect, it } from 'vitest'
import { initiativeKey, leadContact, parseResearch, sameInitiative, scoreInitiative, type InitiativeContact } from '@/lib/workforce/initiatives-core'

const reply = `{"initiatives": [
 {"kind":"talent attraction","name":"Ascend West Virginia","sponsor":"Ascend WV","level":"STATE","state":"WV","city":null,"audience":"WHITE_COLLAR",
  "summary":"Pays remote workers $12,000 to move to West Virginia towns. Targets professionals.","dollars":"$25,000,000","people":500,"status":"ACTIVE",
  "sourceUrl":"https://ascendwv.com/","sourceDate":"2025-06",
  "drivers":[{"name":"Jane Roe","title":"Director","org":"Ascend WV","orgKind":"nonprofit","role":"program","email":"info@ascendwv.com","phone":null,"linkedinUrl":"https://www.linkedin.com/company/ascendwv"},
             {"name":"Sam Poe","title":"Program officer","org":"Benedum Foundation","orgKind":"FUNDER","role":"FUNDER","email":"spoe@benedum.org","phone":null,"linkedinUrl":"https://www.linkedin.com/in/sampoe"}],
  "funders":[{"name":"Benedum Foundation","kind":"FUNDER","amount":"5000000"}],
  "money":{"kind":"open application","note":"Partners apply each spring.","deadline":"2099-04-01"},
  "servesDisplaced":false,"pitch":{"why":["1,200 jobs cut"],"opening":"Saw Ascend's new round.","ask":"A pilot seat"}},
 {"kind":"MAYOR","name":"x","sponsor":"City","sourceUrl":"not a url","summary":"too short"},
 {"kind":"GOVERNOR","name":"Made Up Program","sponsor":"Governor","sourceUrl":"","summary":"No source, so it must be dropped entirely."}],
 "signals":[{"kind":"DATA_CENTER","title":"Data center approved","url":"https://news.example.com/dc","date":"2026-01-10"},{"kind":"OTHER","title":"x","url":"https://a.com"}]}`

describe('workforce initiatives', () => {
  it('reads the reply, keeps only sourced items, never keeps a shared mailbox or a company LinkedIn page', () => {
    const { initiatives, signals } = parseResearch(reply, 'WV')
    expect(initiatives).toHaveLength(1)
    const i = initiatives[0]
    expect(i).toMatchObject({ kind: 'TALENT_ATTRACTION', level: 'STATE', audience: 'WHITE_COLLAR', dollars: 25_000_000, people: 500, status: 'ACTIVE', moneyKind: 'OPEN_APPLICATION' })
    expect(i.contacts[0]).toMatchObject({ name: 'Jane Roe', orgKind: 'NONPROFIT', role: 'PROGRAM', email: null, linkedinUrl: null })
    expect(i.contacts[1]).toMatchObject({ name: 'Sam Poe', role: 'FUNDER', email: 'spoe@benedum.org', linkedinUrl: 'https://www.linkedin.com/in/sampoe' })
    expect(i.funders[0]).toMatchObject({ name: 'Benedum Foundation', amount: 5_000_000 })
    expect(i.nextDeadline?.toISOString().slice(0, 10)).toBe('2099-04-01')
    expect(i.sourceDate?.toISOString().slice(0, 7)).toBe('2025-06')
    expect(i.pitch?.ask).toBe('A pilot seat')
    expect(signals).toHaveLength(1)
  })

  it('an empty answer is no items, not an error', () => {
    expect(parseResearch('{"initiatives": [], "signals": []}', 'OH').initiatives).toEqual([])
    expect(parseResearch('nothing found', 'OH').initiatives).toEqual([])
  })

  it('one key per initiative however it is worded, and award rounds are the same initiative', () => {
    expect(initiativeKey({ name: 'The Ascend WV Program', state: 'WV' })).toBe(initiativeKey({ name: 'Ascend WV', state: 'WV' }))
    const a = { name: 'Florida Job Growth Grant Fund', state: 'FL', sourceUrl: 'https://a.gov/x' }
    expect(sameInitiative(a, { name: 'Florida Job Growth Grant Fund – May 2026 awards', state: 'FL', sourceUrl: 'https://b.gov/y' })).toBe(true)
    expect(sameInitiative(a, { ...a, state: 'GA' })).toBe(false)
    expect(sameInitiative(a, { name: 'Louisville Tech Talent Pipeline', state: 'FL', sourceUrl: 'https://c.gov' })).toBe(false)
    expect(sameInitiative(a, { name: 'Other', state: 'FL', sourceUrl: 'https://www.a.gov/x/' })).toBe(true)
  })

  it('ranks reachable money and a named person in a mid-size, layoff-hit place above an awarded statewide program', () => {
    const now = new Date('2026-12-03')
    const person: InitiativeContact = { name: 'A B', title: 'Director', org: 'City', orgKind: 'GOVERNMENT', role: 'PROGRAM', email: 'ab@city.gov', phone: null, linkedinUrl: null, sourceUrl: null }
    const area = { laborForce: 300_000, layoffs12mo: 2000, layoffEvents12mo: 12, layoffs90d: 400, dataCenters: 2, aiConcern: 1, now }
    const good = scoreInitiative({
      audience: 'WHITE_COLLAR', status: 'ACTIVE', level: 'LOCAL', sourceDate: new Date('2026-06-01'), contacts: [person], funders: [],
      moneyKind: 'OPEN_APPLICATION', nextDeadline: new Date('2027-01-15'), servesDisplaced: true, dollars: 5_000_000,
      name: 'Mayor\'s AI Upskilling Fund', sponsor: 'City of Springfield', summary: 'An online career navigation platform for laid-off workers.',
    }, { ...area, sameSponsor: 1 })
    const weak = scoreInitiative({
      audience: 'BLUE_COLLAR', status: 'ACTIVE', level: 'STATE', sourceDate: null, contacts: [], funders: [],
      moneyKind: 'AWARDED', nextDeadline: null, servesDisplaced: false,
    }, { laborForce: 5_000_000, layoffs12mo: 0, dataCenters: 0, aiConcern: 0, now })
    expect(good.score).toBeGreaterThan(80)
    expect(weak.score).toBeLessThan(15)
    const part = (label: string) => good.parts.find((p) => p.label === label)!
    expect(part('Money we can reach').max).toBe(30)
    expect(part('High-level support').points).toBe(5)
    expect(part('Need for software').points).toBe(5)
    expect(part('Same buyer again').points).toBe(3)
    expect(part('Not too big').why).toContain('mid-size')
    expect(part('Layoffs in the community').why).toContain('12 layoffs')
    expect(good.parts.reduce((s, p) => s + p.max, 0)).toBe(100)
  })

  it('weighs funding most, then the size and number of layoffs in the community', () => {
    const now = new Date('2026-12-03')
    const base = { audience: 'WHITE_COLLAR' as const, status: 'ACTIVE' as const, level: 'LOCAL' as const, sourceDate: null, contacts: [], funders: [], nextDeadline: null, servesDisplaced: false }
    const quiet = { laborForce: 300_000, layoffs12mo: 0, dataCenters: 0, aiConcern: 0, now }
    const funded = scoreInitiative({ ...base, moneyKind: 'OPEN_APPLICATION', nextDeadline: new Date('2027-01-15'), dollars: 20_000_000 }, quiet).score
    const unfunded = scoreInitiative({ ...base, moneyKind: 'NONE' }, quiet).score
    expect(funded - unfunded).toBeGreaterThanOrEqual(28)
    const hit = scoreInitiative({ ...base, moneyKind: 'NONE' }, { ...quiet, layoffs12mo: 10_000, layoffEvents12mo: 30 }).parts.find((p) => p.label === 'Layoffs in the community')!
    const few = scoreInitiative({ ...base, moneyKind: 'NONE' }, { ...quiet, layoffs12mo: 200, layoffEvents12mo: 2 }).parts.find((p) => p.label === 'Layoffs in the community')!
    expect(hit.points).toBeGreaterThan(few.points + 8)
  })

  it('a passed RFP with a named person and white-collar fit still counts as a subcontract to pitch', () => {
    const now = new Date('2026-12-03')
    const person: InitiativeContact = { name: 'A B', title: null, org: 'City', orgKind: 'GOVERNMENT', role: 'PROGRAM', email: 'ab@city.gov', phone: null, linkedinUrl: null, sourceUrl: null }
    const area = { laborForce: 300_000, layoffs12mo: 0, dataCenters: 0, aiConcern: 0, now }
    const passed = { audience: 'WHITE_COLLAR', status: 'ACTIVE', level: 'LOCAL', sourceDate: null, funders: [] as never[], moneyKind: 'PROCUREMENT', nextDeadline: new Date('2026-10-01'), servesDisplaced: false } as const
    const withPerson = scoreInitiative({ ...passed, contacts: [person] }, area).parts.find((p) => p.label === 'Money we can reach')!
    const nobody = scoreInitiative({ ...passed, contacts: [] }, area).parts.find((p) => p.label === 'Money we can reach')!
    expect(withPerson.points).toBeGreaterThan(nobody.points * 1.8)
    expect(withPerson.why).toContain('subcontractor')
  })

  it('the person to reach is whoever runs it with an email before a funder', () => {
    const c = (name: string, role: InitiativeContact['role'], email: string | null): InitiativeContact => ({ name, title: null, org: 'o', orgKind: 'OTHER', role, email, phone: null, linkedinUrl: null, sourceUrl: null })
    expect(leadContact([c('Funder F', 'FUNDER', 'f@x.org'), c('Name Only', 'PROGRAM', null), c('Has Mail', 'CHAMPION', 'h@x.gov')])?.name).toBe('Has Mail')
    expect(leadContact([])).toBeNull()
  })
})

describe('salvaging a reply that does not parse whole', () => {
  it('keeps the good items when one is broken or the reply is cut off', async () => {
    const { salvageArray } = await import('@/lib/workforce/initiatives-core')
    const raw = 'Here you go {"initiatives": [{"name": "A \\"quoted\\" one", "x": "}"}, {"name": "bad" "oops"}, {"name": "C"}], "signals": [{"kind": "AI"}, {"kind": "cut'
    expect(salvageArray(raw, 'initiatives')).toEqual([{ name: 'A "quoted" one', x: '}' }, { name: 'C' }])
    expect(salvageArray(raw, 'signals')).toEqual([{ kind: 'AI' }])
    expect(salvageArray('no json', 'initiatives')).toEqual([])
  })
})

describe('reading JSON a model wrote loosely', () => {
  it('accepts raw line breaks inside strings and trailing commas', async () => {
    const { parseResearch } = await import('@/lib/workforce/initiatives-core')
    const raw = `{"initiatives": [{"kind": "OTHER", "name": "Target Huron RISE Initiative", "sponsor": "Target Huron Economic Development",
      "level": "LOCAL", "state": "MI", "sourceUrl": "https://example.org/rise", "summary": "Retraining for laid-off
office workers, two cohorts a year.", "drivers": [],}], "signals": [],}`
    const out = parseResearch(raw, 'MI')
    expect(out.initiatives.map((i) => i.name)).toEqual(['Target Huron RISE Initiative'])
    expect(out.initiatives[0].summary).toContain('laid-off office workers')
  })
})

describe('an answer that started over after a pause', () => {
  it('reads the last whole copy', async () => {
    const { parseResearch } = await import('@/lib/workforce/initiatives-core')
    const item = (n: string) => `{"kind": "GOVERNOR", "name": "${n}", "sponsor": "Governor's office", "level": "STATE", "state": "WV", "sourceUrl": "https://example.org/${n.length}", "summary": "A state program for laid-off workers.", "drivers": []}`
    const raw = `{"initiatives": [${item('Broken first copy')}, {"kind": "OTHER", "name": "cut off here` + `{"initiatives": [${item('Ascend WV')}, ${item('WorkFIRST Taskforce')}], "signals": []}`
    expect(parseResearch(raw, 'WV').initiatives.map((i) => i.name)).toEqual(['Ascend WV', 'WorkFIRST Taskforce'])
  })
})
