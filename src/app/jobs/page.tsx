import { StructuredData } from '@/components/StructuredData'
import { breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { pageH1, pageSeoMeta } from '@/lib/seo/keywords'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/marketing/PublicSiteChrome'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { JobSearchForm } from '@/components/home/JobSearchForm'
import { JobsViewedTracker } from '@/components/home/JobsViewedTracker'
import { SaveSearchForm } from '@/components/home/SaveSearchForm'
import { PersonalizePanel, PERSONALIZE_HREF } from '@/components/home/PersonalizePanel'
import { allowByIp, HOUR_MS } from '@/lib/security/rate-limit'
import { cleanPublicQuery, searchPublicBoardCached, type PublicBoardResult } from '@/lib/jobs/public-board'
import { companiesLike } from '@/lib/layoffs/let-go'
import { afterLayoffFrom } from '@/lib/layoffs/let-go-types'
import { QUESTIONS_START_HREF } from '@/lib/onboarding/resume-rule'
import { formatRelativeTime } from '@/lib/format-relative-time'
import { Squiggle } from '@/components/ui/squiggle'

// Search results for the homepage job box. Anonymous and unpersonalized by design: newest
// first, matched on the words typed. The panel beside the list says so, and says exactly how
// to get the personalized version. The bare /jobs page is indexed; result pages (any query)
// are not, because they are infinite and thin.

type SearchParams = Promise<Record<string, string | string[] | undefined>>

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const sp = await searchParams
  const searched = ['q', 'loc', 'remote', 'reloc'].some((k) => sp[k] !== undefined && sp[k] !== '')
  return {
    ...pageSeoMeta('/jobs'),
    robots: { index: !searched, follow: true },
    alternates: { canonical: '/jobs' },
  }
}

function salary(min: number | null, max: number | null): string | null {
  const k = (n: number) => `$${Math.round(n / 1000)}k`
  if (min && max) return `${k(min)}–${k(max)}`
  if (min) return `From ${k(min)}`
  if (max) return `Up to ${k(max)}`
  return null
}

export default async function JobsPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  const query = cleanPublicQuery({ q: one(sp.q), loc: one(sp.loc), remote: one(sp.remote), reloc: one(sp.reloc) })

  // "Companies like Amazon": the employers in that company's line of work (from /after-a-layoff). Only narrows a search that has words.
  const likeSlug = one(sp.like)?.slice(0, 80) ?? ''
  const from = afterLayoffFrom(one(sp.from))
  let like: Awaited<ReturnType<typeof companiesLike>> = null

  let result: PublicBoardResult | null = null
  let problem: string | null = null
  const searched = query.q !== '' || query.loc !== '' || query.remote || !!query.relocators
  // Only typed searches count toward the limit, so crawlers can always read the bare page.
  if (searched && !(await allowByIp('public-jobs', 60, HOUR_MS))) {
    problem = 'You have searched a lot this hour. Join free to keep searching.'
  } else {
    try {
      if (likeSlug && query.q) like = await companiesLike(likeSlug).catch(() => null)
      result = await searchPublicBoardCached(like ? { ...query, companies: like.employers } : query)
    } catch (error) {
      console.error('public job search failed:', error instanceof Error ? error.message : error)
      problem = 'Search is unavailable right now. Try again in a minute.'
    }
  }

  const jobs = result?.jobs ?? []
  const what = [query.q, query.loc, query.remote ? 'remote' : '', query.relocators ? 'open to relocators' : '', like ? `companies like ${like.company.name}` : ''].filter(Boolean).join(' · ')
  // The "Open to relocators" filter: the same search with reloc=1 added or taken off.
  const keep: Record<string, string> = { ...(like ? { like: like.company.slug } : {}), ...(from ? { from } : {}) }
  const words = { ...(query.q ? { q: query.q } : {}), ...(query.loc ? { loc: query.loc } : {}), ...(query.remote ? { remote: '1' } : {}) }
  const relocHref = `/jobs?${new URLSearchParams({ ...words, ...keep, ...(query.relocators ? {} : { reloc: '1' }) })}`
  const everyCompanyHref = `/jobs?${new URLSearchParams({ ...words, ...(from ? { from } : {}), ...(query.relocators ? { reloc: '1' } : {}) })}`
  // Their email was saved a moment ago on /after-a-layoff: say so instead of asking for it again.
  const saved = from && (one(sp.saved) === 'emailed' || one(sp.saved) === 'yes') ? one(sp.saved) : null

  return (
    <div className="theme-redesign flex flex-1 flex-col bg-white text-ink">
      <StructuredData data={breadcrumbJsonLd([{ name: 'Job search', path: '/jobs' }])} />
      <header>
        <SiteNav />
      </header>
      {result && (
        <JobsViewedTracker q={query.q} loc={query.loc} remote={query.remote} total={result.total} shown={jobs.length} />
      )}

      <main className="mx-auto w-full max-w-5xl px-6 pb-16">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {searched ? `Jobs for “${what}”` : pageH1('/jobs', 'Newest openings')}
        </h1>
        <Squiggle className="mt-2" />
        <div className="mt-6">
          <JobSearchForm source="results" initialQ={query.q} initialLoc={query.loc} initialRemote={query.remote} keep={keep} />
          {like && (
            <TrackedLink
              href={everyCompanyHref}
              event="jobs_like_filter_removed"
              properties={{ like: like.company.slug, q: query.q, loc: query.loc, remote: query.remote }}
              prefetch={false}
              ariaLabel={`Showing only companies like ${like.company.name}. Search every company.`}
              className="mt-3 mr-2 inline-flex h-8 items-center rounded-full border border-ink bg-muted px-3 text-sm font-semibold"
            >
              Companies like {like.company.name}: on
            </TrackedLink>
          )}
          <TrackedLink
            href={relocHref}
            event="relocators_filter_used"
            properties={{ on: !query.relocators, q: query.q, loc: query.loc, remote: query.remote }}
            prefetch={false}
            ariaLabel={query.relocators ? 'Open to relocators filter is on. Turn it off.' : 'Show only jobs open to relocators: the employer said it considers candidates relocating, or the posting mentions relocation assistance.'}
            className={`mt-3 inline-flex h-8 items-center rounded-full border px-3 text-sm ${query.relocators ? 'border-ink bg-muted font-semibold' : 'border-border text-muted-foreground'}`}
          >
            {query.relocators ? 'Open to relocators: on' : 'Open to relocators'}
          </TrackedLink>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_21rem]">
          <PersonalizePanel href={from ? `${QUESTIONS_START_HREF}&from=${encodeURIComponent(from)}` : undefined} mobileFirst={!from} properties={{ from, placement: 'panel', q: query.q, loc: query.loc, remote: query.remote }} />

          <div className="space-y-4">
            {saved && (
              <p role="status" className="rounded-2xl border border-success/30 bg-success/5 px-4 py-3 text-sm">
                {saved === 'emailed' ? 'We emailed you a link. Click it to get new jobs like these.' : 'Your search is saved.'}
              </p>
            )}
            {problem ? (
              <div className="rounded-2xl border border-border bg-white p-6 text-sm">
                <p>{problem}</p>
                {problem.startsWith('You have searched') && (
                  <TrackedLink
                    href={PERSONALIZE_HREF}
                    event="jobs_page_personalize_clicked"
                    properties={{ placement: 'rate_limit' }}
                    className="mt-3 inline-block font-semibold text-brand underline underline-offset-4"
                  >
                    Join free
                  </TrackedLink>
                )}
              </div>
            ) : jobs.length === 0 ? (
              <div className="rounded-2xl border border-border bg-white p-6 text-sm">
                <p className="font-semibold">No openings matched that search.</p>
                <p className="mt-1 text-muted-foreground">
                  Try fewer words, a state instead of a city, {like ? 'or turn off the company filter.' : 'or turn off Remote only.'} With a profile, we search by your experience instead of keywords.
                </p>
              </div>
            ) : (
              <>
                <p className="mb-3 text-sm text-muted-foreground">
                  {result!.totalCapped ? 'More than' : 'About'} {result!.total.toLocaleString()} US openings{searched ? ' match' : ' right now'}. Showing the {jobs.length} newest.
                </p>
                <ul className="space-y-3">
                  {jobs.map((job) => {
                    const pay = salary(job.salaryMin, job.salaryMax)
                    return (
                      <li key={job.id} className="rounded-2xl border border-border bg-white p-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <TrackedLink
                              href={job.pagePath ?? job.url}
                              event="jobs_page_job_opened"
                              properties={{ jobId: job.id, q: query.q, loc: query.loc, remote: query.remote, target: job.pagePath ? 'job_page' : 'employer_site' }}
                              className="font-semibold underline-offset-2 hover:underline"
                            >
                              {job.title}
                            </TrackedLink>
                            <p className="mt-0.5 text-sm text-muted-foreground">
                              {job.company}
                              {job.location ? ` · ${job.location}` : ''}
                              {pay ? ` · ${pay}` : ''}
                            </p>
                            {job.relocation && (
                              <p className="mt-0.5 text-xs font-medium text-emerald-800" title={job.relocation.why}>
                                {job.relocation.label}
                              </p>
                            )}
                          </div>
                          {job.postedAt && <span className="shrink-0 text-xs text-muted-foreground">{formatRelativeTime(new Date(job.postedAt))}</span>}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
            {!problem && !saved && <SaveSearchForm q={query.q} loc={query.loc} remote={query.remote} />}
            <p className="text-sm text-muted-foreground">
              Between jobs?{' '}
              <TrackedLink
                href="/unemployment-benefits"
                event="jobs_index_unemployment_link_clicked"
                properties={{ searched: !!searched, q: query.q, loc: query.loc, remote: query.remote }}
                className="text-brand underline underline-offset-4"
              >
                Unemployment benefits and severance rules by state
              </TrackedLink>
              . Want part-time or project work?{' '}
              <TrackedLink
                href="/rankings/fractional-work"
                event="fractional_link_clicked"
                properties={{ kind: 'jobs_index_to_list', placement: 'jobs_index', searched: !!searched, q: query.q }}
                className="text-brand underline underline-offset-4"
              >
                Fractional and AI-training work platforms, ranked
              </TrackedLink>
              .
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}
