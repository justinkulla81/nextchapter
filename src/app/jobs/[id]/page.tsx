import type { Metadata } from 'next'
import { getEmployerBrand, employerBrandKey } from '@/lib/branding/store'
import { brandOrFallback } from '@/lib/branding/fallback'
import { OrgBrandScope } from '@/components/branding/OrgBrandScope'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { SiteNav } from '@/components/marketing/PublicSiteChrome'
import { NoExperienceLine } from '@/components/jobs/NoExperienceLine'
import { TrainingProvidedLine } from '@/components/jobs/TrainingProvidedLine'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { canScorePosting } from '@/lib/tools/resume-job-match'
import { JobResumeBox } from '@/components/jobs/JobResumeBox'
import { ApplyAndSave } from '@/components/jobs/ApplyAndSave'
import { ExitIntentCapture } from '@/components/capture/ExitIntentCapture'
import { RegionJobShare } from '@/components/regions/ShareRegionLink'
import { ReturningMemberBanner } from '@/components/jobs/ReturningMemberBanner'
import { ReadFullPostingLink } from '@/components/jobs/ReadFullPostingLink'
import { applySaveEmailOn } from '@/lib/leads/apply-save-config'
import { lifecycleEmailsOn } from '@/lib/leads/lifecycle/config'
import { StructuredData } from '@/components/StructuredData'
import { PayVsMarket } from '@/components/jobs/PayVsMarket'
import { JobAiExposure } from '@/components/jobs/JobAiExposure'
import { EmployerLayoffLine } from '@/components/jobs/EmployerLayoffLine'
import { RecruiterAsk } from '@/components/jobs/RecruiterAsk'
import { showRecruiterAsk } from '@/lib/jobs/recruiter-ask'
import { PublicJobViewTracker } from '@/components/home/PublicJobViewTracker'
import { BoardJobBeacon } from '@/components/jobs/BoardJobBeacon'
import { BoardApplyBeacon } from '@/components/jobs/BoardApplyBeacon'
import { isExcerpt } from '@/lib/jobs/posting-text'
import { testedTitle } from '@/lib/seo/title-test-state'
import { jobTitleB } from '@/lib/seo/title-tests'
import { isFractionalJob } from '@/lib/jobs/work-type'
import { datePostedOf, descriptionParagraphs, isDirectJob, isIndexableJob, isRemoteJob, isStaleJob, jobPageIndexable, jobPostingJsonLd, payLabel, placeLabel } from '@/lib/jobs/public-job-page'
import { pagesShownInSearch } from '@/lib/seo/shown-in-search'
import { ClosedJobView } from '@/components/jobs/ClosedJobView'
import { postedThroughFor } from '@/lib/workforce/public-org-jobs-server'
import { postedThroughLabel } from '@/lib/workforce/public-org-jobs'
import { jobRelocation } from '@/lib/workforce/relocation-network-server'
import { pledgeBadge, primaryTag, tagLabel, tagWhy } from '@/lib/workforce/relocation-network'
import { getClosedJobContext, getJobPageTags, getPublicJob, similarJobsAtCompany, similarJobsLike } from '@/lib/jobs/public-job-page-server'
import { employerPath, isCompanyOfferedToSearch } from '@/lib/seo/employer-pages'
import { getTitleIndex, titlePlaceKeys } from '@/lib/seo/job-titles'
import { baseTitle, titleSlug } from '@/lib/seo/job-title-rules'
import { placeKey, type TitlePlace } from '@/lib/seo/job-title-places'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { BrowseTheSite } from '@/components/marketing/BrowseTheSite'
import { RankingContext } from '@/components/rankings/RankingContext'
import { JobPlaceStandings } from '@/components/seo/PlaceStandings'
import { JobRemoteWorkerPrograms } from '@/components/seo/RemoteWorkerPrograms'
import { cityAwardKeys } from '@/lib/rankings/place-keys'
import { ALL_STATE_CODES, stateName, stateSlug } from '@/lib/seo/states'
import { bucketFromIndustryText, functionByName, functionPath, industryPath } from '@/lib/seo/topics'
import { ClaimSkills } from '@/components/skills/ClaimSkills'
import { loadSkillsMarket } from '@/lib/skills/market-server'
import { skillsForPosting } from '@/lib/skills/for-job'
import { Squiggle } from '@/components/ui/squiggle'

// A public, indexable page for one live job, with Google for Jobs structured data.
// Which jobs get one: the allowlist in src/lib/jobs/public-job-page.ts. Every other id —
// closed, private, unverified, unknown — is a 404 (notFound(), ./not-found.tsx), so
// Google drops a page once its job closes. Rendered on first request and cached (ISR);
// one primary-key read per render. No IP rate limit: crawlers must be able to read it.
//
// Rendered per request and kept by Vercel's CDN for 3 days (Vercel-CDN-Cache-Control in next.config.ts), not ISR (2026-12-17).
// ISR bills every saved page as writes of 8 KB (a job page is ~170 KB of HTML and page data, so ~20 writes), and crawlers walking
// ~570k job pages once each made ISR writes 45% of the Vercel bill (25M writes against 9M reads, Dec 3-17). CDN cache writes are free.
// A closed job still leaves within 3 days, as before.
export const dynamic = 'force-dynamic'

type Params = Promise<{ id: string }>

const loadJob = cache((id: string) => getPublicJob(id, { sharedRow: true }))

async function indexTagFor(job: NonNullable<Awaited<ReturnType<typeof loadJob>>>): Promise<boolean> {
  if (isStaleJob(job)) return false
  if (isIndexableJob(job)) return true
  if (!isDirectJob(job)) return false
  const shown = await pagesShownInSearch().catch(() => new Set<string>())
  return jobPageIndexable(job, shown.has(`/jobs/${job.id}`))
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params
  const job = await loadJob(id)
  if (!job) return { title: 'Job not found', robots: { index: false, follow: true } }
  const place = placeLabel(job)
  const lead = descriptionParagraphs(job.description).join(' ').slice(0, 150).trim()
  return {
    title: await testedTitle(
      'jobs',
      `/jobs/${job.id}`,
      `${job.title} at ${job.companyName}${place ? ` · ${place}` : ''}`,
      jobTitleB(job.title, job.companyName, place, payLabel(job.salaryMin, job.salaryMax, job.payPeriod)),
    ),
    description: `${job.companyName} is hiring a ${job.title}${place ? ` (${place})` : ''}. ${lead}…`,
    alternates: { canonical: `/jobs/${job.id}` },
    // A job with only a snippet of the posting stays visible to visitors but is kept out of search (see isIndexableJob), unless it is
    // on the employer's own career system and Google already shows it (jobPageIndexable). Search Console is read only for those.
    robots: { index: await indexTagFor(job), follow: true },
  }
}

async function titlePlaceFor(slug: string | undefined, state: string | null, city: string | null): Promise<TitlePlace | null> {
  if (!slug || !state) return null
  // Only pairs that have a page: most title-and-place pairs have none, and each was a BoardFigure lookup on every render (titlePlaceKeys).
  // An empty or unreadable index (before the cron's first run) looks both up, as before.
  const exists = await titlePlaceKeys().catch(() => null)
  const keys = [placeKey('city', state, city), placeKey('state', state)].filter((k): k is string => !!k && (!exists?.size || exists.has(`${slug}:${k}`)))
  const found = await Promise.all(keys.map((k) => readBoardFigure<TitlePlace>(`job-title-place:${slug}:${k}`).catch(() => null)))
  return found.find((f) => f && f.jobs > 0) ?? null
}

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export default async function PublicJobPage({ params }: { params: Params }) {
  const { id } = await params
  const job = await loadJob(id)
  // A job with no live listing is not a redirect (Google counts those as soft 404s for job postings). A known job shows open jobs like it,
  // noindex and with no job data, so it leaves Google for Jobs; an unknown id is a 404.
  if (!job) {
    const gone = await getClosedJobContext(id)
    if (!gone) notFound()
    return <ClosedJobView jobId={id} {...gone} />
  }

  // Past the days search engines get, the page still shows the job (isViewableJob) but with no job markup and a note on when it was last confirmed.
  const stale = isStaleJob(job)
  const place = placeLabel(job)
  const pay = payLabel(job.salaryMin, job.salaryMax, job.payPeriod)
  const paragraphs = descriptionParagraphs(job.description)
  // Rows imported before full text was kept still hold a ~1,000-character excerpt until
  // their next import; only those point to the employer's page for the rest.
  const excerpt = isExcerpt(job.description)
  const scorable = !excerpt && canScorePosting(`${job.title}\n${job.description ?? ''}`)
  const remote = isRemoteJob(job)
  // Where the job sits on the industry and function pages. A failed read just leaves the links out.
  const tags = await getJobPageTags(job.id).catch(() => null)
  // The employer's own page lists every open role it has; link to it when that page is offered to search engines.
  const employerHref =
    tags?.company && (await isCompanyOfferedToSearch(tags.company.id).catch(() => false)) ? employerPath(tags.company.canonicalNameNormalized, tags.company.id) : null
  // Other open roles at this employer, linked straight from the page (a failed read leaves the block out).
  const moreAtCompany = await similarJobsAtCompany(tags?.company?.id, job.id)
  // The same occupation at other employers, same state first, so a visitor who is not sold on this one has somewhere to go.
  const likeJobs = await similarJobsLike({ id: job.id, socCode: tags?.socCode, targetFunction: tags?.targetFunction, level: tags?.level, locationState: job.locationState, excludeCompanyId: tags?.company?.id })
  // The title's own page lists every open role with this title; it exists only for titles with enough listings. A failed read just leaves the link out.
  const titleStat = (await getTitleIndex().catch(() => [])).find((t) => t.slug === titleSlug(baseTitle(job.title)))
  // "<title> jobs in <city>" (else the state): a page that outlives this listing, so search visitors and links land somewhere that stays up.
  // One keyed BoardFigure read each; a pair below the page bar has no row and no link.
  const titlePlace = await titlePlaceFor(titleStat?.slug, job.locationState, job.locationCity)
  const industry = bucketFromIndustryText(tags?.industry)
  const fn = functionByName(tags?.targetFunction)
  // The skills this posting names that have a skills page, most asked for first. A failed read just leaves the section out.
  const jobSkills = skillsForPosting(tags?.skills ?? [], await loadSkillsMarket().catch(() => null))
  // The employer's own colors, read from its website (src/lib/branding): a thin strip and the company name only; the buttons stay ours.
  const realBrand = await getEmployerBrand(job.companyName)
  const brand = brandOrFallback(realBrand, employerBrandKey(job.companyName))
  // Director and up at a big company, VP and up at a small one: ask whether they want recruiters in this space (src/lib/jobs/recruiter-ask.ts).
  const recruiterSpace = fn?.name ?? industry ?? baseTitle(job.title)
  // A job an organization posted to the public board (One Louisville and the like) says so, with the employer named above it.
  const postedThrough = await postedThroughFor(job)
  // Relocation (src/lib/workforce/relocation-network.ts): a tag on the job and its employer's pledge. Two keyed reads of tiny tables; empty on failure.
  const relocation = await jobRelocation({ id: job.id, companyId: tags?.company?.id ?? null }).catch(() => ({ tags: [], pledge: null }))
  const relocTag = primaryTag(relocation.tags)
  const askRecruiters = showRecruiterAsk({ title: job.title, description: job.description, companyName: job.companyName, level: tags?.level }, tags?.company?.sizeBand)

  return (
    <OrgBrandScope brand={brand?.pair}>
    <div className="theme-redesign flex flex-1 flex-col bg-white text-ink">
      {!stale && <StructuredData data={jobPostingJsonLd(job)} />}
      <PublicJobViewTracker jobId={job.id} company={job.companyName} remote={remote} hasPay={!!pay} />
      {postedThrough ? <BoardJobBeacon jobId={job.id} applyUrl={job.url} /> : job.url ? <BoardApplyBeacon jobId={job.id} applyUrl={job.url} /> : null}
      <header>
        {/* Apply is the one orange button. */}
        <SiteNav quietCta />
      </header>

      {brand && <div aria-hidden className="h-1.5 w-full" style={{ background: 'linear-gradient(90deg, var(--org-1) 75%, var(--org-2) 75%)' }} />}
      <main className="mx-auto w-full max-w-5xl px-6 pb-16">
        <Link href="/jobs" className="text-sm text-muted-foreground hover:text-foreground">
          ← Search all jobs
        </Link>

        {/* Phones: job and Apply, the résumé box, the posting, then everything around it. Desktop: the résumé box takes the right column. */}
        <article className="mt-4 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{job.title}</h1>
            <Squiggle className="mt-2" />
            <p className="mt-2 text-lg" style={brand ? { color: 'var(--org-1-text)' } : undefined}>{job.companyName}</p>
            {postedThrough ? (
              <p className="mt-0.5 text-sm font-medium text-muted-foreground">{postedThroughLabel(postedThrough.name)}</p>
            ) : (
              realBrand && <p className="mt-0.5 text-xs text-muted-foreground">Listing collected from {job.companyName}&apos;s career site. NextChapter is independent of {job.companyName}.</p>
            )}
            {(relocTag || relocation.pledge) && (
              <p className="mt-1 flex flex-wrap gap-2 text-sm">
                {relocTag && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900" title={tagWhy(relocTag, postedThrough?.name)}>{tagLabel(relocTag)}{relocTag.tag === 'assistance_mentioned' ? ' (found in the posting)' : ''}</span>}
                {relocation.pledge && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900" title="The employer said so through its workforce organization.">{pledgeBadge(relocation.pledge.areaLabel)}</span>}
              </p>
            )}
            <p className="mt-1 text-sm text-muted-foreground">
              {[place, pay, isFractionalJob(job) ? 'Fractional, part-time' : null, `Posted ${dateFmt.format(datePostedOf(job))}`].filter(Boolean).join(' · ')}
            </p>
            {stale && job.lastVerifiedAt && (
              <p className="mt-2 text-sm text-muted-foreground">We last confirmed this job open on {dateFmt.format(job.lastVerifiedAt)}. Check the employer’s site to see if it is still taking applications.</p>
            )}
            <NoExperienceLine jobId={job.id} signals={job.postingSignals} phrase={job.noExperiencePhrase} surface="public_job" className="mt-3 text-base" />
            <TrainingProvidedLine jobId={job.id} signals={job.postingSignals} phrase={job.trainingPhrase} surface="public_job" className="mt-3 text-base" />

            <ReturningMemberBanner jobId={job.id} company={job.companyName} />

            <ApplyAndSave jobId={job.id} company={job.companyName} jobTitle={job.title} industry={industry} applyUrl={job.url} emailOn={applySaveEmailOn() || lifecycleEmailsOn()} reminderOn={lifecycleEmailsOn()} />

            {!stale && <ExitIntentCapture jobId={job.id} company={job.companyName} jobTitle={job.title} industry={industry} />}

            {/* Reached from a region board: "Know someone who'd move back?" with this job's share link (renders nothing otherwise). */}
            <RegionJobShare jobId={job.id} title={job.title} company={job.companyName} />
          </div>

          <aside aria-label="Your résumé and this job" className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            {/* Some postings reach us as their first lines only: too little to score a résumé against. */}
            {scorable && <JobResumeBox jobId={job.id} company={job.companyName} applyUrl={job.url} similarHref={likeJobs.length > 0 ? '#like-jobs' : undefined} />}
            {/* Most visitors land here from a search and have never heard of us: one line on what we are. */}
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              <span className="font-semibold text-ink">Out of work?</span> NextChapter gives unemployed professionals the structure, support, jobs, learning and resources to get back to work faster. Free for Members.{' '}
              <TrackedLink
                href="/start/laid-off"
                event="job_page_laid_off_prompt_clicked"
                properties={{ jobId: job.id, company: job.companyName, placement: 'resume_column' }}
                className="font-medium text-brand underline underline-offset-4"
              >
                See the plan for your first weeks
              </TrackedLink>
            </p>
          </aside>

          <div className="min-w-0 lg:col-start-1">
            <h2 className="font-display text-xl font-semibold">About the job</h2>
            <div className="mt-3 space-y-4 text-[15px] leading-relaxed">
              {paragraphs.map((p, i) => (
                <p key={i} className="whitespace-pre-line">
                  {p}
                </p>
              ))}
            </div>
            {excerpt && (
              <p className="mt-4 text-sm text-muted-foreground">
                This is the start of the posting.{' '}
                <ReadFullPostingLink href={job.url} jobId={job.id} company={job.companyName} />
              </p>
            )}

            {askRecruiters && <RecruiterAsk jobId={job.id} company={job.companyName} space={recruiterSpace} />}

            {employerHref && (
              <p className="mt-6 text-sm">
                <TrackedLink
                  href={employerHref}
                  event="public_job_employer_link_clicked"
                  properties={{ jobId: job.id, company: job.companyName }}
                  className="font-medium text-brand underline underline-offset-4"
                >
                  See every open role at {job.companyName}
                </TrackedLink>
              </p>
            )}

            {(titleStat || industry || fn || job.locationState) && (
              <p className="mt-6 text-sm text-muted-foreground">
                More in{' '}
                {job.locationState && ALL_STATE_CODES.includes(job.locationState) && (
                  <>
                    <Link href={`/places/${stateSlug(job.locationState)}`} className="underline underline-offset-4">{stateName(job.locationState)} job market</Link>
                    {(titleStat || industry || fn) && ' · '}
                  </>
                )}
                {titleStat && titlePlace && (
                  <>
                    <Link href={`/jobs/title/${titleStat.slug}/${titlePlace.key}`} className="underline underline-offset-4">{titleStat.name} jobs in {titlePlace.name} ({titlePlace.jobs.toLocaleString('en-US')})</Link>
                    {' · '}
                  </>
                )}
                {titleStat && (
                  <>
                    <Link href={`/jobs/title/${titleStat.slug}`} className="underline underline-offset-4">All {titleStat.name} jobs ({titleStat.jobs.toLocaleString('en-US')})</Link>
                    {(industry || fn) && ' · '}
                  </>
                )}
                {industry && <Link href={industryPath(industry)} className="underline underline-offset-4">{industry}</Link>}
                {industry && fn && ' · '}
                {fn && <Link href={functionPath(fn.name)} className="underline underline-offset-4">{fn.name} jobs</Link>}
              </p>
            )}

            {moreAtCompany.length > 0 && (
              <section aria-labelledby="more-at-company" className="mt-10">
                <h2 id="more-at-company" className="font-display text-xl font-semibold">More roles at {job.companyName}</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {moreAtCompany.map((j) => (
                    <li key={j.id}>
                      <TrackedLink
                        href={`/jobs/${j.id}`}
                        event="job_page_similar_job_clicked"
                        properties={{ jobId: job.id, toJobId: j.id, company: job.companyName }}
                        className="font-medium text-brand underline underline-offset-4"
                      >
                        {j.title}
                      </TrackedLink>
                      {j.locationCity && j.locationState ? <span className="text-muted-foreground"> · {j.locationCity}, {j.locationState}</span> : null}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {likeJobs.length > 0 && (
              <section aria-labelledby="like-jobs" className="mt-10">
                <h2 id="like-jobs" className="font-display text-xl font-semibold">Similar jobs</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {likeJobs.map((j) => (
                    <li key={j.id}>
                      <TrackedLink prefetch={false} href={`/jobs/${j.id}`} event="job_page_similar_job_clicked" properties={{ jobId: job.id, toJobId: j.id, kind: 'same_occupation' }} className="font-medium text-brand underline underline-offset-4">
                        {j.title}
                      </TrackedLink>
                      <span className="text-muted-foreground"> · {[j.companyName, j.locationCity && j.locationState ? `${j.locationCity}, ${j.locationState}` : j.locationState].filter(Boolean).join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <RankingContext
              surface="job"
              places={job.locationCity && job.locationState ? [{ name: `${job.locationCity}, ${job.locationState}`, keys: cityAwardKeys(job.locationCity, job.locationState) }] : []}
              fn={tags?.targetFunction}
              compact
            />

            {!remote && job.locationState && ALL_STATE_CODES.includes(job.locationState) && <JobPlaceStandings city={job.locationCity} state={job.locationState} />}
            {!remote && job.locationState && ALL_STATE_CODES.includes(job.locationState) && <JobRemoteWorkerPrograms city={job.locationCity} state={job.locationState} />}

            <PayVsMarket jobId={job.id} title={job.title} salaryMin={job.salaryMin} salaryMax={job.salaryMax} payPeriod={job.payPeriod} />

            <JobAiExposure jobId={job.id} socCode={tags?.socCode} />
            <EmployerLayoffLine jobId={job.id} company={job.companyName} />

            {jobSkills.length > 0 && (
              <section aria-labelledby="job-skills" className="mt-10">
                <h2 id="job-skills" className="font-display text-xl font-semibold">Skills this job asks for</h2>
                <p className="mt-1 text-sm text-muted-foreground">Say which you have and which you want to build. We use it to match you to jobs like this one.</p>
                <div className="mt-3"><ClaimSkills skills={jobSkills} source="job_page" /></div>
              </section>
            )}
          </div>
        </article>
        <BrowseTheSite />
      </main>
    </div>
    </OrgBrandScope>
  )
}
