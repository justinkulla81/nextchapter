import { FRACTIONAL_PLATFORMS, type FractionalPlatform } from './platforms'
import { KIND_LABEL } from './types'
import { PROFESSIONS, type Profession } from './professions'

// Paths and the three orders of the fractional-work list. Pure: no database.

export const LIST_PATH = '/rankings/fractional-work'
export const platformPath = (slug: string) => `${LIST_PATH}/${slug}`
export const professionPath = (p: Profession) => `${LIST_PATH}/for-${p}`
export const professionFromSlug = (slug: string): Profession | null => {
  const m = /^for-(.+)$/.exec(slug)
  return m && m[1] in PROFESSIONS ? (m[1] as Profession) : null
}
export const platformBySlug = (slug: string) => FRACTIONAL_PLATFORMS.find((p) => p.slug === slug) ?? null

/** Fewer Trustpilot reviews than this and a rating is shown but not ranked: a handful of reviews says little. */
export const MIN_REVIEWS = 25

export const isRated = (p: FractionalPlatform) => p.rating != null && p.rating.reviews >= MIN_REVIEWS

export type Order = 'rated' | 'pay' | 'name'

/** Highest rated: Trustpilot stars, then the number of reviews; platforms too thinly reviewed to rank come last, by pay. */
export function byRating(a: FractionalPlatform, b: FractionalPlatform): number {
  const ra = isRated(a), rb = isRated(b)
  if (ra !== rb) return ra ? -1 : 1
  if (ra && rb) return b.rating!.stars - a.rating!.stars || b.rating!.reviews - a.rating!.reviews
  return byPay(a, b)
}

/** Most pay: the top published hourly rate, then the bottom of the range; platforms that publish no rate come last. */
export function byPay(a: FractionalPlatform, b: FractionalPlatform): number {
  const pa = a.pay?.high ?? a.pay?.low ?? null, pb = b.pay?.high ?? b.pay?.low ?? null
  if (pa == null || pb == null) return pa == null && pb == null ? a.name.localeCompare(b.name) : pa == null ? 1 : -1
  return pb - pa || (b.pay?.low ?? 0) - (a.pay?.low ?? 0) || a.name.localeCompare(b.name)
}

export function ordered(list: FractionalPlatform[], order: Order): FractionalPlatform[] {
  const cmp = order === 'rated' ? byRating : order === 'pay' ? byPay : (a: FractionalPlatform, b: FractionalPlatform) => a.name.localeCompare(b.name)
  return [...list].sort(cmp)
}

export const forProfession = (p: Profession) => FRACTIONAL_PLATFORMS.filter((x) => x.professions.includes(p))

export function payLabel(p: FractionalPlatform): string {
  if (!p.pay) return p.payReported ? `Not published (reported: ${p.payReported.text.split(',')[0]})` : 'Not published'
  const { low, high } = p.pay
  if (low != null && high != null && low !== high) return `$${low}–$${high} an hour`
  if (low != null && low === high) return `About $${low} an hour`
  if (high != null) return `Up to $${high} an hour`
  return `From $${low} an hour`
}

export const ratingLabel = (p: FractionalPlatform) => (p.rating ? `${p.rating.stars.toFixed(1)} of 5 (${p.rating.reviews.toLocaleString('en-US')} ${p.rating.reviews === 1 ? 'review' : 'reviews'})` : 'No Trustpilot rating')

/** Platforms most like this one: the same kind first, then the most professions in common. */
export function alternatives(p: FractionalPlatform, n = 6): FractionalPlatform[] {
  const shared = (x: FractionalPlatform) => x.professions.filter((y) => p.professions.includes(y)).length
  return FRACTIONAL_PLATFORMS.filter((x) => x.slug !== p.slug && shared(x) > 0)
    .sort((a, b) => Number(b.kind === p.kind) - Number(a.kind === p.kind) || shared(b) - shared(a) || byRating(a, b))
    .slice(0, n)
}

/** The serializable row the list component renders. */
export function toRow(p: FractionalPlatform) {
  return {
    slug: p.slug,
    href: platformPath(p.slug),
    name: p.name,
    kind: KIND_LABEL[p.kind],
    signupUrl: p.signupUrl,
    pay: payLabel(p),
    payHigh: p.pay?.high ?? null,
    payLow: p.pay?.low ?? null,
    rating: ratingLabel(p),
    stars: p.rating?.stars ?? null,
    reviews: p.rating?.reviews ?? 0,
    rated: isRated(p),
    professions: p.professions.map((k) => ({ key: k, label: PROFESSIONS[k].label })),
    countries: p.countries,
    vetting: p.vetting,
    summary: p.summary,
  }
}
