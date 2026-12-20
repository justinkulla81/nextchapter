import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { carryPivotRows, decodePivotRows, encodePivotRows, expiryToRecheck, pivotRowBelongs, HISTORY_DAYS, type PivotRow } from '@/lib/pivots/pivot-rows'
import { aggregateMarketRows } from '@/lib/pivots/market-stats'

const DAY = 86_400_000
const T0 = new Date(Date.UTC(2026, 11, 19, 8, 20))
const T1 = new Date(T0.getTime() + DAY)

function row(id: string, over: Partial<PivotRow> = {}): PivotRow {
  return {
    id,
    title: 'Senior Financial Analyst',
    companyName: 'Acme Corp',
    location: 'Louisville, KY',
    level: 'SENIOR_IC',
    sourceCategory: 'employer',
    sourceCount: 1,
    postedAt: new Date(T0.getTime() - 10 * DAY),
    createdAt: new Date(T0.getTime() - 10 * DAY),
    salaryMin: 80_000,
    salaryMax: 100_000,
    archivedAt: null,
    employmentType: null,
    expiresAt: new Date(T0.getTime() + 20 * DAY),
    ...over,
  }
}

const sorted = <T extends { roleKey: string; geo: string; band: string }>(rows: T[]) =>
  [...rows].sort((a, b) => `${a.roleKey}|${a.geo}|${a.band}`.localeCompare(`${b.roleKey}|${b.geo}|${b.band}`))

describe('pivot rows', () => {
  it('belong while live and unexpired, or archived and opened within the window', () => {
    expect(pivotRowBelongs(row('a'), T1)).toBe(true)
    expect(pivotRowBelongs(row('a', { expiresAt: new Date(T1.getTime() - 1) }), T1)).toBe(false)
    expect(pivotRowBelongs(row('a', { expiresAt: null }), T1)).toBe(true)
    const old = new Date(T1.getTime() - (HISTORY_DAYS + 1) * DAY)
    expect(pivotRowBelongs(row('a', { archivedAt: new Date(T1.getTime() - DAY) }), T1)).toBe(true)
    expect(pivotRowBelongs(row('a', { archivedAt: new Date(T1.getTime() - DAY), postedAt: old, createdAt: old }), T1)).toBe(false)
    expect(pivotRowBelongs(row('a', { archivedAt: old, postedAt: old, createdAt: old }), T1)).toBe(false)
  })

  it('round-trips through the stored form, keeping an unread hint apart from a read empty one', () => {
    const rows = [row('a', { descHint: 'operations-manager' }), row('b', { descHint: null }), row('c'), row('d', { archivedAt: T0, companyName: null, salaryMin: null, expiresAt: null })]
    const back = decodePivotRows(JSON.parse(JSON.stringify(encodePivotRows(rows))))!
    expect(back).toEqual(rows)
    expect('descHint' in back[2]).toBe(false)
    expect(decodePivotRows({ v: 2 })).toBeNull()
  })

  it('carried forward equals reading the whole board again', () => {
    // Last night's board.
    const base = [
      row('keep'),
      row('closes'),
      row('retitled', { title: 'Director', descHint: 'operations-manager' }),
      row('generic', { title: 'Director', descHint: 'finance-manager' }),
      row('expires', { expiresAt: new Date(T1.getTime() - 3600_000) }),
      row('extended', { expiresAt: new Date(T1.getTime() - 3600_000) }),
      row('ages-out', { archivedAt: new Date(T0.getTime() - 5 * DAY), postedAt: new Date(T1.getTime() - (HISTORY_DAYS + 0.5) * DAY), createdAt: new Date(T1.getTime() - (HISTORY_DAYS + 0.5) * DAY), companyName: null, expiresAt: null }),
      row('arch', { archivedAt: new Date(T0.getTime() - 5 * DAY), companyName: null, expiresAt: null }),
    ]
    // Tonight, as the database has it.
    const closed = row('closes', { archivedAt: new Date(T1.getTime() - DAY / 2), companyName: null, expiresAt: null, salaryMin: null, salaryMax: null, sourceCategory: null, sourceCount: null })
    const retitled = row('retitled', { title: 'Head of Data Science' })
    const generic = row('generic', { title: 'Director', salaryMin: 120_000 })
    const added = row('new', { title: 'Accounting Manager', postedAt: new Date(T1.getTime() - DAY), createdAt: new Date(T1.getTime() - DAY) })
    const extended = row('extended', { expiresAt: new Date(T1.getTime() + 30 * DAY) })
    const whole = [base[0], closed, retitled, { ...generic, descHint: 'finance-manager' }, extended, base[7], added].filter((r) => pivotRowBelongs(r, T1))

    const changed = new Set(['closes', 'retitled', 'generic', 'new', 'gone'])
    const recheck = expiryToRecheck(base, T1).filter((id) => !changed.has(id))
    expect(recheck.sort()).toEqual(['expires', 'extended'])
    const expiry = new Map<string, Date | null>([['expires', new Date(T1.getTime() - 3600_000)], ['extended', extended.expiresAt]])
    const carried = carryPivotRows(base, changed, [closed, retitled, generic, added], expiry, T1)

    const byId = (rows: PivotRow[]) => [...rows].sort((a, b) => a.id.localeCompare(b.id))
    expect(byId(carried).map((r) => r.id)).toEqual(byId(whole).map((r) => r.id))
    // The unchanged generic title keeps its description hint; the retitled one doesn't carry the old one.
    expect(carried.find((r) => r.id === 'generic')!.descHint).toBe('finance-manager')
    expect(carried.find((r) => r.id === 'retitled')!.descHint).toBeUndefined()
    expect(carried.find((r) => r.id === 'extended')!.expiresAt).toEqual(extended.expiresAt)

    const hinted = (rows: PivotRow[]) => rows.map((r) => ({ ...r, roleHint: r.descHint ?? null }))
    expect(sorted(aggregateMarketRows(hinted(byId(carried)), T1))).toEqual(sorted(aggregateMarketRows(hinted(byId(whole)), T1)))
  })

  it('drops a live row whose expiry cannot be read again', () => {
    const base = [row('x', { expiresAt: new Date(T1.getTime() - 1) })]
    expect(carryPivotRows(base, new Set(), [], new Map(), T1)).toEqual([])
  })
})
