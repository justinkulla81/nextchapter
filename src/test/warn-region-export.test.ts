import { describe, expect, it } from 'vitest'
import {
  EXPORT_COLUMNS, countyKey, exportCsv, layoffPageListed, noticeCountyKeys, noticeInRegion, parseDateRange, parseRegionInput, regionFromProfileAreas, toExportRow,
  type NoticeForExport, type RegionArea,
} from '@/lib/warn/region-export-rules'

const louisville: RegionArea[] = regionFromProfileAreas([
  { state: 'KY', counties: ['jefferson', 'oldham', 'bullitt'] },
  { state: 'in', counties: ['clark', 'floyd'] },
])

describe('county keys', () => {
  it('reads "Jefferson County", "jefferson" and "St. Louis" the same way', () => {
    expect(countyKey('Jefferson County')).toBe('jefferson')
    expect(countyKey(' jefferson ')).toBe('jefferson')
    expect(countyKey('St. Louis')).toBe('stlouis')
    expect(countyKey('East Baton Rouge Parish')).toBe('eastbatonrouge')
  })
  it('splits a filing that lists several counties', () => {
    expect(noticeCountyKeys('Jefferson, Oldham & Bullitt')).toEqual(['jefferson', 'oldham', 'bullitt'])
    expect(noticeCountyKeys(null)).toEqual([])
  })
})

describe('noticeInRegion', () => {
  it('matches a notice in a region county, in either state', () => {
    expect(noticeInRegion({ state: 'KY', county: 'Jefferson' }, louisville)).toBe(true)
    expect(noticeInRegion({ state: 'IN', county: 'Clark County' }, louisville)).toBe(true)
  })
  it('leaves out other counties, other states, and notices with no county or state', () => {
    expect(noticeInRegion({ state: 'KY', county: 'Madison' }, louisville)).toBe(false)
    expect(noticeInRegion({ state: 'KY', county: 'Out of the State County' }, louisville)).toBe(false)
    expect(noticeInRegion({ state: 'OH', county: 'Jefferson' }, louisville)).toBe(false)
    expect(noticeInRegion({ state: 'KY', county: null }, louisville)).toBe(false)
    expect(noticeInRegion({ state: null, county: 'Jefferson' }, louisville)).toBe(false)
  })
  it('takes the whole state when the area lists no counties', () => {
    expect(noticeInRegion({ state: 'ky', county: null }, [{ state: 'KY', counties: [] }])).toBe(true)
  })
})

describe('parseRegionInput', () => {
  it('defaults to the organization region', () => {
    const r = parseRegionInput('', '', louisville)
    expect(r).toEqual({ ok: true, areas: louisville })
  })
  it('narrows to the counties asked for, dropping a state none of them apply to', () => {
    const r = parseRegionInput('KY, IN', 'Jefferson County', louisville)
    expect(r).toEqual({ ok: true, areas: [{ state: 'KY', counties: ['jefferson'] }] })
  })
  it('reads a state-prefixed county', () => {
    const r = parseRegionInput('ky,in', 'IN:Floyd, oldham', louisville)
    expect(r).toEqual({ ok: true, areas: [{ state: 'KY', counties: ['oldham'] }, { state: 'IN', counties: ['floyd'] }] })
  })
  it('refuses a state or county outside the region', () => {
    expect(parseRegionInput('OH', '', louisville)).toMatchObject({ ok: false })
    expect(parseRegionInput('KY', 'Madison', louisville)).toMatchObject({ ok: false, error: 'None of those counties are in your region.' })
  })
  it('refuses a bad state code and needs a state when there is no region', () => {
    expect(parseRegionInput('Kentucky', '', null)).toMatchObject({ ok: false })
    expect(parseRegionInput('', '', null)).toMatchObject({ ok: false })
  })
  it('gives an admin any state, whole or by county', () => {
    expect(parseRegionInput('ca, tx', '', null)).toEqual({ ok: true, areas: [{ state: 'CA', counties: [] }, { state: 'TX', counties: [] }] })
    expect(parseRegionInput('CA', 'Los Angeles', null)).toEqual({ ok: true, areas: [{ state: 'CA', counties: ['losangeles'] }] })
  })
})

describe('parseDateRange', () => {
  const now = new Date('2026-12-10T12:00:00Z')
  it('defaults to the last 90 days', () => {
    const r = parseDateRange(null, null, now)
    expect(r.ok && r.range.to).toEqual(now)
    expect(r.ok && Math.round((r.range.to.getTime() - r.range.from.getTime()) / 86_400_000)).toBe(90)
  })
  it('takes the whole of the end day', () => {
    const r = parseDateRange('2026-09-01', '2026-09-30', now)
    expect(r.ok && r.range.from.toISOString()).toBe('2026-09-01T00:00:00.000Z')
    expect(r.ok && r.range.to.toISOString()).toBe('2026-09-30T23:59:59.999Z')
  })
  it('refuses bad dates, a backwards range and a range over three years', () => {
    expect(parseDateRange('09/01/2026', null, now).ok).toBe(false)
    expect(parseDateRange('2026-10-01', '2026-09-01', now).ok).toBe(false)
    expect(parseDateRange('2020-01-01', '2026-01-01', now).ok).toBe(false)
  })
})

describe('export rows and CSV', () => {
  const notice: NoticeForExport = {
    id: 'n1', employer: 'Acme, "Widgets" Inc', companyName: 'Acme', state: 'KY', county: 'Jefferson', address: '1 Main St\nLouisville',
    noticeDate: new Date('2026-11-02T00:00:00Z'), effectiveDate: null, employees: 120, layoffType: 'Closure', workCollar: 'white',
    industry: '=HYPERLINK("x")', sourceUrl: 'javascript:alert(1)', pageUrl: 'https://launchyournextchapter.com/layoffs/company/acme',
  }
  it('maps a notice to the export columns, keeping only http(s) source links', () => {
    const row = toExportRow(notice)
    expect(Object.keys(row)).toEqual(EXPORT_COLUMNS)
    expect(row.notice_date).toBe('2026-11-02')
    expect(row.effective_date).toBeNull()
    expect(row.source_url).toBeNull()
    expect(row.nextchapter_url).toBe('https://launchyournextchapter.com/layoffs/company/acme')
  })
  it('quotes commas, quotes and newlines and neutralizes formulas', () => {
    const csv = exportCsv([toExportRow(notice)])
    const [header, ...rest] = csv.split('\r\n')
    expect(header).toBe(EXPORT_COLUMNS.join(','))
    const body = rest.join('\r\n')
    expect(body).toContain('"Acme, ""Widgets"" Inc"')
    expect(body).toContain('"1 Main St\nLouisville"')
    expect(body).toContain(`"'=HYPERLINK(""x"")"`)
  })
  it('writes the header row alone when nothing matched', () => {
    expect(exportCsv([])).toBe(EXPORT_COLUMNS.join(','))
  })
  it('links the public layoff page only for state filings that are on it', () => {
    expect(layoffPageListed({ source: 'WARN_FILING', state: 'KY', sourceUrl: 'https://kcc.ky.gov/x.pdf' })).toBe(true)
    expect(layoffPageListed({ source: 'MANUAL_ANNOUNCEMENT', state: 'KY', sourceUrl: null })).toBe(false)
    expect(layoffPageListed({ source: 'WARN_FILING', state: null, sourceUrl: null })).toBe(false)
    expect(layoffPageListed({ source: 'WARN_FILING', state: 'CA', sourceUrl: 'https://layoffs.fyi/x' })).toBe(false)
  })
})
