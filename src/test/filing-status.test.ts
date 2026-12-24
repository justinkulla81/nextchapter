import { describe, expect, it, vi } from 'vitest'
import { readFilingStatus, retiredFilings, type FilingRow } from '@/lib/warn/filing-status'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

const row = (id: string, employer: string, notice: string, employees: number | null, effective: string | null = null, address = 'Glen Flora'): FilingRow => ({
  id, employer, state: 'WI', noticeDate: new Date(notice), effectiveDate: effective ? new Date(effective) : null, employees, county: null, address, fetchedAt: new Date('2026-10-01'),
})
const retired = (rows: FilingRow[]) => retiredFilings(rows).map((r) => r.id).sort()

describe('readFilingStatus', () => {
  it('takes the status word off the name', () => {
    const cases: [string, string, string][] = [
      ['UPDATE 2 - Artisans Inc.', 'Artisans Inc.', 'revised'],
      ['Artisans Inc. - Revision 2', 'Artisans Inc.', 'revised'],
      ['*Updated* Revvity', 'Revvity', 'revised'],
      ['UPDATE – DFS Group L.P.', 'DFS Group L.P.', 'revised'],
      ['UPDATE Down-Lite International Inc', 'Down-Lite International Inc', 'revised'],
      ['UPDATE 2 Republic National Distributing Company', 'Republic National Distributing Company', 'revised'],
      ['Congo, LLC (Updated March 2026)', 'Congo, LLC', 'revised'],
      ['NIBCO, Inc.-Revised (10/10/19)', 'NIBCO, Inc.', 'revised'],
      ['TIAA - Update', 'TIAA', 'revised'],
      ['*RESCINDED* Hendall Inc.', 'Hendall Inc.', 'rescinded'],
      ['AeroFarms Inc. - Rescinded', 'AeroFarms Inc.', 'rescinded'],
      ['Catholic Guardian Services (Rescission)', 'Catholic Guardian Services', 'rescinded'],
      ['WARN Rescinded – May 1, 2026', '', 'rescinded'],
      ['TJ Hale * The company attempted to submit a layoff notice to DWD on 02/05/26.', 'TJ Hale', 'original'],
    ]
    for (const [raw, name, kind] of cases) expect(readFilingStatus(raw), raw).toMatchObject({ name, kind })
    expect(readFilingStatus('UPDATE 2 - Artisans Inc.').revision).toBe(2)
  })
  it('leaves real names alone', () => {
    for (const n of ['Updated Kitchens LLC', 'Warner Bros. Discovery, Inc.', 'Revised Labs', 'Uplight, Inc.', '3M', 'Coca-Cola Bottling - Plant 2']) {
      expect(readFilingStatus(n), n).toEqual({ name: n, kind: 'original', revision: 0 })
    }
  })
})

describe('retiredFilings', () => {
  it('keeps the last revision of one layoff', () => {
    expect(retired([
      row('base', 'Artisans Inc.', '2026-02-04', 46, '2026-03-31'), row('u1', 'UPDATE 1 - Artisans Inc.', '2026-02-04', 46, '2026-03-31'),
      row('u2', 'UPDATE 2 - Artisans Inc.', '2026-02-04', 46, '2026-03-31'), row('r1', 'Artisans Inc. - Revision 1', '2026-03-18', 46, '2026-03-31'),
      row('r2', 'Artisans Inc. - Revision 2', '2026-06-18', 46, '2026-07-31'),
    ])).toEqual(['base', 'r1', 'u1', 'u2'])
  })
  it('follows a changed headcount through a numbered chain', () => {
    expect(retired([row('r1', 'Sparhawk - Revision 1', '2026-07-30', 77), row('r2', 'Sparhawk - Revision 2', '2026-09-08', 74, '2026-09-08')])).toEqual(['r1'])
  })
  it('never retires a separate layoff', () => {
    expect(retired([row('a', 'EyePoint US Inc.', '2026-10-20', 105), row('b', '*Updated* EyePoint US Inc.', '2026-12-16', 53, '2027-02-15')])).toEqual([])
    expect(retired([row('a', 'Acme - Revision 1', '2026-03-01', 50), row('b', 'Acme', '2026-06-01', 50)])).toEqual([])
    expect(retired([row('a', 'Acme', '2026-03-01', 50, null, 'Madison'), row('b', 'UPDATE 1 - Acme', '2026-03-02', 50, null, 'Racine')])).toEqual([])
    expect(retired([row('a', 'Acme', '2026-03-01', 50), row('b', 'Acme', '2026-03-01', 50)])).toEqual([])
  })
  it('retires a withdrawn notice and the notice it withdrew', () => {
    expect(retired([row('a', 'Hendall Inc.', '2026-04-14', 50), row('b', '*RESCINDED* Hendall Inc.', '2026-04-14', 50), row('c', 'WARN Rescinded – May 1, 2026', '2026-01-12', null)])).toEqual(['a', 'b', 'c'])
  })
})

describe('layoff page addresses', () => {
  it('puts a revised filing on the employer page and sends the old address there', async () => {
    const { employerSlug, resolveCompanySlug } = await import('@/lib/warn/layoff-pages')
    expect(employerSlug('UPDATE 2 - Artisans Inc.', 'UPDATE 2 - Artisans Inc.')).toBe('artisans')
    expect(employerSlug('*Updated* Revvity', '*Updated* Revvity')).toBe('revvity')
    expect(resolveCompanySlug('update-dfs-group-lp', ['dfs-group-lp'])).toBe('dfs-group-lp')
    expect(resolveCompanySlug('updated-revvity', ['revvity'])).toBe('revvity')
    expect(resolveCompanySlug('update-2', ['artisans', 'wantable'])).toBeNull()
  })
})
