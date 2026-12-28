// Talent Hub › Board curation, Board results, Newsletter and posts: the owner tools for an organization's region board
// (src/lib/regions/board-owner.ts). Server side: reads the data and hands it to the presentational views (BoardOwnerViews.tsx).
//
// Data use: the region's job snapshot is the board's own shared copy (no extra database read); Board results reads the jobs posted
// through the board (narrow rows by the postedThroughInstitutionId index) and their BoardJobStat rows; nothing reads posting text.

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { pinBoardJob, setBoardMode, setEmployerOnBoard, setFilledAsk } from '@/app/i/[slug]/(portal)/board-owner-actions'
import { applyCuration, boardEmployers, newsletterBlock, type BoardCuration } from '@/lib/regions/board-owner'
import { loadBoardResults, loadCurationView, readInstitutionCuration, regionAlertCount, regionOwnedBy } from '@/lib/regions/board-owner-server'
import { finishRegionPage, loadRegionCoverage, loadRegionJobs } from '@/lib/regions/region-board-server'
import { RegionCoverageLine } from '@/components/regions/RegionCoverageLine'
import { regionBoardPath, regionEmbedPath, type RegionConfig } from '@/lib/regions/regions'
import { BoardCurationView, BoardNewsView, BoardResultsView } from './BoardOwnerViews'

const SITE = 'https://launchyournextchapter.com'
const DAY_MS = 86_400_000
type Props = { ctx: WorkspaceContext; base: string }

/** The organization's own staff (and NextChapter staff) see every count; a view-only seat or a demo guest sees counts of 10 and up. */
export const isBoardStaff = (ctx: WorkspaceContext) => ctx.mode === 'view-as' || ctx.mode === 'demo-admin' || (ctx.mode === 'own' && !ctx.readOnly)

function NoRegion() {
  return (
    <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
      Your organization does not run a region job board yet. NextChapter sets one up from your counties; then this page chooses its employers and pinned jobs.
    </p>
  )
}

function Unavailable() {
  return <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">This could not be loaded just now. Reload the page in a minute.</p>
}

export async function HubBoardCuration({ ctx }: Props) {
  const region = regionOwnedBy(ctx.institution.slug)
  if (!region) return <NoRegion />
  const [view, coverage] = await Promise.all([loadCurationView(region, ctx.institution.id, loadRegionJobs).catch(() => null), loadRegionCoverage(region).catch(() => null)])
  if (!view) return <Unavailable />
  const slug = ctx.institution.slug
  const toJob = (j: { id: string; title: string; company: string; city: string; pinned: boolean }) => ({ id: j.id, title: j.title, company: j.company, city: j.city, pinned: j.pinned })
  return (
    <div className="space-y-6">
      {coverage && <RegionCoverageLine line={coverage.line} how={coverage.how} regionSlug={region.slug} placement="board_curation" />}
      <BoardCurationView
        regionName={region.name}
        boardUrl={`${SITE}${regionBoardPath(region.slug)}`}
        embedUrl={`${SITE}${regionEmbedPath(region.slug)}`}
        curation={view.curation}
        employers={view.employers}
        jobs={view.jobs.map(toJob)}
        pinnedJobs={view.jobs.filter((j) => j.pinned).map(toJob)}
        shown={view.shown}
        total={view.total}
        readOnly={ctx.readOnly}
        demo={ctx.institution.isDemo}
        actions={{ mode: setBoardMode.bind(null, slug), employer: setEmployerOnBoard.bind(null, slug), pin: pinBoardJob.bind(null, slug), filledAsk: setFilledAsk.bind(null, slug) }}
      />
    </div>
  )
}

const day = (d: Date) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(d)

export async function HubBoardResults({ ctx }: Props) {
  const data = await loadBoardResults(ctx.institution.id).catch((e) => {
    console.error('board results failed:', e instanceof Error ? e.message : e)
    return null
  })
  if (!data) return <Unavailable />
  return (
    <BoardResultsView
      months={data.months}
      staff={isBoardStaff(ctx)}
      tracking={data.tracking}
      csvHref={`/i/${ctx.institution.slug}/export/board-results`}
      jobs={data.jobs.map((j) => ({ id: j.id, title: j.title, company: j.company, posted: day(j.postedAt), open: j.open, views: j.views, applications: j.applications, filled: j.filled, viaBoard: j.viaBoard, asked: !!j.askedAt }))}
    />
  )
}

/** The month's newsletter inputs from the region's snapshot as the board shows it (curation applied). */
async function newsletterInput(region: RegionConfig, curation: BoardCuration, now = new Date()) {
  const all = applyCuration((await loadRegionJobs(region)).filter((j) => !j.intern), curation)
  const t = +now
  const recent = all.filter((j) => t - +new Date(j.at) <= 30 * DAY_MS)
  const prior = all.filter((j) => t - +new Date(j.at) > 30 * DAY_MS && t - +new Date(j.at) <= 60 * DAY_MS)
  // Pinned jobs lead; then the newest from different employers, so the block is not five jobs at one company.
  const picked: typeof all = []
  const seen = new Set<string>()
  for (const j of [...all.filter((x) => x.pinned), ...recent]) {
    if (picked.length >= 8) break
    if (seen.has(j.company) && !j.pinned) continue
    seen.add(j.company)
    picked.push(j)
  }
  const live = (await finishRegionPage(picked)).slice(0, 5)
  const utm = `utm_source=newsletter&utm_medium=email&utm_campaign=${region.slug}`
  return {
    jobs: live.map((j) => ({ title: j.title, company: j.company, city: j.city, url: j.href.startsWith('/') ? `${SITE}${j.href}?${utm}` : j.href })),
    employers: boardEmployers(recent).slice(0, 3).map((e) => ({ name: e.name, jobs: e.jobs })),
    newJobs: recent.length,
    priorJobs: prior.length,
    utm,
  }
}

export async function HubBoardNews({ ctx }: Props) {
  const region = regionOwnedBy(ctx.institution.slug)
  if (!region) return <NoRegion />
  const now = new Date()
  const [curation, alertCount] = await Promise.all([readInstitutionCuration(ctx.institution.id).catch(() => null), regionAlertCount(region.slug)])
  const input = curation ? await newsletterInput(region, curation, now).catch(() => null) : null
  if (!input) return <Unavailable />
  const month = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'America/New_York' }).format(now)
  const alertsUrl = `${SITE}${regionBoardPath(region.slug)}/alerts`
  const block = newsletterBlock({
    regionName: region.name,
    orgName: ctx.institution.programBrandName || ctx.institution.name,
    boardUrl: `${SITE}${regionBoardPath(region.slug)}?${input.utm}`,
    alertsUrl: `${alertsUrl}?${input.utm}`,
    monthLabel: month,
    jobs: input.jobs,
    employers: input.employers,
    newJobs: input.newJobs,
    priorJobs: input.priorJobs,
  })
  return <BoardNewsView block={block} monthLabel={month} alertCount={alertCount} alertsUrl={alertsUrl} staff={isBoardStaff(ctx)} />
}
