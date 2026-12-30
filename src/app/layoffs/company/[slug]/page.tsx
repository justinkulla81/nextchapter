import { meetsCompanyLayoffBar } from '@/lib/seo/page-bars'
import { ResumeMatchBox } from '@/components/capture/ResumeMatchBox'
import { shownInSearch } from '@/lib/seo/shown-in-search'
import { YourState } from '@/components/capture/YourState'
import { announcedStatus, layoffsAnnouncedDescription, layoffsAnnouncedTitle, layoffsCompanySeo } from '@/lib/seo/templates'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ShareWithTeam } from '@/components/share/ShareWithTeam'
import { FeedLine } from '@/components/seo/FeedLine'
import { permanentRedirect } from 'next/navigation'
import { PublicSiteHeader, PublicSiteFooter } from '@/components/marketing/PublicSiteChrome'
import { CompanyLayoffGuide } from '@/components/layoffs/CompanyLayoffGuide'
import { buildLayoffGuide } from '@/lib/warn/layoff-guide'
import { filingFacts, guidePrograms } from '@/lib/warn/layoff-guide-programs'
import { NoFilingPage } from '@/components/layoffs/NoFilingPage'
import { getKnownEmployer } from '@/lib/warn/known-employer'
import { NO_LAYOFF_PAGE } from '@/lib/warn/no-layoff-page'
import { offeredCompanyIds } from '@/lib/seo/employer-pages'
import { CiteThisData } from '@/components/layoffs/CiteThisData'
import { LatestFilings, filingDateLabel } from '@/components/layoffs/LatestFilings'
import { StructuredData } from '@/components/StructuredData'
import { MONTH_SLUGS, monthName } from '@/lib/layoffs/monthly'
import { FIRST_LAYOFF_YEAR, headlineLayoffYear, layoffYearPath } from '@/lib/layoffs/year'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { BoardList, NoticeTable } from '@/components/layoffs/NoticeTable'
import { canonical } from '@/lib/seo/canonical'
import { isNetworkCompany, primaryState } from '@/lib/network/eligibility'
import { OutreachRequestBlock } from '@/components/network/OutreachRequestBlock'
import { NetworkHero } from '@/components/network/NetworkHero'
import { articleJsonLd, breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { stateName, stateSlug } from '@/lib/seo/states'
import { getRecentNotices } from '@/lib/seo/topic-data'
import { industryPath } from '@/lib/seo/topics'
import { liveSegmentsForBucket } from '@/lib/segments/page-data'
import { getCompanies, getNewsMentions, type CompanySummary, mergedSlug, noticeDay, resolveCompanySlug, stripSlugSuffixes } from '@/lib/warn/layoff-pages'
import { titleMeta } from '@/lib/seo/title'
import { LAYOFF_TOOL_LINKS, noticePlaceLinks, stateHelpLinks, type CrossLink } from '@/lib/seo/layoff-links'
import { StatementForm } from '@/components/employers/StatementForm'
import { approvedStatementMap } from '@/lib/employer-statements/store'
import { CompanyStoriesSection } from '@/components/layoff-stories/CompanyStoriesSection'
import { approvedStories, storyNumbersFor } from '@/lib/layoff-stories/store'
import { getAnnouncements, hasRecentAnnouncement, type CompanyAnnouncements } from '@/lib/warn/company-announcements'
import { getEmployerBrand } from '@/lib/branding/store'
import { brandOrFallback } from '@/lib/branding/fallback'
import { employerBrandKey } from '@/lib/branding/store'
import { OrgBrandScope } from '@/components/branding/OrgBrandScope'
import { AffectedPrompt } from '@/components/layoffs/landing/AffectedPrompt'
import { ClaimHint } from '@/components/seo/ClaimHint'
import { LandingHero } from '@/components/layoffs/landing/LandingHero'
import { SituationFlow } from '@/components/layoffs/landing/SituationFlow'
import { SearchTimeFacts } from '@/components/layoffs/landing/SearchTimeFacts'
import { PeerEmployers } from '@/components/layoffs/landing/PeerEmployers'
import { landingHeadline, landingVariant, layoffFactLine, reportLine } from '@/lib/layoffs/landing'
import { searchSchools } from '@/lib/layoffs/landing-actions'
import { getPeerEmployers } from '@/lib/layoffs/peers'
import { BUYOUT_UNEMPLOYMENT_CHECKED, buyoutRuleFor } from '@/lib/warn/buyout-unemployment'
import { submitJourneyLead } from '@/lib/leads/actions'
import { STATE_UI } from '@/lib/data/state-ui'
import { TREATMENT_PHRASE } from '@/lib/severance/calc'
import { severanceByState } from '@/lib/severance/state-groups'
import { PartnerHiringBox } from '@/components/partners/PartnerHiringBox'
import { partnerBoxForPage } from '@/lib/regions/partner-benefits-server'

// Pages are built on first visit and refreshed daily; there are over a
// thousand employers, too many to prerender on every deploy.
// Rendered per request and kept by Vercel's CDN for 1 day (Vercel-CDN-Cache-Control in next.config.ts), not ISR (2026-12-19), like the
// job pages: ISR bills every saved page as 8 KB writes (~25 per page here) and crawlers read these pages about once each. CDN cache writes are free.
export const dynamic = 'force-dynamic'

async function load(slug: string) {
  const companies = await getCompanies()
  const c = companies.get(slug)
  if (c && mergedSlug(slug) === slug) return c
  if (mergedSlug(slug) !== slug && companies.has(mergedSlug(slug))) permanentRedirect(`/layoffs/company/${mergedSlug(slug)}`)
  // A spelling from before one employer's filings were merged ("intel-corporation" → "intel").
  const merged = stripSlugSuffixes(slug)
  if (merged !== slug && companies.has(merged)) permanentRedirect(`/layoffs/company/${merged}`)
  // A fuller or shorter spelling of an employer we do have ("woodbridge-group-lansing").
  const alias = resolveCompanySlug(slug, companies.keys())
  if (alias && alias !== slug) permanentRedirect(`/layoffs/company/${alias}`)
  return null
}

/** The employer's WARN record and its announcements; an employer with only announcements gets a page with no notices. */
async function loadPage(slug: string): Promise<{ c: CompanySummary; ann: CompanyAnnouncements | undefined } | null> {
  // A failed lookup must not look like "no announcements": for an employer with no WARN filing that becomes the redirect below,
  // and the redirect is cached for a day (see the page's own note). An error is not cached, so the next visit retries.
  const announcements = await getAnnouncements()
  const ann = announcements.get(slug)
  const c = await load(slug)
  if (c) return { c, ann }
  if (ann) return { c: { slug, name: ann.name, notices: [], latest: ann.latest, states: [] }, ann }
  return null
}

/** The county or city named most often in a state's notices, to find programs for where the layoff is. */
function guidePlaces(c: CompanySummary): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const state of c.states) {
    const counts = new Map<string, number>()
    for (const n of c.notices) if (n.state === state && n.place) counts.set(n.place, (counts.get(n.place) ?? 0) + 1)
    out[state] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  }
  return out
}

/** Whether a date is within the last year. Kept out of the component: Date.now() may not be called during render (react-hooks/purity). */
function withinLastYear(d: Date): boolean {
  return Date.now() - d.getTime() < 365 * 86_400_000
}

const KIND_LABEL = { buyout: 'Voluntary buyout offer', layoff: 'Reported layoff' } as const

const FAQ_STATES = 3

/**
 * What people ask after a layoff: does severance affect unemployment, and how much does unemployment pay. Both answers come from the
 * sourced state data (src/lib/data/state-ui.ts) for the states the employer filed in, never from anything about the employer's own
 * package, which a WARN notice does not state.
 */
function severanceFaq(name: string, states: string[]): { q: string; a: string }[] {
  if (states.length === 0) return []
  const shown = states.slice(0, FAQ_STATES)
  const more = states.length - shown.length
  const treatments = new Map(severanceByState().map((r) => [r.code, r.treatment]))
  const rules = shown.map((code) => {
    const t = treatments.get(code)
    return t ? `${stateName(code)}: severance ${TREATMENT_PHRASE[t]}.` : `${stateName(code)}: sources disagree, so ask the state agency.`
  })
  // A state with a weekly maximum but no fixed number of weeks (Georgia's depends on the state unemployment rate) still gets its
  // amount; a state with no weekly maximum on record (or no row, a territory) is named at the end so its absence is not read as "no benefit".
  const withoutAmount: string[] = []
  const amounts = shown.flatMap((code) => {
    const ui = (STATE_UI as Record<string, (typeof STATE_UI)[keyof typeof STATE_UI] | undefined>)[code]
    const max = ui?.maxWeeklyBenefit.value
    const weeks = ui?.maxWeeks.value
    if (max == null) {
      withoutAmount.push(stateName(code))
      return []
    }
    const amount = `${stateName(code)} pays up to $${max.toLocaleString('en-US')} a week`
    if (weeks != null) return [`${amount} for up to ${weeks} weeks`]
    return [ui?.durationVaries.value ? `${amount}, for a number of weeks that depends on the state unemployment rate` : `${amount}; ask the state agency how many weeks`]
  })
  const missing = withoutAmount.length > 0 ? ` For ${withoutAmount.join(' and ')}, ask the state agency for the weekly amount.` : ''
  const tail = more > 0 ? ` ${more} other ${more === 1 ? 'state is' : 'states are'} on the notices; each state’s unemployment page has its own rule.` : ''
  return [
    {
      q: `Does severance affect unemployment after the ${name} layoffs?`,
      a: `${rules.join(' ')}${tail} Whether ${name} offers severance, and how much, is set by the company and each worker’s agreement; the state layoff filings do not say. File as soon as you are out of work and report severance when asked: the state decides how it counts.`,
    },
    ...(amounts.length > 0
      ? [{ q: `How much unemployment can ${name} workers get?`, a: `${amounts.join('; ')}.${missing} File in the state where you worked.` }]
      : []),
  ]
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  if (NO_LAYOFF_PAGE.has(slug)) return {}
  const page = await loadPage(slug)
  if (!page) {
    const known = await getKnownEmployer(slug)
    if (!known) return {}
    const t = `Is ${known.name} laying off employees? No layoff filing on record`
    return { title: titleMeta(t), description: `No layoff filing and no press-reported layoff for ${known.name} on record at NextChapter.`, ...canonical(`/layoffs/company/${slug}`), robots: { index: false, follow: true } }
  }
  const { c, ann } = page
  const recent = hasRecentAnnouncement(ann)
  const workers = c.notices.reduce((s, n) => s + (n.workers ?? 0), 0)
  const lead = recent && ann ? ann.items[0] : null
  const description = lead && !c.notices.length
    ? layoffsAnnouncedDescription(c.name, lead, noticeDay(lead.date))
    : `${lead ? `${announcedStatus(lead.summary)} (${noticeDay(lead.date)}). ` : ''}${c.notices.length} ${c.notices.length === 1 ? 'layoff' : 'layoffs'} reported by ${c.name} in ${c.states.map(stateName).join(', ')}${workers ? `, naming ${workers.toLocaleString()} workers` : ''}. Latest reported ${noticeDay(c.latest)}. Dates, locations, and each state's severance and unemployment rules.`
  // A page whose newest notice is over two years old, or that is too small to be worth a search result
  // (src/lib/seo/page-bars.ts), stays reachable but out of search results.
  const stale = !meetsCompanyLayoffBar(c) && !recent
  const titleText = recent && lead ? layoffsAnnouncedTitle(c.name, lead) : layoffsCompanySeo(c.name, c.notices.length ? { year: c.latest.getUTCFullYear(), workers, notices: c.notices.length } : undefined).title
  return {
    title: titleMeta(titleText),
    description,
    // Without these the share card's caption on X, LinkedIn and Bluesky was the site-wide default for every employer.
    // The same date as the page's Article markup (dateModified), so search and share cards read the page as dated news.
    openGraph: { type: 'article', siteName: 'NextChapter', locale: 'en_US', title: titleText, description, url: `https://launchyournextchapter.com/layoffs/company/${slug}`, modifiedTime: (ann && ann.latest > c.latest ? ann.latest : c.latest).toISOString() },
    twitter: { card: 'summary_large_image', title: titleText, description },
    ...canonical(`/layoffs/company/${slug}`),
    ...(stale && !(await shownInSearch(`/layoffs/company/${slug}`)) ? { robots: { index: false, follow: true } } : {}),
  }
}

const LINK = 'text-brand underline underline-offset-4'
const H2 = 'text-2xl font-bold tracking-tight text-navy'

export default async function CompanyLayoffsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  // An employer we listed by mistake and that asked to be taken down gets no layoff page, not even "nothing on record", and is
  // sent to the homepage, not the layoff tracker (owner, 2026-12-10).
  if (NO_LAYOFF_PAGE.has(slug)) permanentRedirect('/')
  const page = await loadPage(slug)
  // A page is built on the first request and kept a day, and that holds for a 404 too, so an employer asked for before its
  // announcement was filed stays missing until the next deploy. Do not try to opt this branch out of the cache with
  // unstable_noStore(): in this route it throws DYNAMIC_SERVER_USAGE and the page answers 500 (tried 2026-10-30, reverted).
  if (!page) {
    // An employer we know with no filing or announcement gets a plain "nothing on record" page (noindex, see NoFilingPage).
    const known = await getKnownEmployer(slug)
    // Anything else (a typo, a word that is not a company) goes to the hub, not a 404.
    if (!known) permanentRedirect('/layoffs')
    const offered = await offeredCompanyIds([known.id]).catch(() => new Set<string>())
    const asOf = noticeDay(new Date())
    return <NoFilingPage name={known.name} slug={slug} asOf={asOf} employerPageHref={offered.has(known.id) ? `/employers/${slug}` : null} />
  }
  const { c, ann } = page
  const recentAnn = hasRecentAnnouncement(ann) ? ann : undefined
  const hasNotices = c.notices.length > 0
  const bucket = (await getRecentNotices().catch(() => [])).find((n) => n.slug === slug && n.bucket)?.bucket ?? null
  const segmentsHiring = bucket ? await liveSegmentsForBucket(bucket).catch(() => []) : []
  const [mentions, statements, storyNumbers, stories] = await Promise.all([getNewsMentions(c), approvedStatementMap(slug, c.name), storyNumbersFor(slug), approvedStories(slug)])
  const stateHelp = await Promise.all(c.states.slice(0, 3).map((code) => stateHelpLinks(code)))
  const placeLinks = await noticePlaceLinks(c.notices)
  const helpLinks: CrossLink[] = [...new Map(stateHelp.flat().map((l) => [l.href, l])).values()]
  const workers = c.notices.reduce((s, n) => s + (n.workers ?? 0), 0)
  const unknownCounts = c.notices.some((n) => n.workers == null)
  const oldestNotice = c.notices.reduce((m, n) => (n.noticeDate < m ? n.noticeDate : m), c.latest)
  const largest = c.notices.reduce<(typeof c.notices)[number] | null>((m, n) => ((n.workers ?? 0) > (m?.workers ?? 0) ? n : m), null)
  // The employer's own colors, read from its website (src/lib/branding), when we have them.
  const brand = brandOrFallback(await getEmployerBrand(c.name), employerBrandKey(c.name))
  // Dated markup for search and AI answer engines: when the page's facts last changed, and the plain answers to what people ask.
  const modified = (ann && ann.latest > c.latest ? ann.latest : c.latest).toISOString().slice(0, 10)
  const path = `/layoffs/company/${slug}`
  // A region partner recruiting from the market of this employer's notice (stored figure, no read of its own; null for most pages).
  const partnerBox = hasNotices ? await partnerBoxForPage({ kind: 'company', slug, path }).catch(() => null) : null
  const headline = recentAnn ? `${c.name} layoffs and buyouts: what was announced` : layoffsCompanySeo(c.name).h1
  const latestAnn = recentAnn?.items[0]
  const variant = landingVariant({
    hasRecentBuyout: !!recentAnn?.items.some((a) => a.kind === 'buyout'),
    hasNoticesOrLayoffReport: hasNotices || !!recentAnn,
  })
  const rule = buyoutRuleFor(c.states[0])
  const buyoutRule = rule && c.states[0] ? { ...rule, stateName: stateName(c.states[0]), checked: BUYOUT_UNEMPLOYMENT_CHECKED } : null
  const peers = await getPeerEmployers(c.name, hasNotices ? primaryState(c.notices) : null)
  const places = c.states.length > 3 ? `${c.states.length} states` : c.states.map(stateName).join(', ')
  const heroContext =
    variant === 'buyout' && latestAnn ? <>{reportLine(noticeDay(latestAnn.date), latestAnn.summary)}</>
    : hasNotices ? <>{layoffFactLine({ name: c.name, filings: c.notices.length, workers, exact: !unknownCounts, places, latest: noticeDay(c.latest) })}</>
    : latestAnn ? <>{reportLine(noticeDay(latestAnn.date), latestAnn.summary)}</>
    : null
  // A smaller employer (under the network page's minimum) with a layoff in the last year gets the same hero as the network pages.
  const useNetworkLook = variant === 'layoff' && hasNotices && workers >= 50 && !isNetworkCompany(c) && withinLastYear(c.latest)
  const newestNotice = [...c.notices].sort((a, b) => b.noticeDate.getTime() - a.noticeDate.getTime())[0]
  const newestWhere = newestNotice ? [newestNotice.city ?? newestNotice.place, stateName(newestNotice.state)].filter(Boolean).join(', ') : ''
  const newestDetail = newestNotice
    ? ` The newest (${filingDateLabel(newestNotice).replace(/^./, (ch) => ch.toLowerCase())}) is in ${newestWhere}${newestNotice.workers != null ? ` and names ${newestNotice.workers.toLocaleString()} ${newestNotice.workers === 1 ? 'worker' : 'workers'}` : ''}${newestNotice.noticeDateKnown && newestNotice.effectiveDate ? `; it takes effect ${noticeDay(newestNotice.effectiveDate)}` : ''}.`
    : ''
  const faq = hasNotices
    ? [
        { q: `Is ${c.name} laying off employees?`, a: `Yes. ${c.name} has reported ${c.notices.length.toLocaleString()} ${c.notices.length === 1 ? 'layoff' : 'layoffs'} to ${c.states.length === 1 ? 'the state' : 'states'}, as of ${noticeDay(new Date(`${modified}T12:00:00Z`))}.${newestDetail}` },
        { q: `How many ${c.name} workers are affected?`, a: workers > 0 ? `The layoffs on record name ${workers.toLocaleString()} workers${unknownCounts ? ', counting only the ones that gave a number' : ''}.` : 'The layoffs on record do not state a worker count.' },
        { q: `Where are the ${c.name} layoffs?`, a: `${c.name} filed in ${c.states.map(stateName).join(', ')}.` },
        ...severanceFaq(c.name, c.states),
      ]
    : recentAnn && latestAnn
      ? [{ q: `Is ${c.name} laying off employees?`, a: `${reportLine(noticeDay(latestAnn.date), latestAnn.summary)} We have no layoff filing from ${c.name} with a state on record, as of ${noticeDay(new Date(`${modified}T12:00:00Z`))}.` }]
      : []

  return (
    <OrgBrandScope brand={brand?.pair}>
    <div className="flex flex-1 flex-col">
      <StructuredData data={breadcrumbJsonLd([{ name: 'Layoff tracker', path: '/layoffs' }, { name: c.name, path: `/layoffs/company/${slug}` }])} />
      <StructuredData data={articleJsonLd({ headline, path, dateModified: modified, type: 'Article' })} />
      {faq.length > 0 && (
        <StructuredData data={{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }} />
      )}
      <PublicSiteHeader current="news" />
      <main className="flex-1 bg-off-white py-8" data-look="scene" data-calm>
        <div className="mx-auto max-w-6xl px-6">
          <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
            <Link prefetch={false} href="/layoffs" className="hover:text-foreground">Layoff tracker</Link>
            <span aria-hidden> › </span>
            <span className="text-foreground">{c.name}</span>
            <span className="ml-3">Updated {noticeDay(new Date(`${modified}T12:00:00Z`))}</span>
          </nav>
          <ClaimHint
            who={`HR or workforce staff helping the people affected by the ${c.name} layoff?`}
            label="See how outplacement works for these workers"
            href="/outplacement"
            event="seo_org_ask_clicked"
            properties={{ page: 'layoff', audience: 'employer_hr', slug, hasNotices }}
          />

          <OutreachRequestBlock slug={slug} employer={c.name} people={workers || null} />
          <YourState label={c.name} />
          <div className="mt-4 space-y-12">
            {useNetworkLook ? (
              <NetworkHero
                f={{
                  employer: c.name,
                  slug,
                  h1: landingHeadline(variant, c.name, c.notices[0]?.workers ?? null, hasNotices, c.notices.length),
                  workers,
                  stateLabel: stateName(primaryState(c.notices)),
                  openInState: null,
                  openAtEmployer: null,
                  latestFiled: noticeDay(c.latest),
                  places: [...new Set(c.notices.map((n) => n.place).filter((x): x is string => !!x))],
                  boards: [...new Set(c.notices.map((n) => n.board?.name).filter((x): x is string => !!x))],
                  unemploymentHref: `/unemployment-benefits/${stateSlug(primaryState(c.notices))}`,
                  source: 'State labor department WARN filings',
                  eyebrow: `Independent page. Not from or affiliated with ${c.name}.`,
                }}
                capture={<AffectedPrompt variant={variant} name={c.name} slug={slug} />}
              />
            ) : (
              <LandingHero variant={variant} name={c.name} slug={slug} latestWorkers={hasNotices ? (c.notices[0]?.workers ?? null) : (latestAnn?.workers ?? null)} hasNotices={hasNotices} noticeCount={c.notices.length} context={heroContext} action={<AffectedPrompt variant={variant} name={c.name} slug={slug} />} />
            )}
            {/* The résumé ask for the people this layoff hit (owner decision 2026-11-18). */}
            <ResumeMatchBox placement="layoff" layoffSlug={slug} company={c.name} className="max-w-2xl" />
            {hasNotices && (
              <section aria-labelledby="glance" className="rounded-xl border border-border bg-white p-6">
                <h2 id="glance" className="text-xl font-semibold tracking-tight text-navy">{c.name} layoffs at a glance</h2>
                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg bg-off-white p-3"><dt className="text-muted-foreground">Layoffs reported</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-navy">{c.notices.length.toLocaleString('en-US')}</dd></div>
                  <div className="rounded-lg bg-off-white p-3"><dt className="text-muted-foreground">Workers named</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-navy">{workers > 0 ? workers.toLocaleString('en-US') : 'Not stated'}</dd></div>
                  <div className="rounded-lg bg-off-white p-3"><dt className="text-muted-foreground">First and latest filing</dt><dd className="mt-1 font-semibold text-navy">{noticeDay(oldestNotice)}{oldestNotice.getTime() !== c.latest.getTime() ? ` to ${noticeDay(c.latest)}` : ''}</dd></div>
                  <div className="rounded-lg bg-off-white p-3"><dt className="text-muted-foreground">Largest notice</dt><dd className="mt-1 font-semibold text-navy">{largest?.workers ? `${largest.workers.toLocaleString('en-US')} workers, ${stateName(largest.state)}` : 'Not stated'}</dd></div>
                </dl>
                <LatestFilings name={c.name} slug={slug} notices={c.notices} lastUpdated={noticeDay(new Date(`${modified}T12:00:00Z`))} />
                <p className="mt-4 text-sm text-muted-foreground">
                  See how this compares: {c.latest.getUTCFullYear() >= FIRST_LAYOFF_YEAR && (
                    <><Link href={layoffYearPath(c.latest.getUTCFullYear(), MONTH_SLUGS[c.latest.getUTCMonth()])} className={LINK}>all {monthName(c.latest.getUTCMonth())} {c.latest.getUTCFullYear()} layoffs</Link>, </>
                  )}
                  <Link href={layoffYearPath(headlineLayoffYear())} className={LINK}>layoffs in {headlineLayoffYear()}</Link>
                  {c.states.slice(0, 2).map((s) => <span key={s}>, <Link prefetch={false} href={`/layoffs/${stateSlug(s)}`} className={LINK}>{stateName(s)} layoffs</Link></span>)}.
                </p>
              </section>
            )}
            <SituationFlow variant={variant} company={c.name} slug={slug} state={c.states[0] ?? null} action={submitJourneyLead} searchSchools={searchSchools} buyoutRule={buyoutRule} />
            <SearchTimeFacts />
            <PeerEmployers company={c.name} near={peers.near} similar={peers.similar} metro={peers.homeState ? stateName(peers.homeState) : null} />
            <CompanyStoriesSection name={c.name} slug={slug} numbers={storyNumbers} stories={stories} />
          </div>

          <p className="mt-8 text-xs text-muted-foreground">Independent page. Not from or affiliated with {c.name}.</p>

          {ann && (
            <section aria-labelledby="announced" className="mt-10">
              <h2 id="announced" className={H2}>Announced and reported</h2>
              <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
                Company announcements and press reports, kept apart from layoffs reported to the state. A buyout is an offer, not a layoff: it counts no one as laid off,
                and how many accept is not known until the company says. These do not change the layoff and worker counts below.
              </p>
              <ul className="mt-4 space-y-3">
                {ann.items.map((a) => (
                  <li key={a.id} className="rounded-xl border border-border bg-white p-4 text-sm">
                    <p className="font-semibold text-navy">{KIND_LABEL[a.kind]} · {noticeDay(a.date)}</p>
                    <p className="mt-1">{a.summary}</p>
                    {a.sourceUrl && (
                      <TrackedLink prefetch={false} href={a.sourceUrl} event="layoff_announcement_source_clicked" properties={{ company: slug, kind: a.kind }} className="mt-1 inline-block text-brand underline underline-offset-4">
                        Source
                      </TrackedLink>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <CompanyLayoffGuide
            name={c.name}
            slug={slug}
            states={c.states}
            filing={filingFacts(c.states)}
            programs={guidePrograms({ states: c.states, places: guidePlaces(c), industryBucket: bucket })}
            guide={buildLayoffGuide({
              name: c.name,
              notices: c.notices,
              announcements: ann?.items.map((a) => ({ kind: a.kind, date: a.date })) ?? [],
            })}
          />

          {partnerBox && <PartnerHiringBox box={partnerBox} page={path} />}

          <section aria-labelledby="affected" className="mt-12 rounded-xl border border-border bg-white p-6">
            <h2 id="affected" className="text-xl font-semibold tracking-tight text-navy">More for people at {c.name}</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
              {hasNotices && isNetworkCompany(c) && (
                <li><Link href={`/network/company/${slug}`} className={LINK}>Jobs, benefits and retraining for {c.name} employees and alumni</Link></li>
              )}
              {bucket && (
                <li><Link href={industryPath(bucket)} className={LINK}>{bucket}: open jobs, conferences and other recent layoffs</Link></li>
              )}
              {segmentsHiring.map((x) => (
                <li key={x.slug}><Link prefetch={false} href={`/jobs/industry/${x.slug}`} className={LINK}>{x.name}: {x.total.toLocaleString('en-US')} open jobs, the employers hiring most and what they pay</Link></li>
              ))}
              {placeLinks.map((l) => <li key={l.href}><Link prefetch={false} href={l.href} className={LINK}>{l.label}</Link></li>)}
              <li><Link prefetch={false} href="/start/laid-off" className={LINK}>Start here: a plan for the weeks after a layoff</Link></li>
              {LAYOFF_TOOL_LINKS.map((l) => <li key={l.href}><Link prefetch={false} href={l.href} className={LINK}>{l.label}</Link></li>)}
              {helpLinks.map((l) => <li key={l.href}><Link prefetch={false} href={l.href} className={LINK}>{l.label}</Link></li>)}
              {c.states.map((s) => (
                <li key={s}>
                  <Link prefetch={false} href={`/unemployment-benefits/${stateSlug(s)}`} className={LINK}>{stateName(s)} unemployment benefits and how to file</Link>
                </li>
              ))}
              {c.states.slice(0, 1).map((s) => <li key={`feed-${s}`}><FeedLine feed={`/feeds/layoffs/${stateSlug(s)}`} label={`Get new ${stateName(s)} notices by RSS`} /></li>)}
              <li><Link prefetch={false} href="/resources/72-hours" className={LINK}>The first 72 hours after a layoff</Link></li>
              <li><Link prefetch={false} href="/resources/cobra-aca" className={LINK}>COBRA and marketplace health coverage</Link></li>
              <li><Link prefetch={false} href="/resources/bridge-income" className={LINK}>Bridge income while you search</Link></li>
            </ul>
            <ShareWithTeam pageType="layoff_company" label={`Cut at ${c.name}? Send this to your team.`} subject={`${c.name} layoffs: notices, who is hiring, benefit steps`} />
          </section>

          {hasNotices && <section aria-labelledby="notices" className="mt-10">
            <h2 id="notices" className={H2}>Notices</h2>
            <div className="mt-4">
              <NoticeTable notices={c.notices} caption={`Layoffs reported by ${c.name}, newest first`} showState={c.states.length > 1} page="company" statements={statements} />
            </div>
            <StatementForm
              slug={slug}
              companyName={c.name}
              notices={c.notices.slice(0, 15).map((n) => ({ id: n.id, label: `${noticeDay(n.noticeDate)}, ${stateName(n.state)}${n.workers != null ? `, ${n.workers.toLocaleString()} workers` : ''}` }))}
            />
          </section>}

          {mentions.length > 0 && (
            <section aria-labelledby="news" className="mt-12">
              <h2 id="news" className={H2}>In the news</h2>
              <ul className="mt-4 space-y-3">
                {mentions.map((m) => (
                  <li key={m.id} className="text-sm">
                    <TrackedLink prefetch={false} href={m.url} event="layoff_news_clicked" properties={{ mentionId: m.id, company: slug }} className="font-medium text-navy hover:text-brand hover:underline">
                      {m.headline}
                    </TrackedLink>
                    <span className="text-muted-foreground">
                      {m.publisher && ` · ${m.publisher}`}
                      {m.publishedAt && ` · ${noticeDay(m.publishedAt)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {hasNotices && <section aria-labelledby="boards" className="mt-12">
            <h2 id="boards" className={H2}>Local workforce boards</h2>
            <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
              The public workforce boards for each location in these notices. Their American Job Centers offer free help with
              job search, training and filing for benefits, and some run rapid-response services for workers in a layoff.
            </p>
            <div className="mt-4"><BoardList notices={c.notices} page="company" /></div>
          </section>}

          {faq.length > 0 && (
            <section aria-labelledby="faq" className="mt-12">
              <h2 id="faq" className={H2}>Questions about {c.name} layoffs</h2>
              <dl className="mt-4 space-y-3">
                {faq.map((f) => (
                  <div key={f.q} className="rounded-xl border border-border bg-white p-4 text-sm">
                    <dt className="font-semibold text-navy">{f.q}</dt>
                    <dd className="mt-1 text-muted-foreground">{f.a}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {hasNotices && <CiteThisData path={path} asOf={noticeDay(new Date(`${modified}T12:00:00Z`))} source="layoffs-company" csvHref={c.states.length === 1 ? `/data/layoffs.csv?state=${c.states[0]}` : '/data/layoffs.csv'} />}

          {hasNotices && <p className="mt-10 max-w-3xl text-sm text-muted-foreground">
            These are the layoffs {c.name} reported to the states, as each state publishes them. A report gives the number of
            workers and dates the employer reported; it does not say why. See the{' '}
            <Link href="/layoffs" className={LINK}>layoff tracker</Link> for how notices are collected and what they cover.
          </p>}
          <p className="mt-12 text-center text-sm text-muted-foreground">
            Want to browse openings on your own? <Link href="/jobs" className={LINK}>Go to the job board →</Link>
          </p>
        </div>
      </main>
      <PublicSiteFooter page="layoffs" cta={false} />
    </div>
    </OrgBrandScope>
  )
}
