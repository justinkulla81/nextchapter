import type { Metadata } from 'next'
import { LinkToUs } from '@/components/seo/LinkToUs'
import { redirect } from 'next/navigation'
import { Chips, ConferenceList, FactGrid, JoinBand, Section, TopicShell, functionChip, industryChip } from '@/components/topics/blocks'
import { canonical } from '@/lib/seo/canonical'
import { SITE_URL } from '@/lib/seo/facts'
import { LOOKS_LIKE_ASSOCIATION } from '@/lib/seo/topics'
import { loadAssociation } from '@/lib/seo/topic-load'
import { titleMeta } from '@/lib/seo/title'

export const revalidate = 21600 // 6 hours: was hourly; every regeneration is a billed ISR write
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const d = await loadAssociation(slug)
  if (!d) return { title: 'Organizer not found', robots: { index: false, follow: true } }
  return {
    title: titleMeta(`${d.a.name}: conferences, dates and speaking opportunities`),
    description: `${d.a.name} runs ${d.confs.total} conferences we track. Dates, costs, calls for speakers and the industries and functions they serve.`,
    robots: { index: d.assessment.indexable, follow: true },
    ...canonical(`/associations/${slug}`),
  }
}

export default async function AssociationPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const d = await loadAssociation(slug)
  if (!d) {
    // No page (an unknown slug, or an organizer that fell below the conference bar): send the visitor to the nearest real page, not a 404.
    const { associationFallbackPath } = await import('@/lib/seo/topic-data')
    redirect(await associationFallbackPath(slug))
  }
  const { a, confs, industries, functions, facts } = d
  const path = `/associations/${slug}`
  const kind = LOOKS_LIKE_ASSOCIATION.test(a.name) ? 'association' : 'organizer'
  return (
    <TopicShell
      trail={[{ name: 'Associations', path: '/associations' }, { name: a.name, path }]}
      title={`${a.name}: conferences and speaking opportunities`}
      intro={`${a.name} is a conference ${kind}. These are the ${confs.total} events of theirs in the NextChapter catalog, with dates, costs and speaking details.`}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'Organization', name: a.name, url: `${SITE_URL}${path}` }]}
    >
      <Section id="snapshot" title="At a glance" note="Counted from our conference catalog.">
        <FactGrid facts={facts} />
      </Section>
      {industries.length > 0 && (
        <Section id="industries" title="Industries served">
          <Chips kind="association_to_industry" event="topic_link_clicked" items={industries.map(([n, c]) => industryChip(n, c))} />
        </Section>
      )}
      {functions.length > 0 && (
        <Section id="functions" title="Functions served">
          <Chips kind="association_to_function" event="topic_link_clicked" items={functions.map(([n, c]) => functionChip(n, c))} />
        </Section>
      )}
      <Section id="conferences" title={`${a.name} conferences`}>
        <ConferenceList rows={confs.rows} total={confs.total} upcoming={confs.upcoming} source={`association:${slug}`} />
      </Section>
      <LinkToUs path={path} name={a.name} kind="association" />
      <JoinBand source={`association:${slug}`} what="the industries these events serve" />
    </TopicShell>
  )
}
