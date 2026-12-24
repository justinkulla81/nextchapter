import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SeoPage } from '@/components/seo/SeoPage'
import { RegionSignupForm } from '@/components/regions/RegionSignupForm'
import { saveRegionSignup } from '@/lib/regions/region-signup-actions'
import { boardRoleLabel } from '@/lib/regions/board-roles'
import { titleMeta } from '@/lib/seo/title'
import { regionBoardPath, regionBySlug } from '@/lib/regions/regions'
import { parseBoardFilter, savedSearchLabel, savedSearchQuery } from '@/lib/regions/region-board'

// A region board's weekly job email: the board's one sign-up (RegionSignupForm; the page's one registration ask, in place of the next-step box) and, after the
// confirm click, the "you're in" note. Kept out of search: the board is the page to find.
export const dynamic = 'force-dynamic'

type Params = Promise<{ region: string }>
type SearchParams = Promise<Record<string, string | string[] | undefined>>

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const region = regionBySlug((await params).region)
  return { title: titleMeta(region ? `${region.name} Job Alerts` : 'Job alerts'), robots: { index: false, follow: true } }
}

export default async function RegionAlertsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const region = regionBySlug((await params).region)
  if (!region) notFound()
  const sp = await searchParams
  const confirmed = sp.confirmed === '1'
  const board = regionBoardPath(region.slug)
  // "Email me new jobs for this search" on the board: its filters, made safe the way the board reads them.
  const raw = typeof sp.search === 'string' ? sp.search.slice(0, 600) : ''
  const saved = raw ? parseBoardFilter(region, Object.fromEntries(new URLSearchParams(raw))) : null
  const query = saved ? savedSearchQuery(saved) : ''
  const search = saved && query ? { query, label: savedSearchLabel(saved, region), boardHref: `${board}?${query}` } : undefined
  const h1 = confirmed ? 'Your weekly job email is on' : `${region.name} job alerts`
  return (
    <SeoPage
      trail={[{ name: 'Jobs', path: '/jobs' }, { name: `${region.name} jobs`, path: board }, { name: 'Job alerts', path: `${board}/alerts` }]}
      h1={h1}
      lede={
        confirmed ? (
          <p>Each week, when there are new jobs that match, we email you up to eight of them from employers’ own career sites across {region.name}’s {region.counties.length} counties.</p>
        ) : (
          <p>
            {search
              ? `New jobs that match your search across ${region.name}’s ${region.counties.length} counties, once a week.`
              : `New jobs across ${region.name}’s ${region.counties.length} counties, once a week. Pick the role you want, or leave it blank for every new job.`}
          </p>
        )
      }
      box={confirmed ? <span /> : <div className="mt-6"><RegionSignupForm region={region.slug} regionName={region.name} roles={(region.rolePicks ?? []).map((r) => ({ key: r, label: boardRoleLabel(r) }))} action={saveRegionSignup.bind(null, region.slug)} search={search} orgName={region.ownerSlug ? region.orgName : null} /></div>}
      boxFirst
    >
      <p className="mt-8 text-sm">
        <Link href={board} className="font-semibold text-brand underline underline-offset-4">
          See every open job in {region.name}
        </Link>
      </p>
    </SeoPage>
  )
}
