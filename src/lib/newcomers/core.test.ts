import { describe, expect, it } from 'vitest'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import catalog from '@/lib/benefits/catalog.json'
import {
  CSV_TEMPLATE, buildSuggestions, introTodo, moveItem, normalizeDate, normalizeUrl, parseCsvRows, parseNewcomerCsv, publishedView, validateIntro, validateItem,
  type CatalogRow, type NewcomerItem, type Region,
} from './core'

const today = new Date('2026-12-21T12:00:00Z')

describe('validateItem', () => {
  it('accepts a full incentive and cleans it', () => {
    const v = validateItem({ kind: 'incentive', level: 'City', title: '  Down payment   help ', amount: 'Up to $25,000', url: 'louisvilleky.gov/housing', verifiedOn: '12/20/2026', active: 'yes' }, today)
    expect(v).toEqual({ ok: true, value: { kind: 'incentive', level: 'city', title: 'Down payment help', whoQualifies: null, amount: 'Up to $25,000', url: 'https://louisvilleky.gov/housing', verifiedOn: '2026-12-20', active: true } })
  })
  it('is unpublished unless asked', () => {
    const v = validateItem({ kind: 'incentive', level: 'state', title: 'x' }, today)
    expect(v.ok && v.value.active).toBe(false)
  })
  it('needs a title, a level and a real link and date', () => {
    expect(validateItem({ level: 'city' }, today)).toMatchObject({ ok: false, error: expect.stringMatching(/title/) })
    expect(validateItem({ title: 'x', level: 'planet' }, today)).toMatchObject({ ok: false, error: expect.stringMatching(/level/) })
    expect(validateItem({ title: 'x', level: 'city', url: 'javascript:alert(1)' }, today)).toMatchObject({ ok: false, error: expect.stringMatching(/web address/) })
    expect(validateItem({ title: 'x', level: 'city', verifiedOn: '2026-02-30' }, today)).toMatchObject({ ok: false, error: expect.stringMatching(/date/) })
    expect(validateItem({ title: 'x', level: 'city', verifiedOn: '2027-06-01' }, today)).toMatchObject({ ok: false })
  })
  it('a newcomer link needs its address and defaults to other', () => {
    expect(validateItem({ kind: 'link', title: 'Live in Lou' }, today)).toMatchObject({ ok: false, error: expect.stringMatching(/address/) })
    const v = validateItem({ kind: 'link', title: 'KentuckianaWorks', url: 'https://www.kentuckianaworks.org/' }, today)
    expect(v.ok && v.value.level).toBe('other')
  })
  it('normalizes urls and dates', () => {
    expect(normalizeUrl('ftp://x.org')).toBeNull()
    expect(normalizeUrl('localhost')).toBeNull()
    expect(normalizeDate('2026-1-5', today)).toBe('2026-01-05')
  })
})

describe('CSV import', () => {
  it('reads quoted fields, commas and line breaks', () => {
    expect(parseCsvRows('a,b\n"x, y","say ""hi""\nthere"\r\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"\nthere']])
  })
  it('imports the template and reports bad rows by spreadsheet row number', () => {
    const csv = `${CSV_TEMPLATE}employer,,,,,,\ncounty,Clark County help,,,not a url,,yes\nEmployers,JCPS relocation grant,Teachers,"$2,000-$4,000",https://teachkentucky.com/apply/,,yes\n`
    const r = parseNewcomerCsv(csv, today)
    expect(r.items.map((i) => i.title)).toEqual(['Down payment assistance', 'JCPS relocation grant'])
    expect(r.items[0]).toMatchObject({ level: 'city', amount: 'Up to $25000', verifiedOn: '2026-12-21', active: false })
    expect(r.items[1]).toMatchObject({ level: 'employer', amount: '$2,000-$4,000', active: true })
    expect(r.errors).toEqual([
      { row: 3, error: expect.stringMatching(/title/) },
      { row: 4, error: expect.stringMatching(/web address/) },
    ])
  })
  it('needs a header with a title column', () => {
    expect(parseNewcomerCsv('foo,bar\n1,2', today).errors[0].error).toMatch(/title/)
    expect(parseNewcomerCsv('', today).errors[0].error).toMatch(/empty/)
  })
})

const item = (id: string, over: Partial<NewcomerItem> = {}): NewcomerItem => ({ id, kind: 'incentive', level: 'city', title: id, whoQualifies: null, amount: null, url: 'https://x.org/', verifiedOn: null, active: true, position: 0, source: null, suggested: false, ...over })

describe('publishedView', () => {
  it('shows only items staff turned on, grouped by level with state first, links apart', () => {
    const v = publishedView([
      item('b', { level: 'employer', position: 2 }),
      item('hidden', { active: false }),
      item('a', { level: 'state', position: 3 }),
      item('c', { level: 'employer', position: 1 }),
      item('link', { kind: 'link', level: 'other' }),
      item('sug', { suggested: true, active: false }),
    ])
    expect(v.incentives.map((g) => [g.level, g.items.map((i) => i.id)])).toEqual([['state', ['a']], ['employer', ['c', 'b']]])
    expect(v.links.map((l) => l.id)).toEqual(['link'])
  })
})

describe('moveItem', () => {
  const list = [item('a', { position: 0 }), item('b', { position: 1 }), item('c', { position: 2 })]
  it('swaps with the neighbour and writes only what changed', () => {
    expect(moveItem(list, 'c', 'up')).toEqual([{ id: 'c', position: 1 }, { id: 'b', position: 2 }])
  })
  it('does nothing at the ends', () => {
    expect(moveItem(list, 'a', 'up')).toEqual([])
    expect(moveItem(list, 'c', 'down')).toEqual([])
  })
})

describe('buildSuggestions (One Louisville region)', () => {
  const region: Region = { states: ['KY'], counties: ['bullitt', 'henry', 'jefferson', 'oldham', 'shelby', 'spencer', 'trimble'].map((name) => ({ state: 'KY', name })), cities: ['louisville'] }
  const boards = [
    { id: 'KY-247', name: 'Greater Louisville Workforce Development Board', knownAs: 'KentuckianaWorks', website: 'https://www.kentuckianaworks.org/', state: 'KY', counties: ['jefferson', 'bullitt'], statewide: false },
    { id: 'KY-1', name: 'Bluegrass', knownAs: null, website: 'https://example.org/', state: 'KY', counties: ['fayette'], statewide: false },
  ]
  const s = buildSuggestions(region, { programs: RELOCATE_PROGRAMS, catalog: (catalog as unknown as { rows: CatalogRow[] }).rows, boards })
  it('every suggestion is unpublished, sourced and linked', () => {
    expect(s.length).toBeGreaterThan(2)
    for (const x of s) {
      expect(x.active).toBe(false)
      expect(x.url).toMatch(/^https?:\/\//)
      expect(x.source).toMatch(/^(relocate|catalog|board):/)
      expect(x.verifiedOn).toBeNull()
    }
  })
  it('finds Live in Lou and the workforce board as newcomer links, and leaves out other regions and closed programs', () => {
    expect(s.find((x) => x.source === 'relocate:louisville-ky')).toMatchObject({ kind: 'link', title: 'Live in Lou', amount: null })
    expect(s.find((x) => x.source === 'board:KY-247')).toMatchObject({ kind: 'link', title: 'KentuckianaWorks' })
    expect(s.some((x) => x.source === 'board:KY-1')).toBe(false)
    expect(s.some((x) => /paducah|owensboro|frankfort/i.test(x.title))).toBe(false)
    expect(s.some((x) => /floyd/i.test(x.title))).toBe(false)
  })
  it('carries amounts only as the source says them, and never one the source does not state', () => {
    const dpa = s.find((x) => /down payment/i.test(x.title))
    expect(dpa).toMatchObject({ level: 'city', amount: expect.stringMatching(/\$25,000/) })
    for (const x of s) if (x.amount) expect(x.amount).not.toMatch(/^(not stated|as shown)/i)
  })
  it('a region with no state gets nothing', () => {
    expect(buildSuggestions({ states: [], counties: [], cities: [] }, { programs: RELOCATE_PROGRAMS, catalog: [], boards })).toEqual([])
  })
})

describe('introduction requests', () => {
  it('validates name and email', () => {
    expect(validateIntro({ name: '', email: 'a@b.co' })).toMatchObject({ ok: false })
    expect(validateIntro({ name: 'Ana', email: 'nope' })).toMatchObject({ ok: false, error: expect.stringMatching(/email/) })
    expect(validateIntro({ name: ' Ana Diaz ', email: 'Ana@Example.com', note: '' })).toEqual({ ok: true, value: { name: 'Ana Diaz', email: 'ana@example.com', note: null } })
  })
  it('makes a to-do line', () => {
    expect(introTodo({ name: 'Ana', fromName: 'Chicago, IL', createdAt: new Date('2026-12-19T12:00:00Z') }, 'https://x/#intro', today)).toEqual({ title: "Answer Ana's introduction request", why: 'Moving from Chicago, IL. Asked 2 days ago from your welcome page.', href: 'https://x/#intro' })
  })
})
