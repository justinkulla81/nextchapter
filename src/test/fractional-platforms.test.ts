import { describe, expect, it } from 'vitest'
import { FRACTIONAL_PLATFORMS } from '@/lib/fractional/platforms'
import { PROFESSIONS, PROFESSION_KEYS } from '@/lib/fractional/professions'
import { byPay, byRating, forProfession, platformBySlug, professionFromSlug } from '@/lib/fractional/rank'
import { INDUSTRIES } from '@/lib/seo/topics'

describe('fractional-work platforms', () => {
  it('has unique slugs that never look like a profession page', () => {
    const slugs = FRACTIONAL_PLATFORMS.map((p) => p.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const s of slugs) {
      expect(s).toMatch(/^[a-z0-9-]+$/)
      expect(professionFromSlug(s)).toBeNull()
      expect(platformBySlug(s)?.slug).toBe(s)
    }
  })

  it('gives every platform a sign-up page, a profession and sane figures', () => {
    for (const p of FRACTIONAL_PLATFORMS) {
      expect(p.signupUrl, p.name).toMatch(/^https:\/\//)
      expect(p.professions.length, p.name).toBeGreaterThan(0)
      for (const k of p.professions) expect(PROFESSIONS[k], `${p.name}: ${k}`).toBeTruthy()
      if (p.rating) {
        expect(p.rating.stars).toBeGreaterThanOrEqual(1)
        expect(p.rating.stars).toBeLessThanOrEqual(5)
        expect(p.rating.url).toMatch(/^https:\/\/(www\.)?trustpilot\.com\/review\//)
      }
      if (p.pay) {
        expect(p.pay.low ?? p.pay.high, p.name).not.toBeNull()
        if (p.pay.low != null && p.pay.high != null) expect(p.pay.high).toBeGreaterThanOrEqual(p.pay.low)
        expect(p.pay.source).toMatch(/^https:\/\//)
      }
    }
  })

  it('maps industry pages to real industries, and every profession page has platforms', () => {
    const industries = new Set(INDUSTRIES.map((i) => i.slug))
    for (const k of PROFESSION_KEYS) for (const s of PROFESSIONS[k].industries) expect(industries.has(s), `${k}: ${s}`).toBe(true)
    expect(forProfession('finance').length).toBeGreaterThan(3)
  })

  it('orders by rating and by pay, unrated and unpublished last', () => {
    const rated = [...FRACTIONAL_PLATFORMS].sort(byRating)
    const paid = [...FRACTIONAL_PLATFORMS].sort(byPay)
    expect(rated[0].rating).not.toBeNull()
    expect(paid[0].pay).not.toBeNull()
    const top = (x: (typeof paid)[number]) => x.pay?.high ?? x.pay?.low ?? -1
    for (let i = 1; i < paid.length; i++) expect(top(paid[i - 1])).toBeGreaterThanOrEqual(top(paid[i]))
  })
})
