import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import { Chips, FactGrid, JobList, JoinBand, LINK, Section, TopicShell } from '@/components/topics/blocks'
import { loadTitleInsights } from '@/lib/seo/title-insights'
import { canonical } from '@/lib/seo/canonical'
import { SITE_URL } from '@/lib/seo/facts'
import { getTitlePlaceDetail } from '@/lib/seo/job-titles'
import { parsePlace } from '@/lib/seo/job-title-places'
import { usd } from '@/lib/seo/job-title-rules'
import { stateSlug } from '@/lib/seo/states'
import { titlePlaceJobsSeo, titleRemoteJobsSeo } from '@/lib/seo/templates'
import { titleLabel } from '@/lib/seo/title-aliases'
import { titleMeta } from '@/lib/seo/title'
import { SaveSearchForm } from '@/components/home/SaveSearchForm'

// One title in one city or state: "<title> jobs in <place>". The figures come from the board-figures cron (job-titles.ts), never a scan on
// the request. A pair below the bar (job-title-places.ts) has no stored row, so its address redirects to the title page.
export const revalidate = 86400
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; place: string }> }): Promise<Metadata> {
  const { slug, place } = await params
  const d = await getTitlePlaceDetail(slug, place)
  if (!d) return { title: 'Jobs not found', robots: { index: false, follow: true } }
  const seo = d.place.kind === 'remote' ? titleRemoteJobsSeo(titleLabel(d.stat.name, slug), d.place.jobs, d.place.median) : titlePlaceJobsSeo(titleLabel(d.stat.name, slug), d.place.name, d.place.jobs, d.place.median)
  return { title: titleMeta(seo.title), description: seo.description, ...canonical(`/jobs/title/${slug}/${place}`) }
}

export default async function TitlePlaceJobsPage({ params }: { params: Promise<{ slug: string; place: string }> }) {
  const { slug, place } = await params
  if (!/^[a-z0-9-]{3,80}$/.test(slug) || !parsePlace(place)) notFound()
  const d = await getTitlePlaceDetail(slug, place)
  // Too few open listings here for a page of its own: the title page shows the whole market for the title.
  if (!d) permanentRedirect(`/jobs/title/${slug}`)
  const { stat, place: p, jobs } = d
  const path = `/jobs/title/${slug}/${place}`
  const remote = p.kind === 'remote'
  const seo = remote ? titleRemoteJobsSeo(titleLabel(stat.name, slug), p.jobs, p.median) : titlePlaceJobsSeo(titleLabel(stat.name, slug), p.name, p.jobs, p.median)
  const lower = stat.name.toLowerCase()
  // "remote accountant jobs" or "accountant jobs in Denver, CO": the remote page (kind 'remote') is the title's fully remote listings nationwide.
  const jobsHere = (noun: string) => (remote ? `remote ${noun}` : `${noun} in ${p.name}`)
  // The same sourced market figures as the title page (title-insights.ts, shared caches), framed for this place, so each
  // role × city page says something of its own: how pay and the share of openings here compare with the country.
  const ins = await loadTitleInsights(stat.name, stat.fn)
  const payGap = p.median != null && stat.median ? Math.round(((p.median - stat.median) / stat.median) * 100) : null
  const share = stat.jobs > 0 ? (p.jobs / stat.jobs) * 100 : null
  return (
    <TopicShell
      trail={[{ name: 'Jobs', path: '/jobs' }, { name: 'Jobs by title', path: '/jobs/title' }, { name: stat.name, path: `/jobs/title/${slug}` }, { name: p.name, path }]}
      title={seo.h1}
      intro={`${p.jobs.toLocaleString('en-US')} open ${jobsHere(`${lower} jobs`)}, taken from employers’ own career sites and checked to still be open.${p.median ? ` Listings that state pay show a median of ${usd(p.median)} a year.` : ''}`}
      jsonLd={[
        {
          '@context': 'https://schema.org', '@type': 'CollectionPage', name: seo.h1, url: `${SITE_URL}${path}`,
          mainEntity: { '@type': 'ItemList', itemListElement: jobs.map((j, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE_URL}/jobs/${j.id}`, name: `${j.title} at ${j.company}` })) },
        },
      ]}
    >
      <Section id="jobs" title={`Open ${jobsHere(`${lower} jobs`)}`} note="Verified against the employer’s own career site within the last week.">
        <JobList jobs={jobs} total={p.jobs} source={`title-place:${slug}:${place}`} />
        <p className="mt-3 text-sm">
          <Link href={remote ? `/jobs?q=${encodeURIComponent(stat.name)}&remote=1` : `/jobs?q=${encodeURIComponent(stat.name)}&loc=${encodeURIComponent(p.name)}`} className={LINK}>Search all {jobsHere(`${lower} jobs`)}</Link>
          {' · '}
          <Link href={`/jobs/title/${slug}`} className={LINK}>All {lower} jobs</Link>
        </p>
      </Section>
      <Section id="market" title={remote ? 'How remote work compares' : `How ${p.name} compares`} note={`Every figure names its source.${ins.occupation ? ` Outlook and AI-use figures are for the government category “${ins.occupation.title}”, the closest occupation to this title.` : ''}`}>
        <FactGrid
          facts={[
            ...(share != null && share >= 0.1 ? [{ key: 'share', label: remote ? `Share of all U.S. ${lower} openings that are fully remote` : `Share of all U.S. ${lower} openings that are in ${p.name}`, value: `${share < 10 ? share.toFixed(1) : Math.round(share)}%`, source: 'NextChapter verified openings', period: 'last 7 days' }] : []),
            ...(payGap != null ? [{ key: 'paygap', label: `Listed pay ${remote ? 'for remote roles' : 'here'} against the national median for the title (${usd(stat.median!)})`, value: payGap === 0 ? 'About the same' : `${Math.abs(payGap)}% ${payGap > 0 ? 'higher' : 'lower'}`, source: 'NextChapter verified openings' }] : []),
            ...(ins.outlook ? [{ key: 'outlook', label: 'Employment outlook, nationally', value: ins.outlook.line, source: 'BLS Employment Projections', period: `${ins.outlook.data.baseYear}–${ins.outlook.data.projectedYear}` }] : []),
            ...(ins.exposure ? [{ key: 'ai', label: 'AI use at work', value: ins.exposure.sentence, source: 'Anthropic Economic Index' }] : []),
            ...(!remote && ins.stats && ins.fnLabel ? [{ key: 'remote', label: `${ins.fnLabel} openings that are remote, nationally`, value: `${ins.stats.remotePct}%`, source: 'NextChapter verified openings' }] : []),
          ]}
        />
        {ins.pivots.length > 0 && (
          <p className="mt-3 text-sm text-muted-foreground">Where this experience often goes next: {ins.pivots.slice(0, 3).map((x) => x.label).join(', ')}. <Link prefetch={false} href={`/jobs/title/${slug}#pivots`} className={LINK}>See the moves</Link></p>
        )}
      </Section>
      <div className="mt-8">
        <SaveSearchForm q={stat.name} loc={remote ? '' : p.name} remote={remote} source="page:title-place" heading={`Get new ${jobsHere(`${lower} jobs`)} by email`} blurb="We’ll email you when new matches are posted. No account needed." cta="Email me new jobs" />
      </div>
      {p.median != null && (
        <Section id="pay" title={remote ? `Remote ${lower} pay` : `${stat.name} pay in ${p.name}`}>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {p.payCount.toLocaleString('en-US')} of the {p.jobs.toLocaleString('en-US')} open listings state pay, and their median is {usd(p.median)} a year. <Link href={`/salaries/${slug}`} className={LINK}>See the national {lower} salary breakdown</Link>.
          </p>
        </Section>
      )}
      {p.employers.length > 0 && (
        <Section id="employers" title={remote ? `Employers hiring remote ${lower}s` : `Employers hiring ${lower}s in ${p.name}`}>
          <ul className="flex flex-wrap gap-2 text-sm">
            {p.employers.map((e) => <li key={e.name} className="rounded-full border border-border bg-white px-3 py-1.5 text-navy">{e.name} <span className="tabular-nums text-muted-foreground">{e.jobs}</span></li>)}
          </ul>
        </Section>
      )}
      {p.nearby.length > 0 && (
        <Section id="nearby" title={`${stat.name} jobs in nearby places`}>
          <Chips kind="title_place_to_place" event="topic_link_clicked" items={p.nearby.map((n) => ({ href: `/jobs/title/${slug}/${n.key}`, label: n.name, detail: n.jobs.toLocaleString('en-US') }))} />
        </Section>
      )}
      {p.otherTitles.length > 0 && (
        <Section id="other-titles" title={remote ? 'Other remote jobs' : `Other jobs in ${p.name}`}>
          <Chips kind="title_place_to_title" event="topic_link_clicked" items={p.otherTitles.map((t) => ({ href: `/jobs/title/${t.slug}/${place}`, label: t.name, detail: t.jobs.toLocaleString('en-US') }))} />
        </Section>
      )}
      <p className="mt-8 text-sm text-muted-foreground">
        {remote
          ? <Link prefetch={false} href="/jobs/type/remote" className={LINK}>All remote professional jobs</Link>
          : <Link prefetch={false} href={`/places/${stateSlug(p.state)}`} className={LINK}>Local job market in {p.kind === 'state' ? p.name : p.state}</Link>}
      </p>
      <JoinBand source={`title-place:${slug}:${place}`} what={`how the market reads your background for ${jobsHere(`${lower} roles`)}`} />
    </TopicShell>
  )
}
