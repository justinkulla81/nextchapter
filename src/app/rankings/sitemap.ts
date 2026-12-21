import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/seo/facts'
import { archiveMonths } from '@/lib/rankings/awards'
import { skillPageSlugs } from '@/lib/rankings/skill-pages'
import { readRankingIndex } from '@/lib/rankings/store'
import { topicSlug } from '@/lib/rankings/topics'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import { LIST_PATH, placePath } from '@/lib/relocate/score'
import { PLACE_LISTS, PLACES_PATH, placeListPath } from '@/lib/rankings/place-lists'
import { COMPARE_PATH } from '@/lib/places/compare-cities'
import { publishedPairs } from '@/lib/places/compare-cities-data'
import { FRACTIONAL_PLATFORMS } from '@/lib/fractional/platforms'
import { PROFESSION_KEYS } from '@/lib/fractional/professions'
import { LIST_PATH as FRACTIONAL_PATH, forProfession, platformPath, professionPath } from '@/lib/fractional/rank'

// /rankings/sitemap.xml: the hub, the archive and each month in it, each ranking's own address, the cities-that-pay-you-to-move pages, and each older edition at its dated address. The newest
// edition's dated address is not listed: it redirects to the ranking's own address.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const index = await readRankingIndex().catch(() => [])
  const urls: MetadataRoute.Sitemap = [{ url: `${SITE_URL}/rankings`, changeFrequency: 'monthly', priority: 0.8 }]
  for (const x of index) {
    urls.push({ url: `${SITE_URL}/rankings/${x.slug}`, lastModified: `${x.edition}-01`, changeFrequency: 'monthly', priority: x.scopeKind === 'national' ? 0.8 : 0.6 })
    for (const ed of x.editions.slice(1)) urls.push({ url: `${SITE_URL}/rankings/${x.slug}/${ed}`, lastModified: `${ed}-01`, changeFrequency: 'never', priority: 0.4 })
  }
  for (const f of new Set(index.map((x) => x.family))) urls.push({ url: `${SITE_URL}/rankings/topic/${topicSlug(f)}`, changeFrequency: 'monthly', priority: 0.6 })
  const months = archiveMonths(index)
  if (months.length) {
    urls.push({ url: `${SITE_URL}/rankings/archive`, lastModified: `${months[0]}-01`, changeFrequency: 'monthly', priority: 0.5 })
    for (const ed of months) urls.push({ url: `${SITE_URL}/rankings/archive/${ed}`, lastModified: `${ed}-01`, changeFrequency: ed === months[0] ? 'monthly' : 'never', priority: 0.5 })
  }
  // The cities-that-pay-you-to-move list and its place pages (src/lib/relocate).
  urls.push({ url: `${SITE_URL}${LIST_PATH}`, changeFrequency: 'monthly', priority: 0.8 })
  for (const p of RELOCATE_PROGRAMS) urls.push({ url: `${SITE_URL}${placePath(p.slug)}`, changeFrequency: 'monthly', priority: 0.6 })
  // The place rankings (src/lib/rankings/place-lists.ts).
  urls.push({ url: `${SITE_URL}${PLACES_PATH}`, changeFrequency: 'monthly', priority: 0.7 })
  for (const l of PLACE_LISTS) urls.push({ url: `${SITE_URL}${placeListPath(l.slug)}`, changeFrequency: 'monthly', priority: 0.7 })
  // City against city (src/lib/places/compare-cities.ts): the published pairs only.
  urls.push({ url: `${SITE_URL}${COMPARE_PATH}`, changeFrequency: 'monthly', priority: 0.6 })
  for (const p of await publishedPairs().catch(() => [])) urls.push({ url: `${SITE_URL}${COMPARE_PATH}/${p.slug}`, changeFrequency: 'monthly', priority: 0.6 })
  // The fractional-work platforms list, its profession pages and its platform pages (src/lib/fractional).
  urls.push({ url: `${SITE_URL}${FRACTIONAL_PATH}`, changeFrequency: 'monthly', priority: 0.8 })
  for (const k of PROFESSION_KEYS) if (forProfession(k).length) urls.push({ url: `${SITE_URL}${professionPath(k)}`, changeFrequency: 'monthly', priority: 0.7 })
  for (const p of FRACTIONAL_PLATFORMS) urls.push({ url: `${SITE_URL}${platformPath(p.slug)}`, changeFrequency: 'monthly', priority: 0.7 })
  for (const slug of await skillPageSlugs().catch(() => [])) urls.push({ url: `${SITE_URL}/ai-skills/${slug}`, changeFrequency: 'monthly', priority: 0.5 })
  return urls
}
