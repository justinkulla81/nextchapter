import { describe, expect, it } from 'vitest'
import { chooseEmployers, sameCompany, shownName, type EmployerRow } from '@/lib/layoffs/let-go-types'
import { FASHION_COMPANIES } from '@/lib/layoffs/let-go-fashion'
import { normalizeOrgName } from '@/lib/text/org-name-match'

const row = (cn: string, openNow: number, o: Partial<EmployerRow> = {}): EmployerRow => ({ name: cn, cn, id: cn, openNow, here: true, laidOff: false, ...o })
const names = (rows: EmployerRow[], self: string | null = null, known: string[] = []) => chooseEmployers(rows, self, (n) => known.includes(n)).map((r) => r.cn)

describe('who is hiring, for the company that let them go', () => {
  it('knows two spellings of one company, not two companies that share letters', () => {
    expect(sameCompany('cisco', 'cisco systems')).toBe(true)
    expect(sameCompany('meta', 'metabase')).toBe(false)
    expect(sameCompany('disney', 'walt disney')).toBe(true)
    expect(sameCompany('comcast', 'xfinity')).toBe(true)
  })
  it('writes names the way people say them', () => {
    expect(shownName('At&t', 'at&t')).toBe('AT&T')
    expect(shownName('Salesforce, Inc.', 'salesforce')).toBe('Salesforce')
    expect(shownName('Legends / ASM Global', 'legends asm global')).toBe('Legends / ASM Global')
  })
  it('never lists the company that let them go, or one employer twice', () => {
    expect(names([row('oracle', 900), row('oracle health', 800), row('cisco systems', 700), row('cisco', 600), row('nvidia', 500)], 'oracle')).toEqual(['cisco systems', 'nvidia'])
  })
  it('leaves out job boards posing as employers', () => {
    expect(names([row('bamboohr', 1300), row('nvidia', 500)])).toEqual(['nvidia'])
  })
  it('puts their state first, then names people know, then no recent layoffs, then open jobs', () => {
    expect(names([row('far', 999, { here: false }), row('cut', 800, { laidOff: true }), row('big', 700), row('small', 100), row('known', 50)], null, ['known'])).toEqual(['known', 'big', 'small', 'cut', 'far'])
  })
  it('shows eight', () => {
    expect(names(Array.from({ length: 20 }, (_, i) => row(`co${i}x`, 100 + i)))).toHaveLength(8)
  })
  it('holds clothing companies under the keys our company names use', () => {
    for (const n of ['Nike', 'Levi Strauss', "Victoria's Secret", 'The North Face', 'H&M', 'G-III Apparel Group', 'Columbia Sportswear Company']) expect(FASHION_COMPANIES.has(normalizeOrgName(n))).toBe(true)
    expect([...FASHION_COMPANIES].filter((n) => normalizeOrgName(n) !== n)).toEqual([])
  })
})
