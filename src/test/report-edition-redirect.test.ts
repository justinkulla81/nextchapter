// @ts-expect-error Next ships this compiled copy without type declarations
import { pathToRegexp } from 'next/dist/compiled/path-to-regexp'
import { describe, expect, it } from 'vitest'

// A report month with no edition (a guessed "...-june-2026") goes to the newest edition, never a 404, while the published
// editions and the report's files (PDF, CSV, PNG under /reports) are left alone.
describe('unpublished report editions', async () => {
  const config = (await import('../../next.config')).default
  const rule = ((await config.redirects?.()) ?? []).find((r) => r.source.startsWith('/reports/:edition('))
  const matches = (p: string): boolean => pathToRegexp(rule!.source, [], { strict: true, sensitive: false, delimiter: '/' }).test(p)

  it('redirects a month that was never published', () => {
    expect(rule?.destination).toBe('/reports/latest')
    expect(matches('/reports/white-collar-employment-report-june-2026')).toBe(true)
    expect(matches('/reports/white-collar-employment-report-march-2025')).toBe(true)
  })
  it('leaves published editions and report files alone', () => {
    for (const p of ['september-2026', 'october-2026', 'november-2026']) expect(matches(`/reports/white-collar-employment-report-${p}`)).toBe(false)
    expect(matches('/reports/white-collar-employment-report-2026-10.pdf')).toBe(false)
    expect(matches('/reports/white-collar-employment-report-2026-10-data.csv')).toBe(false)
  })
})

// An email link scanner opened /reports/d2hpdGUtY2 (base64 for "white-c…", cut off) on 2026-12-30.
describe('report link in base64', async () => {
  const config = (await import('../../next.config')).default
  const rule = ((await config.redirects?.()) ?? []).find((r) => r.source.startsWith('/reports/:encoded('))
  const matches = (p: string): boolean => pathToRegexp(rule!.source, [], { strict: true, sensitive: false, delimiter: '/' }).test(p)

  it('redirects the encoded name, whole or cut off, and nothing else', () => {
    expect(rule?.destination).toBe('/reports/latest')
    expect(matches('/reports/d2hpdGUtY2')).toBe(true)
    expect(matches(`/reports/${Buffer.from('white-collar-employment-report-november-2026').toString('base64url')}`)).toBe(true)
    for (const p of ['latest', 'early-warning', 'white-collar-index', 'wc-index.csv', 'white-collar-employment-report-november-2026']) expect(matches(`/reports/${p}`)).toBe(false)
  })
})
