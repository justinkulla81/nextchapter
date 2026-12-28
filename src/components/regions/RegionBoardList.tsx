import { TrackedLink } from '@/components/marketing/TrackedLink'
import { boardQuery, pagerPages, type BoardFilter } from '@/lib/regions/region-board'
import type { RegionBoardJob } from '@/lib/regions/region-board-server'
import { boardRoleLabel } from '@/lib/regions/board-roles'

const SITE = 'https://launchyournextchapter.com'
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/**
 * The region board's list. On our own page a job opens its job page (or the employer's posting for a job with no page of ours);
 * inside an embed every link is a full address that opens in a new tab, so the visitor never leaves the host site's page.
 */
export function RegionBoardList({ region, jobs, total, filter, pages, basePath, countyName, fromName = null, order = 'newest first', embed = false }: {
  region: string
  jobs: RegionBoardJob[]
  total: number
  filter: BoardFilter
  pages: number
  basePath: string
  countyName: (fips: string) => string
  /** The visitor's metro when they compare pay ("Chicago"), for the note on how the comparison is made. */
  fromName?: string | null
  order?: string
  embed?: boolean
}) {
  if (jobs.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-white p-5 text-sm">
        <p className="font-semibold text-ink">{filter.role ? `No ${boardRoleLabel(filter.role).toLowerCase()} jobs match these choices right now.` : 'No open jobs match these choices right now.'}</p>
        <p className="mt-1 text-muted-foreground">
          {filter.kind === 'internships'
            ? 'Employers here list few internships on their career sites. Try All jobs, or another county.'
            : filter.role
              ? 'Roles are read from job titles. Remove another filter above, or the role, to see more; new jobs are added every day.'
              : 'Remove a filter above to see more; new jobs are added every day.'}
        </p>
      </div>
    )
  }
  const link = (href: string) => (embed && href.startsWith('/') ? `${SITE}${href}` : href)
  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">
        {total.toLocaleString('en-US')} open {total === 1 ? 'job' : 'jobs'}, {order}. Each was checked open on the employer’s own career site within the last two weeks.
        {fromName && ` “Like … in ${fromName}” is the same pay in ${fromName}’s prices (housing included), from the two places’ federal price levels.`}
      </p>
      <ul className="divide-y divide-border rounded-xl border border-border bg-white">
        {jobs.map((j) => (
          <li key={j.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
            <div className="min-w-0">
              {/* data-board-job: the board's job click count for the state grant report (BoardVisitBeacon). */}
              <span data-board-job={j.id} data-board-direct={j.external ? '1' : '0'}>
              <TrackedLink
                prefetch={false}
                href={link(j.href)}
                event="region_board_job_opened"
                properties={{ region, jobId: j.id, pinned: !!j.pinned, county: j.county, industry: j.industry, kind: filter.kind, sort: filter.sort, fit: j.fitLabel ?? null, target: j.external ? 'employer_site' : 'job_page', embed }}
                className="font-medium text-navy hover:underline"
              >
                {j.title}
              </TrackedLink>
              </span>
              {j.pinned && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-tint-mint px-2 py-0.5 text-xs font-medium text-navy">Featured</span>}
              {j.fitLabel && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-tint-sky px-2 py-0.5 text-xs font-medium text-navy">{j.fitLabel}</span>}
              <p className="text-sm text-muted-foreground">
                {j.company} · {j.city}, {j.state} · {countyName(j.county)}
                {j.ai && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-tint-sky px-2 py-0.5 text-xs font-medium text-navy">AI skills</span>}
                {j.intern && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-tint-sun px-2 py-0.5 text-xs font-medium text-navy">Internship</span>}
                {j.reloc && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-navy">Open to relocators</span>}
              </p>
            </div>
            <div className="text-sm tabular-nums text-muted-foreground sm:text-right">
              <p>{j.pay ? `${j.pay} · ` : ''}{day(j.at)}</p>
              {j.payThere && <p className="text-xs text-ink">{j.payThere}</p>}
            </div>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {filter.page > 1 && (
            <TrackedLink prefetch={false} rel="nofollow" href={`${basePath}${boardQuery({ ...filter, page: filter.page - 1 })}`} event="region_board_paged" properties={{ region, page: filter.page - 1, pages, via: 'newer', embed }} className="font-semibold text-brand underline underline-offset-4">
              Newer jobs
            </TrackedLink>
          )}
          {/* Every page can be reached: the first, the last and the pages around this one, so the oldest jobs are two clicks away. */}
          <span className="flex flex-wrap items-center gap-1">
            {pagerPages(filter.page, pages).map((p, i) =>
              p === null ? (
                <span key={`gap${i}`} className="px-1 text-muted-foreground" aria-hidden="true">…</span>
              ) : p === filter.page ? (
                <span key={p} aria-current="page" className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md bg-muted px-2 font-semibold text-ink">{p}</span>
              ) : (
                <TrackedLink key={p} prefetch={false} rel="nofollow" href={`${basePath}${boardQuery({ ...filter, page: p })}`} event="region_board_paged" properties={{ region, page: p, pages, via: 'number', embed }} ariaLabel={`Page ${p} of ${pages}`} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md px-2 text-navy underline underline-offset-4 hover:bg-muted">
                  {p}
                </TrackedLink>
              ),
            )}
          </span>
          {filter.page < pages && (
            <TrackedLink prefetch={false} rel="nofollow" href={`${basePath}${boardQuery({ ...filter, page: filter.page + 1 })}`} event="region_board_paged" properties={{ region, page: filter.page + 1, pages, via: 'older', embed }} className="font-semibold text-brand underline underline-offset-4">
              Older jobs
            </TrackedLink>
          )}
        </nav>
      )}
    </>
  )
}
