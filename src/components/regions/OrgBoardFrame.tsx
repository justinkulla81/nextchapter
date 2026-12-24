import { TrackedLink } from '@/components/marketing/TrackedLink'
import { RegionBoardFilters } from './RegionBoardFilters'
import { RegionBoardList } from './RegionBoardList'
import { BoardVisitBeacon } from './BoardVisitBeacon'
import { partnerHosts } from '@/lib/regions/board-visits'
import { readableAccent } from '@/lib/regions/board-domain'
import { regionBoardPath, type RegionConfig } from '@/lib/regions/regions'
import { industryNote, type BoardFilter } from '@/lib/regions/region-board'
import type { loadRegionBoard } from '@/lib/regions/region-board-server'

type Board = Awaited<ReturnType<typeof loadRegionBoard>>

/** A logo we can show: an https image or an inline image (the portal's uploaded logos are either). */
const logoSrc = (url: string | null) => (url && (/^https:\/\//.test(url) || /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/.test(url)) ? url : null)

/**
 * The region board on an organization's own address: its logo, name and color in place of our site's header and sign-up box. The
 * organization's color replaces our navy on the filters and links only when white text on it is readable (WCAG AA); otherwise the
 * board keeps navy. Every job opens on NextChapter in a new tab, as in the embed. "Powered by NextChapter" shows on the free plan.
 */
export function OrgBoardFrame({ org, region, filter, board, credit, basePath = '/', countVisits = true }: {
  org: { id: string; name: string; logoUrl: string | null; accentColor: string | null; host: string }
  region: RegionConfig
  filter: BoardFilter
  board: Board | null
  credit: boolean
  basePath?: string
  /** Count the visit for the owner's Monthly activity (off on the dev preview). */
  countVisits?: boolean
}) {
  const accent = readableAccent(org.accentColor)
  // The theme's colors are inlined at build time (@theme inline), so the accent is applied by a rule scoped to this frame. `accent` is a
  // checked six-digit hex (readableAccent), so nothing else can reach the style text.
  const css = accent
    ? `.org-board .bg-navy{background-color:${accent}}.org-board .text-navy,.org-board .text-brand{color:${accent}}.org-board .border-navy{border-color:${accent}}.org-board .focus-visible\\:ring-navy:focus-visible{--tw-ring-color:${accent}}`
    : null
  const logo = logoSrc(org.logoUrl)
  const countyName = (fips: string) => region.counties.find((c) => c.fips === fips)?.name ?? ''
  return (
    <div className="org-board theme-redesign min-h-screen bg-white text-ink">
      {css && <style>{css}</style>}
      {countVisits && <BoardVisitBeacon region={region.slug} partners={partnerHosts(region.embedOrigins)} />}
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- the organization's own logo, any host or an inline image */}
          {logo && <img src={logo} alt="" className="size-10 rounded object-contain" />}
          <p className="text-base font-semibold text-navy">{org.name}</p>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-navy">{region.name} jobs</h1>
          <p className="text-sm text-muted-foreground">
            {board ? `${board.regionTotal.toLocaleString('en-US')} open jobs` : 'Open jobs'} across {region.counties.length} counties in {region.states.join(' and ')}, each on the employer’s own career site.
          </p>
        </div>
        {board ? (
          <>
            <RegionBoardFilters region={region.slug} basePath={basePath} filter={filter} facets={board.facets} counties={region.counties} industries={board.choices.industries} internships={board.choices.internships} roles={region.rolePicks} embed />
            <RegionBoardList region={region.slug} jobs={board.jobs} total={board.total} filter={filter} pages={board.pages} basePath={basePath} countyName={countyName} embed />
          </>
        ) : (
          <div className="rounded-xl border border-border bg-white p-5 text-sm">
            <p className="font-semibold text-ink">The jobs could not be loaded just now.</p>
            <p className="mt-1 text-muted-foreground">Reload the page in a minute.</p>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {region.industriesNote}
          {board && ` ${industryNote(board.choices.unclassified)}`}
          {credit && (
            <>
              {' '}Powered by{' '}
              <TrackedLink
                href={`https://launchyournextchapter.com${regionBoardPath(region.slug)}`}
                event="org_board_credit_clicked"
                properties={{ region: region.slug, institutionId: org.id, host: org.host }}
                className="underline underline-offset-2"
              >
                NextChapter
              </TrackedLink>
              .
            </>
          )}
        </p>
      </main>
    </div>
  )
}
