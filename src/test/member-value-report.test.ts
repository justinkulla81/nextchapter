import { describe, expect, it } from 'vitest'
import { dossierLine, isValueReportDay, nextReportDate, previousQuarter, quarterOf, relocatorLine, reportQuarter, valueCta, valueReportOrg, valueSectionText, valueTotals, type ValueSection } from '@/lib/workforce/member-value-report'

describe('member value report: who gets it', () => {
  it('paid chambers and economic development organizations only, never a demo', () => {
    expect(valueReportOrg({ plan: 'PAID', orgType: 'CHAMBER', isDemo: false })).toBe(true)
    expect(valueReportOrg({ plan: 'PAID', orgType: 'ECONOMIC_DEVELOPMENT', isDemo: false })).toBe(true)
    // Any paid level (Essentials, Complete) is not FREE.
    expect(valueReportOrg({ plan: 'ESSENTIALS', orgType: 'CHAMBER', isDemo: false })).toBe(true)
    expect(valueReportOrg({ plan: 'FREE', orgType: 'CHAMBER', isDemo: false })).toBe(false)
    expect(valueReportOrg({ plan: 'PAID', orgType: 'WORKFORCE_BOARD', isDemo: false })).toBe(false)
    expect(valueReportOrg({ plan: 'PAID', orgType: 'COLLEGE', isDemo: false })).toBe(false)
    expect(valueReportOrg({ plan: 'PAID', orgType: 'CHAMBER', isDemo: true })).toBe(false)
  })
})

describe('member value report: quarters', () => {
  it('covers the last full quarter', () => {
    const q = reportQuarter(new Date('2027-01-05T13:00:00Z'))
    expect(q.key).toBe('2026-Q4')
    expect(q.label).toBe('October to December 2026')
    expect(q.from.toISOString()).toBe('2026-10-01T00:00:00.000Z')
    expect(q.to.toISOString()).toBe('2027-01-01T00:00:00.000Z')
    expect(reportQuarter(new Date('2026-04-07T13:00:00Z')).key).toBe('2026-Q1')
    expect(previousQuarter(q).key).toBe('2026-Q3')
    expect(previousQuarter(quarterOf(new Date('2026-01-01T00:00:00Z'))).key).toBe('2025-Q4')
  })
  it('goes out with the first digest of January, April, July and October', () => {
    expect(isValueReportDay(new Date('2027-01-05T13:00:00Z'))).toBe(true)
    expect(isValueReportDay(new Date('2026-04-07T13:00:00Z'))).toBe(true)
    expect(isValueReportDay(new Date('2027-01-12T13:00:00Z'))).toBe(false)
    expect(isValueReportDay(new Date('2026-12-01T13:00:00Z'))).toBe(false)
    expect(isValueReportDay(new Date('2026-11-03T13:00:00Z'))).toBe(false)
  })
  it('names the next send day, the first Tuesday of the next quarter', () => {
    expect(nextReportDate(new Date('2026-12-22T12:00:00Z')).toISOString().slice(0, 10)).toBe('2027-01-05')
    expect(nextReportDate(new Date('2027-01-02T12:00:00Z')).toISOString().slice(0, 10)).toBe('2027-01-05')
    expect(nextReportDate(new Date('2027-01-06T12:00:00Z')).toISOString().slice(0, 10)).toBe('2027-04-06')
  })
})

describe('member value report: privacy and wording', () => {
  it('prints the relocator count only at 10 or more; below it, the demand line with no number', () => {
    expect(relocatorLine(23, 'the Louisville area', 'One Louisville')).toEqual({ counted: true, text: '23 relocators planning a move to the Louisville area looked at your jobs: opened, saved or applied.' })
    for (const n of [0, 1, 9]) {
      const l = relocatorLine(n, 'the Louisville area', 'One Louisville')
      expect(l.counted).toBe(false)
      expect(l.text).not.toMatch(/\d/)
      expect(l.text).toBe('People across the Louisville area use the One Louisville board to find jobs like yours.')
    }
    // With the region's demand (the Free plan's wording), that line instead.
    expect(relocatorLine(4, 'Greater Louisville', 'One Louisville', '48 people are searching for finance and accounting roles in Greater Louisville.').text).toBe('48 people are searching for finance and accounting roles in Greater Louisville.')
  })
  it('prints the Dossier count only at 10 or more; below it, zero or unknown, what members get with no number', () => {
    expect(dossierLine(12)).toEqual({ counted: true, text: '12 job seekers shared their Dossier (their candidate profile) with you when they applied.' })
    for (const n of [null, 0, 1, 9]) {
      const l = dossierLine(n)
      expect(l.counted).toBe(false)
      expect(l.text).not.toMatch(/\d/)
      expect(l.text).toBe('Job seekers can share their Dossier (their candidate profile) with you when they apply.')
    }
  })
  it('asks for one thing: post a job, upgrade, or post another', () => {
    expect(valueCta({ jobs: 0, freePlan: true, upgradeLabel: 'Hiring' }).kind).toBe('post')
    expect(valueCta({ jobs: 3, freePlan: true, upgradeLabel: 'Hiring' })).toMatchObject({ kind: 'upgrade', button: 'See Hiring' })
    expect(valueCta({ jobs: 3, freePlan: false, upgradeLabel: 'Hiring' }).kind).toBe('post_more')
  })
  it('totals hide a small relocator sum', () => {
    expect(valueTotals([{ jobs: 2, views: 10, applications: 1, relocatorPeople: 0 }, { jobs: 3, views: 5, applications: 0, relocatorPeople: 0 }])).toEqual({ members: 2, jobs: 5, views: 15, applications: 1, relocatorsText: 'Fewer than 10' })
    expect(valueTotals([{ jobs: 1, views: 1, applications: 1, relocatorPeople: 12 }]).relocatorsText).toBe('12')
  })
  it('plain text says who brought it and carries the link', () => {
    const s = {
      orgName: 'One Louisville', quarterLabel: 'October to December 2026', jobs: 4, views: 120, applications: 9, sincePosted: true,
      relocators: relocatorLine(3, 'the Louisville area', 'One Louisville'), dossiers: dossierLine(0), cta: { kind: 'post_more', line: 'Hiring for something else?', button: 'Post another job', href: 'https://example.com/i/x/employer/page' },
    } as unknown as ValueSection
    const t = valueSectionText(s).join('\n')
    expect(t).toContain('brought to you by One Louisville')
    expect(t).toContain('Your jobs on the board: 4')
    expect(t).toContain('https://example.com/i/x/employer/page')
    expect(t).toContain('first report')
    expect(t).toContain('Job seekers can share their Dossier')
  })
})
