import { describe, expect, it } from 'vitest'
import { campaignEnough, checkinsEnough, gapEnough, gate, hiringBoxEnough, splitEnough, valueCountsEnough } from '@/lib/regions/portal-thresholds'
import { originSplit, type PersonRow } from '@/lib/workforce/edo-reports'
import { dossierLine, relocatorLine, valueLeadLines, valueRows, valueSectionText, type ValueSection } from '@/lib/workforce/member-value-report'

const people = (mover: number, returner: number, local: number) =>
  [
    ...Array.from({ length: mover }, () => ({ origin: 'mover' as const, market: 'OTHER' })),
    ...Array.from({ length: returner }, () => ({ origin: 'returner' as const, market: 'OTHER' })),
    ...Array.from({ length: local }, () => ({ origin: 'local' as const, market: 'REGION' })),
  ] as Pick<PersonRow, 'origin' | 'market'>[]

describe('portal thresholds', () => {
  it('a demo always shows, with a note; a real organization waits for enough data', () => {
    expect(gate(true, false)).toBe('show')
    expect(gate(false, true)).toBe('demo')
    expect(gate(false, false)).toBe('hide')
  })
  it('splits movers, returners and locals only when each has 10', () => {
    expect(splitEnough(originSplit(people(12, 10, 40)))).toBe(true)
    expect(splitEnough(originSplit(people(12, 9, 40)))).toBe(false)
    expect(splitEnough(originSplit(people(0, 0, 40)))).toBe(false)
  })
  it('gap line, check-ins, campaigns and the hiring box each have their bar', () => {
    expect(gapEnough({ value: null })).toBe(false)
    expect(gapEnough({ value: 10 })).toBe(true)
    expect(checkinsEnough(9)).toBe(false)
    expect(checkinsEnough(10)).toBe(true)
    expect(campaignEnough([3, 9])).toBe(false)
    expect(campaignEnough([3, 10])).toBe(true)
    expect(hiringBoxEnough(null)).toBe(false)
    expect(hiringBoxEnough(99)).toBe(false)
    expect(hiringBoxEnough(100)).toBe(true)
  })
})

describe('member value report below the bar', () => {
  const base = {
    orgName: 'One Louisville', quarterLabel: 'October to December 2026', sincePosted: true,
    relocators: relocatorLine(0, 'the Louisville area', 'One Louisville', '48 people are searching for logistics roles in the Louisville area.'),
    dossiers: dossierLine(null),
    cta: { kind: 'post_more', line: 'Hiring for something else?', button: 'Post another job', href: 'https://example.com/x' },
  }
  it('shows counts at 25 views or 3 applications', () => {
    expect(valueCountsEnough({ views: 24, applications: 2 })).toBe(false)
    expect(valueCountsEnough({ views: 25, applications: 0 })).toBe(true)
    expect(valueCountsEnough({ views: 0, applications: 3 })).toBe(true)
  })
  it('leads with jobs, demand, the Dossier and the badge, and never reads as all zeros', () => {
    const s = { ...base, jobs: 2, views: 1, applications: 0 } as unknown as ValueSection
    expect(valueRows(s)).toEqual([{ label: 'Your jobs listed and kept live on the board', value: '2' }])
    expect(valueLeadLines(s)).toEqual([expect.stringMatching(/48 people/), dossierLine(null).text, expect.stringMatching(/member badge/)])
    const t = valueSectionText(s).join('\n')
    expect(t).not.toMatch(/Views of those jobs|Applications and Apply clicks|first report/)
    const none = { ...base, jobs: 0, views: 0, applications: 0 } as unknown as ValueSection
    expect(valueRows(none)).toEqual([])
    expect(valueSectionText(none).join('\n')).not.toMatch(/: 0\b/)
  })
  it('prints the counts above the bar', () => {
    const s = { ...base, jobs: 4, views: 120, applications: 9 } as unknown as ValueSection
    expect(valueRows(s).map((r) => r.label)).toEqual(['Your jobs on the board', 'Views of those jobs', 'Applications and Apply clicks'])
    expect(valueLeadLines(s)).toHaveLength(2)
  })
})
