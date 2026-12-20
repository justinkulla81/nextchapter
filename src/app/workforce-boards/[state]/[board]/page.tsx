import { workforceBoardSeo } from '@/lib/seo/templates'

/** The official name with the name the board goes by, when it has one: "Greater Louisville Workforce Development Board (KentuckianaWorks)". */
const boardDisplayName = (r: { name: string; knownAs?: string | null }) => (r.knownAs ? `${r.name} (${r.knownAs})` : r.name)
import { publishedContentForSource } from '@/lib/public-page/store'
import type { Metadata } from 'next'
import { notFound, permanentRedirect, redirect } from 'next/navigation'
import { eventsForEmployerNames } from '@/lib/events/sec-events'
import { noticesForOrgPage } from '@/lib/seo/org-notices'
import { OrgPageView } from '@/components/seo/OrgPageView'
import { canonical } from '@/lib/seo/canonical'
import { areaHiring, claimSlugFor, getOrgPage, isOrgStateSlug, renamedOrgSlug } from '@/lib/seo/org-pages'
import { stateName } from '@/lib/seo/states'
import { titleMeta } from '@/lib/seo/title'
import { getOrgBrand } from '@/lib/branding/store'
import { boardWageHistory } from '@/lib/workforce/board-wage-history'
import { boardConnectionCount } from '@/lib/affiliations/public-count'
import { PLACE_PROGRAMS, loadMetroStats, metroName } from '@/lib/rankings/place-lists-data'
import { metroForCounties, placeStandings } from '@/lib/rankings/place-standing'
import type { OrgPage } from '@/lib/seo/org-pages'

/** Where the board's metro (or, statewide or outside a metro, its state) stands on the place rankings. One held row (~0.4 MB, 6 h). */
async function standingsFor(p: OrgPage) {
  const stats = await loadMetroStats()
  const metros = stats?.metros ?? []
  const metro = p.area.statewide ? null : metroForCounties(p.area.counties.map((c) => c.fips).filter((f): f is string => !!f), metros)
  const standings = placeStandings({ metro, state: p.row.state }, PLACE_PROGRAMS, metros, metroName)
  return standings.length ? { metro: metro ? metro.name : null, standings } : null
}

// A workforce board's page: who it is and what it serves, plus (shared with the job center and economic development
// pages, src/components/seo/OrgPageView.tsx) the jobs open in its area, the employers hiring, colleges and the
// other partners there. A page below the content bar (src/lib/seo/org-page-rules.ts) renders but is noindex.
// Rendered per request and kept by Vercel's CDN for 7 days (Vercel-CDN-Cache-Control in next.config.ts), not ISR (2026-12-19), like the
// employer and job pages: ISR bills every saved page as 8 KB writes and crawlers read these pages about once each. CDN cache writes are free.
export const dynamic = 'force-dynamic'

type Params = Promise<{ state: string; board: string }>

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { state, board } = await params
  const p = await getOrgPage('WORKFORCE_BOARD', state, board)
  if (!p) return {}
  const { row, blocks } = p
  return {
    title: titleMeta(workforceBoardSeo(boardDisplayName(row), row.state).title),
    description: `${row.name} in ${stateName(row.state)}: the area it serves, ${blocks.jobsOpen.toLocaleString('en-US')} open professional jobs there, local unemployment and the American Job Centers where job seekers and employers get help.`,
    ...canonical(`/workforce-boards/${state}/${board}`),
    ...(p.indexable ? {} : { robots: { index: false, follow: true } }),
  }
}

export default async function WorkforceBoardPage({ params }: { params: Params }) {
  const { state, board } = await params
  const p = await getOrgPage('WORKFORCE_BOARD', state, board)
  if (!p) {
    // The address was an organization's old slug (records merged since), or a cut-off or mistyped link: send it to the nearest
    // current page, else to the state's list (unknown slugs go to the nearest real page, not a 404).
    const current = await renamedOrgSlug('WORKFORCE_BOARD', state, board)
    if (current) permanentRedirect(`/workforce-boards/${state}/${current}`)
    if (isOrgStateSlug(state)) redirect(`/workforce-boards/${state}`)
    notFound()
  }
  const [hiring, claim, notices, brand, peopleCount, own, wageHistory, standings] = await Promise.all([
    areaHiring(p.row.state, p.area),
    claimSlugFor('WORKFORCE_BOARD', p.row.id),
    noticesForOrgPage(p),
    getOrgBrand('WORKFORCE_BOARD', p.row.id),
    boardConnectionCount([p.row.id, ...(p.row.aliasIds ?? [])]),
    publishedContentForSource('WORKFORCE_BOARD', p.row.id),
    boardWageHistory(p.row.id).catch(() => null),
    standingsFor(p).catch(() => null),
  ])
  const events = await eventsForEmployerNames(hiring.employers.map((e) => e.name)).catch(() => [])
  return <OrgPageView h1={workforceBoardSeo(boardDisplayName(p.row), p.row.state).h1} page={p} path={`/workforce-boards/${state}/${board}`} hiring={hiring} claimSlug={claim} notices={notices} events={events} brand={brand?.pair ?? null} peopleCount={peopleCount} own={own} wageHistory={wageHistory} placeStandings={standings} />
}
