import { describe, expect, it } from 'vitest'
import { buildAnnualReport, yearPeriod, type AnnualReportInput } from '@/lib/workforce/annual-report'
import { renderAnnualReportPdf } from '@/lib/workforce/annual-report-pdf'
import { moveSection } from '@/lib/workforce/edo-reports'

const NOW = new Date('2026-12-21T12:00:00Z')

function input(p: Partial<AnnualReportInput> = {}): AnnualReportInput {
  return {
    orgName: 'One Louisville',
    regionName: 'Greater Louisville',
    period: yearPeriod(NOW),
    builtAt: NOW,
    moves: moveSection({ asked: 64, answered: 41, movedSelf: 23, movedAddress: 18, hiredSelf: 15, hiredEmployer: 6, recruited: 12 }, 'address_job'),
    people: { reached: 210, signedUp: 173, resumes: 9, qualified: 40, applications: 120, hires: 3 },
    campaigns: { links: 4, visits: 7, signups: 5, trackingFrom: '2026-12-21' },
    layoffs: { notices: 6, workers: 840, states: ['KY', 'IN'] },
    rapid: { responses: 2, reached: 8 },
    jobs: { live: 2802, board: 'Greater Louisville', readAt: NOW },
    employers: { members: 3, connected: 1, hiring: 2 },
    members: { total: 210, joinedInYear: 150 },
    partners: { total: 5, byKind: [{ kind: 'COLLEGE', n: 3 }, { kind: 'EMPLOYER', n: 2 }], claimed: 1 },
    ...p,
  }
}

const figure = (r: ReturnType<typeof buildAnnualReport>, section: string, label: string) => r.sections.find((s) => s.key === section)!.figures.find((f) => f.label === label)!.value

describe('the year’s report', () => {
  it('runs January 1 to today for this year, the whole year for an earlier one', () => {
    const cur = yearPeriod(NOW)
    expect(cur.from.toISOString().slice(0, 10)).toBe('2026-01-01')
    expect(cur.label).toBe('2026 (January 1 to Dec 21, 2026)')
    expect(yearPeriod(NOW, 1).label).toBe('2025')
  })

  it('withholds counts of people under 10 and prints organizations, filings and jobs as they are', () => {
    const r = buildAnnualReport(input())
    expect(figure(r, 'people', 'Uploaded a résumé')).toBe('Fewer than 10')
    expect(figure(r, 'people', 'Hired (reported)')).toBe('Fewer than 10')
    expect(figure(r, 'people', 'Signed up')).toBe('173')
    expect(figure(r, 'campaigns', 'Sign-ups from campaign links')).toBe('Fewer than 10')
    expect(figure(r, 'layoffs', 'People reached by rapid response')).toBe('Fewer than 10')
    expect(figure(r, 'moves', 'Hire confirmed by the employer')).toBe('Fewer than 10')
    expect(figure(r, 'employers', 'Member employers')).toBe('3')
    expect(figure(r, 'layoffs', 'Workers in those notices')).toBe('840')
    expect(figure(r, 'jobs', 'Open jobs on the Greater Louisville board')).toBe('2,802')
  })

  it('keeps every move level on its own line, never one blended number', () => {
    const moves = buildAnnualReport(input()).sections.find((s) => s.key === 'moves')!
    expect(moves.figures.map((f) => f.label)).toEqual([
      'Recruited households', 'Moved to the region (self-reported)', 'Moved to the region (address confirmed)', 'Took a job in the region (self-reported)', 'Hire confirmed by the employer', 'People sent a check-in',
    ])
    expect(moves.note).toMatch(/never added together/)
  })

  it('gives every figure a source and a date, and names no one', () => {
    const r = buildAnnualReport(input())
    for (const s of r.sections) for (const f of s.figures) expect(f.source).toMatch(/(Read|on) [A-Z][a-z]{2} \d{1,2}, \d{4}/)
    expect(JSON.stringify(r)).not.toMatch(/@example\.com/)
  })

  it('leaves the moves section out before check-ins exist and says "No region board yet" without a board', () => {
    const r = buildAnnualReport(input({ moves: null, jobs: { live: null, board: null, readAt: NOW } }))
    expect(r.sections.some((s) => s.key === 'moves')).toBe(false)
    expect(JSON.stringify(r)).not.toMatch(/Not collected yet/)
    expect(figure(r, 'jobs', 'Open jobs on the region board')).toBe('No region board yet')
  })

  it('renders a PDF', async () => {
    const pdf = await renderAnnualReportPdf(buildAnnualReport(input()))
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.length).toBeGreaterThan(2000)
  }, 30_000)
})
