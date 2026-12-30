import { describe, expect, it } from 'vitest'
import { afterLayoffFrom, employersLike, jobSearchHref, sameCompany, shownName, titleWords } from '@/lib/layoffs/let-go-types'
import { FASHION_COMPANIES } from '@/lib/layoffs/let-go-fashion'
import { normalizeOrgName } from '@/lib/text/org-name-match'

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
  it('never sends them back to the company that let them go, or to a job board posing as an employer', () => {
    const rows = ['oracle', 'oracle health', 'nvidia', 'bamboohr', 'cisco'].map((cn) => ({ name: cn.toUpperCase(), cn }))
    expect(employersLike(rows, 'oracle')).toEqual(['NVIDIA', 'CISCO'])
  })
  it('turns a title into search words', () => {
    expect(titleWords('Sr. Manager, Marketing (Remote)')).toBe('Sr. Manager Marketing Remote')
    expect(titleWords(' UX/UI  Designer - Growth ')).toBe('UX UI Designer Growth')
    expect(titleWords('Co-founder')).toBe('Co-founder')
  })
  it('opens the job search with the title, the company and where they came from', () => {
    expect(jobSearchHref({ title: 'Program Manager', like: 'amazon', from: 'after-a-layoff:li', saved: 'emailed' })).toBe('/jobs?q=Program+Manager&like=amazon&from=after-a-layoff%3Ali&saved=emailed')
    expect(jobSearchHref({ title: 'R&D Lead', like: null, from: 'after-a-layoff:li', saved: 'yes' })).toBe('/jobs?q=R%26D+Lead&from=after-a-layoff%3Ali&saved=yes')
    expect(afterLayoffFrom('after-a-layoff:jane-d')).toBe('after-a-layoff:jane-d')
    expect(afterLayoffFrom('https://evil.example')).toBeNull()
  })
  it('holds clothing companies under the keys our company names use', () => {
    for (const n of ['Nike', 'Levi Strauss', "Victoria's Secret", 'The North Face', 'H&M', 'G-III Apparel Group', 'Columbia Sportswear Company']) expect(FASHION_COMPANIES.has(normalizeOrgName(n))).toBe(true)
    expect([...FASHION_COMPANIES].filter((n) => normalizeOrgName(n) !== n)).toEqual([])
  })
})
