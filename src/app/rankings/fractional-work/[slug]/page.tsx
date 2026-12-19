import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SeoPage, H2, LINK } from '@/components/seo/SeoPage'
import { Chips } from '@/components/topics/blocks'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { FractionalList } from '@/components/fractional/FractionalList'
import { CHECKED_ON, FRACTIONAL_PLATFORMS } from '@/lib/fractional/platforms'
import { PROFESSIONS, PROFESSION_KEYS, type Profession } from '@/lib/fractional/professions'
import { LIST_PATH, alternatives, byPay, forProfession, isRated, ordered, payLabel, platformBySlug, platformPath, professionFromSlug, professionPath, ratingLabel, toRow } from '@/lib/fractional/rank'
import { KIND_LABEL } from '@/lib/fractional/types'
import { SITE_URL } from '@/lib/seo/facts'
import { titleMeta } from '@/lib/seo/title'

// One address per profession (/rankings/fractional-work/for-finance) and per platform (/rankings/fractional-work/mercor).
// Curated data: no database read, every page built at deploy.

export const dynamicParams = false
export function generateStaticParams() {
  return [
    ...PROFESSION_KEYS.filter((p) => forProfession(p).length > 0).map((p) => ({ slug: `for-${p}` })),
    ...FRACTIONAL_PLATFORMS.map((p) => ({ slug: p.slug })),
  ]
}

type Props = { params: Promise<{ slug: string }> }
const checked = new Date(CHECKED_ON).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const year = new Date(CHECKED_ON).getUTCFullYear()

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const prof = professionFromSlug(slug)
  if (prof) {
    const list = forProfession(prof)
    const title = `Fractional and AI-training work for ${PROFESSIONS[prof].people}, ranked`
    const top = [...list].sort(byPay)[0]
    const description = `${list.length} platforms with fractional, freelance, expert-call and AI-training work for ${PROFESSIONS[prof].people}, ranked by Trustpilot rating and pay${top ? `; ${top.name} publishes the most (${payLabel(top)})` : ''}.`
    return { title: titleMeta(title), description, alternates: { canonical: professionPath(prof) }, openGraph: { title, description, url: `${SITE_URL}${professionPath(prof)}`, type: 'website' } }
  }
  const p = platformBySlug(slug)
  if (!p) return {}
  const title = `${p.name} pay, reviews and alternatives (${year})`
  const description = `${p.name}: ${payLabel(p).toLowerCase()}, ${p.rating ? `${p.rating.stars.toFixed(1)} stars on Trustpilot` : 'no Trustpilot rating'}. Who it takes, how to get in, how it pays, and ${alternatives(p).length} platforms like it.`
  return { title: titleMeta(title), description, alternates: { canonical: platformPath(p.slug) }, openGraph: { title, description, url: `${SITE_URL}${platformPath(p.slug)}`, type: 'article' } }
}

export default async function FractionalSlugPage({ params }: Props) {
  const { slug } = await params
  const prof = professionFromSlug(slug)
  if (prof) return <ProfessionPage prof={prof} />
  const p = platformBySlug(slug)
  if (!p) notFound()
  return <PlatformPage slug={p.slug} />
}

function ProfessionPage({ prof }: { prof: Profession }) {
  const info = PROFESSIONS[prof]
  const list = ordered(forProfession(prof), 'rated')
  const path = professionPath(prof)
  const best = list.find(isRated)
  const top = [...list].sort(byPay)[0]
  const ai = list.filter((p) => p.kind === 'AI_TRAINING').length
  const others = PROFESSION_KEYS.filter((k) => k !== prof && forProfession(k).length > 0)
  return (
    <SeoPage
      look="scene"
      calm
      hero={`/images/topics/${info.hero}.webp`}
      trail={[{ name: 'Rankings', path: '/rankings' }, { name: 'Fractional work platforms', path: LIST_PATH }, { name: info.label, path }]}
      h1={`Fractional and AI-training work for ${info.people}`}
      lede={<>{list.length} platforms take {info.people} for fractional, interim, freelance, expert-call or AI-training work{ai ? `, ${ai} of them AI training` : ''}.{best ? ` ${best.name} is the best rated on Trustpilot (${best.rating!.stars.toFixed(1)} of 5).` : ''}{top?.pay ? ` ${top.name} publishes the highest rate (${payLabel(top)}).` : ''} Checked {checked}.</>}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'ItemList', name: `Fractional work platforms for ${info.people}`, url: `${SITE_URL}${path}`, numberOfItems: list.length, itemListElement: list.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: `${SITE_URL}${platformPath(p.slug)}` })) }]}
    >
      <section aria-labelledby="list" className="mt-8">
        <h2 id="list" className={H2}>The ranking for {info.people}</h2>
        <div className="mt-4"><FractionalList rows={list.map(toRow)} profession={prof} placement="fractional_profession" /></div>
      </section>
      <section aria-labelledby="jobs" className="mt-10">
        <h2 id="jobs" className={H2}>Fractional jobs with one employer</h2>
        <p className="mt-2 max-w-3xl text-sm">Employers also post fractional, interim and contract roles on their own career sites. <Link prefetch={false} href="/jobs/type/fractional" className={LINK}>See open fractional jobs</Link> or <Link prefetch={false} href="/jobs/type/interim" className={LINK}>interim jobs</Link>.</p>
      </section>
      <section aria-labelledby="more" className="mt-10">
        <h2 id="more" className={H2}>Other professions</h2>
        <div className="mt-4"><Chips kind="fractional_profession_to_profession" event="fractional_link_clicked" items={others.map((k) => ({ href: professionPath(k), label: PROFESSIONS[k].label, detail: String(forProfession(k).length) }))} /></div>
        <p className="mt-4 text-sm"><Link prefetch={false} href={LIST_PATH} className={LINK}>Every platform, ranked</Link></p>
      </section>
    </SeoPage>
  )
}

function PlatformPage({ slug }: { slug: string }) {
  const p = platformBySlug(slug)!
  const path = platformPath(p.slug)
  const alts = alternatives(p)
  const rank = ordered(FRACTIONAL_PLATFORMS, 'rated').findIndex((x) => x.slug === p.slug) + 1
  const payRank = [...FRACTIONAL_PLATFORMS].sort(byPay).findIndex((x) => x.slug === p.slug) + 1
  const facts: { label: string; value: string }[] = [
    { label: 'Kind of work', value: KIND_LABEL[p.kind] },
    { label: 'Pay', value: p.pay ? `${payLabel(p)}${p.pay.note ? `. ${p.pay.note}` : ''}` : p.payReported ? `Not published by ${p.name}. ${p.payReported.text}` : `Not published${p.payNote ? `. ${p.payNote}` : ''}` },
    { label: 'Trustpilot', value: ratingLabel(p) },
    { label: 'Who it takes', value: p.professions.map((k) => PROFESSIONS[k].label).join(', ') },
    { label: 'Where', value: p.countries },
    { label: 'To get in', value: p.vetting },
    { label: 'How it pays', value: p.paidHow },
  ]
  return (
    <SeoPage
      look="scene"
      calm
      hero={`/images/topics/${PROFESSIONS[p.professions[0]].hero}.webp`}
      trail={[{ name: 'Rankings', path: '/rankings' }, { name: 'Fractional work platforms', path: LIST_PATH }, { name: p.name, path }]}
      h1={`${p.name}: pay, reviews and how to get in`}
      lede={<>{p.summary} {isRated(p) ? `${p.name} ranks ${rank} of ${FRACTIONAL_PLATFORMS.length} on our list by Trustpilot rating` : `${p.name} has too few Trustpilot reviews to rank on rating`}{p.pay ? ` and ${payRank} by published pay` : ', and publishes no rate to rank on pay'}. Checked {checked}.</>}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'Organization', name: p.name, url: p.signupUrl }]}
    >
      <section aria-labelledby="facts" className="mt-8">
        <h2 id="facts" className={H2}>{p.name} at a glance</h2>
        <dl className="mt-4 grid max-w-4xl gap-x-8 gap-y-3 rounded-2xl border border-border bg-white p-5 text-sm sm:grid-cols-2">
          {facts.map((f) => <div key={f.label}><dt className="text-xs text-muted-foreground">{f.label}</dt><dd className="mt-0.5 text-navy">{f.value}</dd></div>)}
        </dl>
        <p className="mt-4 text-sm">
          <TrackedLink href={p.signupUrl} event="fractional_platform_signup_clicked" properties={{ platform: p.slug, placement: 'fractional_platform_page' }} rel="nofollow" className="font-semibold text-brand underline underline-offset-4">Apply on {p.name}</TrackedLink>
          {' · '}
          Sources: {(p.pay ?? p.payReported) && <a href={(p.pay ?? p.payReported)!.source} rel="nofollow noopener noreferrer" target="_blank" className={LINK}>pay</a>}{(p.pay ?? p.payReported) && p.rating && ', '}{p.rating && <a href={p.rating.url} rel="nofollow noopener noreferrer" target="_blank" className={LINK}>Trustpilot</a>}
        </p>
      </section>
      {alts.length > 0 && (
        <section aria-labelledby="alternatives" className="mt-10">
          <h2 id="alternatives" className={H2}>Platforms like {p.name}</h2>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground">The platforms closest to {p.name}: the same kind of work first, then the most professions in common.</p>
          <div className="mt-4"><FractionalList rows={alts.map(toRow)} placement="fractional_alternatives" /></div>
        </section>
      )}
      <section aria-labelledby="more" className="mt-10">
        <h2 id="more" className={H2}>By profession</h2>
        <div className="mt-4"><Chips kind="fractional_platform_to_profession" event="fractional_link_clicked" items={p.professions.map((k) => ({ href: professionPath(k), label: `For ${PROFESSIONS[k].people}`, detail: String(forProfession(k).length) }))} /></div>
        <p className="mt-4 text-sm"><Link prefetch={false} href={LIST_PATH} className={LINK}>Every platform, ranked</Link></p>
      </section>
    </SeoPage>
  )
}
