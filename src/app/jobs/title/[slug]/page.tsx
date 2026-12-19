import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import { Chips, FactGrid, JobList, JoinBand, LINK, RankList, Section, TopicShell } from '@/components/topics/blocks'
import { FitCheck } from '@/components/capture/FitCheck'
import { RankingContext } from '@/components/rankings/RankingContext'
import { YourState } from '@/components/capture/YourState'
import { captureSource } from '@/lib/capture/page-capture'
import { functionImage } from '@/lib/seo/topic-images'
import { loadTitleInsights } from '@/lib/seo/title-insights'
import { canonical } from '@/lib/seo/canonical'
import { SITE_URL } from '@/lib/seo/facts'
import { getTitleDetail, getTitlePlaceIndex, hasSalaryPage } from '@/lib/seo/job-titles'
import { usd } from '@/lib/seo/job-title-rules'
import { titleJobsSeo } from '@/lib/seo/templates'
import { titleMeta } from '@/lib/seo/title'
import { slugForAbbreviation, titleLabel } from '@/lib/seo/title-aliases'
import { RoleGuideLink } from '@/components/roles/RoleGuideLink'
import { StateUnemploymentLinks } from '@/components/topics/StateUnemploymentLinks'

export const revalidate = 86400
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const d = await getTitleDetail(slug)
  if (!d) return { title: 'Jobs not found', robots: { index: false, follow: true } }
  const seo = titleJobsSeo(titleLabel(d.stat.name, slug), d.stat.jobs)
  return { title: titleMeta(seo.title), description: seo.description, ...canonical(`/jobs/title/${slug}`) }
}

export default async function TitleJobsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const d = await getTitleDetail(slug)
  if (!d) {
    // A title with too few open jobs has no page; send the visitor to a search for it instead of a 404. Permanent by owner
    // decision (2026-11-17).
    if (!/^[a-z0-9-]{3,80}$/.test(slug)) notFound()
    // An abbreviation (cfo, coo) goes to the hub for the spelled-out title.
    const full = slugForAbbreviation(slug)
    if (full) permanentRedirect(`/jobs/title/${full}`)
    permanentRedirect(`/jobs?q=${encodeURIComponent(slug.replace(/-/g, ' '))}`)
  }
  const { stat } = d
  const path = `/jobs/title/${slug}`
  // The cities and states with a page of their own for this title (job-title-places.ts), biggest first.
  const places = (await getTitlePlaceIndex()).filter((r) => r[0] === slug).sort((x, y) => y[3] - x[3]).slice(0, 16)
  const seo = titleJobsSeo(titleLabel(stat.name, slug), stat.jobs)
  const ins = await loadTitleInsights(stat.name, stat.fn)
  return (
    <TopicShell
      trail={[{ name: 'Jobs', path: '/jobs' }, { name: 'Jobs by title', path: '/jobs/title' }, { name: stat.name, path }]}
      title={seo.h1}
      hero={functionImage(ins.fnLabel)}
      capture={{ kind: 'title', slug, label: stat.name, save: { q: stat.name, loc: '' } }}
      intro={`Open ${stat.name.toLowerCase()} jobs taken from employers’ own career sites and checked to still be open.${hasSalaryPage(stat) ? ` Listings that state pay show a median of ${usd(stat.median!)} a year.` : ''}`}
      jsonLd={[
        {
          '@context': 'https://schema.org', '@type': 'CollectionPage', name: seo.h1, url: `${SITE_URL}${path}`,
          mainEntity: { '@type': 'ItemList', itemListElement: d.jobs.map((j, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE_URL}/jobs/${j.id}`, name: `${j.title} at ${j.company}` })) },
        },
      ]}
    >
      <YourState label={stat.name} counts={Object.fromEntries(d.states.map((x) => [x.code, x.jobs]))} />
      <Section id="market" title={`The market for ${stat.name.toLowerCase()} work`} note={`Every figure names its source. Skills and AI-skill shares describe the whole ${ins.fnLabel ?? 'function'} function this title sits in.${ins.occupation ? ` Outlook, pay and AI-use figures are for the government category “${ins.occupation.title}”, the closest occupation to this title.` : ''}`}>
        <FactGrid
          facts={[
            { key: 'open', label: `Verified open ${stat.name.toLowerCase()} jobs`, value: stat.jobs.toLocaleString('en-US'), source: 'NextChapter, checked against employer career sites', period: 'last 7 days' },
            ...(hasSalaryPage(stat) ? [{ key: 'listed', label: 'Median pay in listings that state it', value: usd(stat.median!), source: 'NextChapter verified openings' }] : []),
            ...(ins.outlook ? [{ key: 'outlook', label: 'Employment outlook', value: ins.outlook.line, source: 'BLS Employment Projections', period: `${ins.outlook.data.baseYear}–${ins.outlook.data.projectedYear}` }] : []),
            ...(ins.outlook?.data.medianWage ? [{ key: 'wage', label: 'National median pay, all levels', value: usd(ins.outlook.data.medianWage), source: 'BLS OEWS', period: ins.outlook.data.wageYear ?? undefined }] : []),
            ...(ins.outlook?.data.annualOpenings ? [{ key: 'openings', label: 'Openings a year nationally, growth plus replacement', value: ins.outlook.data.annualOpenings.toLocaleString('en-US'), source: 'BLS Employment Projections' }] : []),
            ...(ins.exposure ? [{ key: 'ai', label: 'AI use at work', value: ins.exposure.sentence, source: 'Anthropic Economic Index' }] : []),
            ...(ins.stats && ins.fnLabel ? [{ key: 'aiskills', label: `${ins.fnLabel} openings that ask for AI skills`, value: `${ins.stats.aiSkillPct}%`, source: 'NextChapter verified openings' }] : []),
            ...(ins.stats && ins.fnLabel ? [{ key: 'remote', label: `${ins.fnLabel} openings that are remote`, value: `${ins.stats.remotePct}%`, source: 'NextChapter verified openings' }] : []),
          ]}
        />
        {ins.stats && ins.skills.length > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <RankList tone={2} title="Skills most often named in openings" items={ins.stats.skills.slice(0, 8).map((x) => ({ label: x.name, detail: `${Math.round((x.count / ins.stats!.sample) * 100)}%` }))} />
            <RankList tone={3} title="AI skills worth building for this work" items={ins.aiSkills.slice(0, 6).map((x) => ({ label: x.label }))} />
          </div>
        )}
        {ins.fnPath && <p className="mt-3 text-sm"><Link prefetch={false} href={ins.fnPath} className={LINK}>More on {ins.fnLabel} roles</Link></p>}
      </Section>
      {ins.pivots.length > 0 && (
        <Section id="pivots" title={`Where ${stat.name.toLowerCase()} experience can go next`} note="Career moves the skills carry over to, closest fit first. Time is how long a move usually takes.">
          <ul className="grid gap-3 sm:grid-cols-2">
            {ins.pivots.map((p) => (
              <li key={p.to} className="rounded-xl border border-border border-t-4 border-t-brand bg-white p-4">
                <p className="font-semibold text-navy">{p.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{p.fit === 'close' ? 'Close fit' : p.fit === 'adjacent' ? 'Adjacent' : 'Stretch'} · {p.time}</p>
                <p className="mt-2 text-sm text-muted-foreground">{p.why}</p>
                {p.brings.length > 0 && <p className="mt-2 text-xs text-navy">Carries over: {p.brings.join(', ')}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {ins.skills.length > 0 && <FitCheck label={stat.name} source={captureSource({ kind: 'title', slug })} skills={ins.skills} aiSkills={ins.aiSkills} />}
      <Section id="jobs" title={`Open ${stat.name.toLowerCase()} jobs`} note="Verified against the employer’s own career site within the last week.">
        <JobList jobs={d.jobs} total={stat.jobs} source={`title:${slug}`} />
        <p className="mt-3 text-sm"><Link href={`/jobs?q=${encodeURIComponent(stat.name)}`} className={LINK}>Search all {stat.name.toLowerCase()} jobs</Link></p>
      </Section>
      {hasSalaryPage(stat) && (
        <Section id="pay" title={`${stat.name} salary`}>
          <p className="max-w-3xl text-sm text-muted-foreground">
            The middle half of {stat.name.toLowerCase()} listings that state pay run from {usd(stat.p25!)} to {usd(stat.p75!)}. <Link href={`/salaries/${slug}`} className={LINK}>See the full {stat.name.toLowerCase()} salary breakdown</Link>.
          </p>
        </Section>
      )}
      <RankingContext surface="title" fn={stat.fn} />
      {d.states.length > 0 && (
        <Section id="states" title={`Where ${stat.name.toLowerCase()} jobs are`}>
          <Chips kind="title_to_state" event="topic_link_clicked" items={d.states.map((s) => ({ href: `/places/${s.slug}`, label: s.name, detail: s.jobs.toLocaleString('en-US') }))} />
          <StateUnemploymentLinks states={d.states} kind="title_to_state_unemployment" hubEvent="title_unemployment_link_clicked" properties={{ slug, title: stat.name }} />
        </Section>
      )}
      {places.length > 0 && (
        <Section id="places" title={`${stat.name} jobs by city and state`}>
          <Chips kind="title_to_place" event="topic_link_clicked" items={places.map(([, key, , jobs, name]) => ({ href: `/jobs/title/${slug}/${key}`, label: name, detail: jobs.toLocaleString('en-US') }))} />
        </Section>
      )}
      {d.employers.length > 0 && (
        <Section id="employers" title={`Employers hiring ${stat.name.toLowerCase()}s`}>
          <ul className="flex flex-wrap gap-2 text-sm">
            {d.employers.map((e) => <li key={e.name} className="rounded-full border border-border bg-white px-3 py-1.5 text-navy">{e.name} <span className="tabular-nums text-muted-foreground">{e.jobs}</span></li>)}
          </ul>
        </Section>
      )}
      {d.related.length > 0 && (
        <Section id="related" title="Related job titles">
          <Chips kind="title_to_title" event="topic_link_clicked" items={d.related.map((t) => ({ href: `/jobs/title/${t.slug}`, label: t.name, detail: t.jobs.toLocaleString('en-US') }))} />
        </Section>
      )}
      <RoleGuideLink title={stat.name} />
      <JoinBand source={`title:${slug}`} what={`how the market reads your background for ${stat.name.toLowerCase()} roles`} />
    </TopicShell>
  )
}
