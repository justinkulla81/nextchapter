// Where a campaign link lands, and what an event link carries. The links themselves are the organization's campaign links
// (Institution.enabledFeatures.campaignLinks, src/lib/workforce/edo-reports.ts; /i/<slug>/c/<key> counts the visit and credits the
// sign-up). This adds the choice of landing page, the job family, the event page and its QR code. Pure and client-safe.

import { homeJobsPath } from '@/lib/regions/regions'

/** Job families, by Standard Occupational Classification major group (the first two digits of a posting's socCode). */
export const JOB_FAMILIES = [
  { soc: '11', label: 'Management' },
  { soc: '13', label: 'Business and finance' },
  { soc: '15', label: 'Software, data and IT' },
  { soc: '17', label: 'Engineering' },
  { soc: '19', label: 'Science' },
  { soc: '23', label: 'Legal' },
  { soc: '25', label: 'Education' },
  { soc: '27', label: 'Design, media and communications' },
  { soc: '29', label: 'Health care' },
  { soc: '41', label: 'Sales' },
  { soc: '43', label: 'Office and administration' },
] as const

export const familyLabel = (soc: string | null | undefined): string | null => JOB_FAMILIES.find((f) => f.soc === soc)?.label ?? null
export const isFamily = (soc: string | null | undefined): soc is string => JOB_FAMILIES.some((f) => f.soc === soc)

/** Where people land: four choices, so the form shows them as buttons side by side. */
export const LANDINGS = [
  { key: 'jobs', note: 'Your region’s live jobs.' },
  { key: 'compare', note: 'Your city against theirs: cost of living, pay after housing, jobs, commutes. Pick the market first.' },
  { key: 'event', note: 'A “Thanks for coming” page with jobs in their field, and a QR code to print.' },
  { key: 'page', note: 'Any page on launchyournextchapter.com.' },
] as const
export type Landing = (typeof LANDINGS)[number]['key']
export const isLanding = (v: unknown): v is Landing => LANDINGS.some((l) => l.key === v)

export function landingLabel(key: Landing, homeCity: string | null): string {
  const here = homeCity ?? 'your region'
  return key === 'jobs' ? `Jobs in ${here}` : key === 'compare' ? `${homeCity ?? 'Your region'} vs. their city` : key === 'event' ? 'Event page' : 'Another page'
}

export const eventPath = (slug: string, key: string) => `/events/e/${slug}/${key}`
export const campaignUrl = (slug: string, key: string) => `https://launchyournextchapter.com/i/${slug}/c/${key}`

export interface HomePlace { city: string; state: string; slug: string; cbsa: string }

/**
 * The target stored on the link, or an error to show. `marketSlug` is the market's page slug ("dallas-tx"); `custom` is what was
 * typed for "Another page", already cleaned (cleanTarget), or null.
 */
export function landingTarget(a: { lands: Landing; slug: string; key: string; home: HomePlace | null; market: string | null; marketSlug: string | null; custom: string | null; comparePath: (a: string, b: string) => string }): { target: string | null } | { error: string } {
  if (a.lands === 'event') return { target: eventPath(a.slug, a.key) }
  if (a.lands === 'page') return { target: a.custom }
  if (a.lands === 'compare') {
    if (!a.home) return { error: 'Set your anchor city in Admin › Local area first, so we know which city to compare with.' }
    if (!a.market || !a.marketSlug) return { error: 'Pick the market you are reaching, so the page can compare it with your city.' }
    if (a.market === a.home.cbsa) return { error: 'A comparison needs another city. Pick the market you are recruiting from.' }
    return { target: a.comparePath(a.home.slug, a.marketSlug) }
  }
  return { target: a.home ? homeJobsPath(a.home) : null }
}

/** An event's date and place from the form, or an error that says what to add. */
export function parseEvent(date: string, place: string): { event: { date: string; place: string } } | { error: string } {
  const d = date.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(new Date(`${d}T12:00:00Z`).getTime())) return { error: 'Add the date of the event.' }
  const p = place.trim().slice(0, 120)
  if (!p) return { error: 'Add where the event is, like “Old Forester Distilling Co., Chicago”.' }
  return { event: { date: d, place: p } }
}
