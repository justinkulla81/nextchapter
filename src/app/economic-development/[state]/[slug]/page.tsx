import type { Metadata } from 'next'
import { publishedContentForSource } from '@/lib/public-page/store'
import { getOrgBrand } from '@/lib/branding/store'
import { notFound, permanentRedirect, redirect } from 'next/navigation'
import { eventsForEmployerNames } from '@/lib/events/sec-events'
import { noticesForOrgPage } from '@/lib/seo/org-notices'
import { OrgPageView } from '@/components/seo/OrgPageView'
import { canonical } from '@/lib/seo/canonical'
import { areaHiring, claimSlugFor, getOrgPage, isOrgStateSlug, renamedOrgSlug } from '@/lib/seo/org-pages'
import { stateName } from '@/lib/seo/states'
import { orgPageTitle } from '@/lib/seo/org-page-rules'
import { titleMeta } from '@/lib/seo/title'
import { orgPlaceStandings } from '@/lib/rankings/place-lists-data'

// One page per organization, built on first visit and refreshed daily. A page below the content bar
// (src/lib/seo/org-page-rules.ts) renders but is noindex and left out of the sitemap.
// Rendered per request and kept by Vercel's CDN for 7 days (Vercel-CDN-Cache-Control in next.config.ts), not ISR (2026-12-19), like the
// employer and job pages: ISR bills every saved page as 8 KB writes and crawlers read these pages about once each. CDN cache writes are free.
export const dynamic = 'force-dynamic'

type Params = Promise<{ state: string; slug: string }>

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { state, slug } = await params
  const p = await getOrgPage('ECON_DEV', state, slug)
  if (!p) return {}
  const { row, blocks } = p
  const st = stateName(row.state)
  return {
    title: titleMeta(orgPageTitle(row)),
    description: `${row.label} ${row.city ? 'in ' + row.city + ', ' + st : 'in ' + st}. ${blocks.jobsOpen.toLocaleString('en-US')} open professional jobs in the area it serves, ${blocks.entryLevel.toLocaleString('en-US')} entry-level, with contact details, colleges and other local help.`,
    ...canonical(`/economic-development/${state}/${slug}`),
    ...(p.indexable ? {} : { robots: { index: false, follow: true } }),
  }
}

export default async function Page({ params }: { params: Params }) {
  const { state, slug } = await params
  const p = await getOrgPage('ECON_DEV', state, slug)
  if (!p) {
    // The address was an organization's old slug (records merged since), or a cut-off or mistyped link: send it to the nearest
    // current page, else to the state's list (unknown slugs go to the nearest real page, not a 404).
    const current = await renamedOrgSlug('ECON_DEV', state, slug)
    if (current) permanentRedirect(`/economic-development/${state}/${current}`)
    if (isOrgStateSlug(state)) redirect(`/economic-development/${state}`)
    notFound()
  }
  const [hiring, claim, notices, brand, own, standings] = await Promise.all([areaHiring(p.row.state, p.area), claimSlugFor('ECON_DEV', p.row.id, p.row.aliasIds), noticesForOrgPage(p), getOrgBrand('ECON_DEV', p.row.id), publishedContentForSource('ECON_DEV', p.row.id), orgPlaceStandings(p).catch(() => null)])
  const events = await eventsForEmployerNames(hiring.employers.map((e) => e.name)).catch(() => [])
  return <OrgPageView page={p} path={`/economic-development/${state}/${slug}`} hiring={hiring} claimSlug={claim} notices={notices} events={events} brand={brand?.pair ?? null} own={own} placeStandings={standings} />
}
