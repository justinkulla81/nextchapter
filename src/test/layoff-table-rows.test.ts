import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { toTableRow, type TrackerRow } from '@/lib/warn/public-tracker'

const row: TrackerRow = {
  key: 'k1', employer: 'Acme', state: 'TX', county: 'Travis', workers: 120, sites: 2, noticeDate: 'Dec 1, 2026',
  effectiveDate: 'Jan 30, 2027', type: 'Layoff', sourceUrl: 'https://example.com/a', origin: 'state', sourceLabel: 'State record',
  alsoReported: true, unconfirmed: false, country: 'US', industry: 'Technology', companySlug: 'acme', roles: ['Engineers'],
  division: null, sources: [{ label: 'State record', url: 'https://example.com/a' }], href: '/layoffs/company/acme',
}

describe('the rows the /layoffs table gets in the browser', () => {
  it('carries only the fields the table reads, not the duplicate source link or server-only flags', () => {
    const t = toTableRow(row)
    expect(Object.keys(t).sort()).toEqual(
      ['country', 'county', 'division', 'effectiveDate', 'employer', 'href', 'industry', 'key', 'noticeDate', 'roles', 'sites',
        'sources', 'state', 'type', 'unconfirmed', 'workers'],
    )
    expect(t.sources).toEqual(row.sources)
    expect(JSON.stringify(t)).not.toContain('companySlug')
  })
})
