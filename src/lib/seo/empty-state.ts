import { notFound, permanentRedirect } from 'next/navigation'
import { stateFromSlug, stateSlug } from '@/lib/seo/states'
import { STATE_NAMES } from '@/lib/workforce/places'

const STATE_SLUGS = Object.keys(STATE_NAMES).map(stateSlug)

/** The state slugs a cut-off slug ("new-", "massach") could be the start of. */
export function statesStartingWith(slug: string): string[] {
  if (slug.length < 2) return []
  return STATE_SLUGS.filter((s) => s !== slug && s.startsWith(slug))
}

/**
 * A state page built only when the state has data (a recent layoff notice, a workforce board, a college) is a dead end
 * for a state that has none. A real state slug goes to the section's hub instead of a 404, so a crawler or a visitor
 * who follows an old or cached link lands somewhere useful. The redirect is permanent (308) by owner decision
 * (2026-11-17), although the page comes back when the data does.
 *
 * A state name cut off in a copied or wrapped link ("/economic-development/new-", 404 alert 2026-11-19) goes to the one
 * state it can be, or to the hub when it could be several. Any other slug goes to `otherwise` when the section has a
 * better guess for it (an employer under /layoffs), or is a 404.
 */
export function emptyStateOrNotFound(slug: string, hubPath: string, otherwise?: string): never {
  if (stateFromSlug(slug)) permanentRedirect(hubPath)
  const fits = statesStartingWith(slug)
  if (fits.length === 1) permanentRedirect(`${hubPath}/${fits[0]}`)
  if (fits.length > 1) permanentRedirect(hubPath)
  if (otherwise) permanentRedirect(otherwise)
  notFound()
}
