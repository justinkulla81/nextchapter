import { TrackedLink } from '@/components/marketing/TrackedLink'
import { boardQuery, type BoardFilter } from '@/lib/regions/region-board'
import type { RegionBoardJob } from '@/lib/regions/region-board-server'

const SITE = 'https://launchyournextchapter.com'
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/**
 * The region board's list. On our own page a job opens its job page (or the employer's posting for a job with no page of ours);
 * inside an embed every link is a full address that opens in a new tab, so the visitor never leaves the host site's page.
 */
export function RegionBoardList({ region, jobs, total, filter, pages, basePath, countyName, embed = false }: {
  region: string
  jobs: RegionBoardJob[]
  total: number
  filter: BoardFilter
  pages: number
  basePath: string
  countyName: (fips: string) => string
  embed?: boolean
}) {
  if (jobs.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-white p-5 text-sm">
        <p className="font-semibold text-ink">No open jobs match these choices right now.</p>
        <p className="mt-1 text-muted-foreground">
          {filter.kind === 'internships'
            ? 'Employers here list few internships on their career sites. Try All jobs, or another county.'
            : 'Try All counties or All industries; new jobs are added every day.'}
        </p>
      </div>
    )
  }
  const link = (href: string) => (embed && href.startsWith('/') ? `${SITE}${href}` : href)
  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">
        {total.toLocaleString('en-US')} open {total === 1 ? 'job' : 'jobs'}, newest first. Each was checked open on the employer’s own career site within the last two weeks.
      </p>
      <ul className="divide-y divide-border rounded-xl border border-border bg-white">
        {jobs.map((j) => (
          <li key={j.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <TrackedLink
                prefetch={false}
                href={link(j.href)}
                event="region_board_job_opened"
                properties={{ region, jobId: j.id, pinned: !!j.pinned, county: j.county, industry: j.industry, kind: filter.kind, target: j.external ? 'employer_site' : 'job_page', embed }}
                className="font-medium text-navy hover:underline"
              >
                {j.title}
              </TrackedLink>
              {j.pinned && <span className="ml-2 rounded-full bg-tint-mint px-2 py-0.5 text-xs font-medium text-navy">Featured</span>}
              <p className="text-sm text-muted-foreground">
                {j.company} · {j.city}, {j.state} · {countyName(j.county)}
                {j.ai && <span className="ml-2 rounded-full bg-tint-sky px-2 py-0.5 text-xs font-medium text-navy">AI skills</span>}
                {j.intern && <span className="ml-2 rounded-full bg-tint-sun px-2 py-0.5 text-xs font-medium text-navy">Internship</span>}
              </p>
            </div>
            <p className="text-sm tabular-nums text-muted-foreground">{j.pay ? `${j.pay} · ` : ''}{day(j.at)}</p>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label="Pages" className="mt-3 flex items-center gap-4 text-sm">
          {filter.page > 1 && (
            <TrackedLink prefetch={false} rel="nofollow" href={`${basePath}${boardQuery({ ...filter, page: filter.page - 1 })}`} event="region_board_paged" properties={{ region, page: filter.page - 1, embed }} className="font-semibold text-brand underline underline-offset-4">
              Newer jobs
            </TrackedLink>
          )}
          <span className="text-muted-foreground">Page {filter.page} of {pages}</span>
          {filter.page < pages && (
            <TrackedLink prefetch={false} rel="nofollow" href={`${basePath}${boardQuery({ ...filter, page: filter.page + 1 })}`} event="region_board_paged" properties={{ region, page: filter.page + 1, embed }} className="font-semibold text-brand underline underline-offset-4">
              Older jobs
            </TrackedLink>
          )}
        </nav>
      )}
    </>
  )
}
