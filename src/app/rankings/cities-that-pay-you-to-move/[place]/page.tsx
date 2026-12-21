import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { StructuredData } from '@/components/StructuredData'
import { PublicSiteHeader, PublicSiteFooter } from '@/components/marketing/PublicSiteChrome'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { RelocateResumeBox } from '@/components/relocate/RelocateResumeBox'
import { functionLabelFor } from '@/lib/jobs/job-functions'
import { RELOCATE_PROGRAMS, STATUS_LABEL, TRACK_LABEL, paysToMove, programBySlug } from '@/lib/relocate/programs'
import { LIST_PATH, costLabel, moneyLabel, placePath, rankPlaces, sizeLabel } from '@/lib/relocate/score'
import { getRelocateSnapshot } from '@/lib/relocate/store'
import { breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { SITE_URL } from '@/lib/seo/facts'
import { titleMeta } from '@/lib/seo/title'

export const revalidate = 21600

export function generateStaticParams() {
  return []
}

type Props = { params: Promise<{ place: string }> }

const nf = (n: number) => n.toLocaleString('en-US')
const pct = (x: number) => `${Math.round(x * 100)}%`
const usd = (n: number) => `$${nf(Math.round(n))}`
const LINK = 'text-brand underline underline-offset-4'

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = programBySlug((await params).place)
  if (!p) return {}
  const title = paysToMove(p) ? `Move to ${p.place}, ${p.st}: ${moneyLabel(p)} from ${p.program}` : `Move to ${p.place}, ${p.st}: ${p.program} helps newcomers`
  const description = `${p.program} ${paysToMove(p) ? 'pays people to move to' : 'recruits people to'} ${p.place}, ${p.st}: ${p.pays}. Who it is for, the jobs open there, the cost of living, and how your résumé fits.`
  return { title: titleMeta(title), description, alternates: { canonical: placePath(p.slug) }, openGraph: { title, description, url: `${SITE_URL}${placePath(p.slug)}`, type: 'article' } }
}

export default async function RelocatePlacePage({ params }: Props) {
  const slug = (await params).place
  const p = programBySlug(slug)
  if (!p) notFound()
  const snapshot = await getRelocateSnapshot()
  const ranked = rankPlaces(snapshot)
  const me = ranked.find((r) => r.program.slug === slug)!
  const a = me.area
  const path = placePath(slug)
  const name = `${p.place}, ${p.st}`
  const jobs = (a?.topJobs ?? []).map((j) => ({ label: functionLabelFor(j.label) ?? j.label, n: j.n }))
  const others = ranked.filter((r) => r.program.slug !== slug && r.program.st === p.st).slice(0, 4)

  return (
    <div className="flex flex-1 flex-col">
      <StructuredData data={breadcrumbJsonLd([{ name: 'Rankings', path: '/rankings' }, { name: 'Cities that pay you to move', path: LIST_PATH }, { name, path }])} />
      <PublicSiteHeader />
      <main className="flex-1 bg-off-white py-8" data-look="scene" data-calm>
        <div className="mx-auto max-w-5xl px-6">
          <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
            <Link href="/rankings" className="hover:text-foreground">Rankings</Link>
            <span aria-hidden> › </span>
            <Link href={LIST_PATH} className="hover:text-foreground">Cities that pay you to move</Link>
            <span aria-hidden> › </span>
            <span className="text-foreground">{name}</span>
          </nav>

          <h1 className="mt-4 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Move to {name}: {paysToMove(p) ? moneyLabel(p) : `${p.program} helps newcomers`}</h1>
          <p className="mt-2 max-w-3xl text-base">
            {p.program} {p.status === 'closed' ? 'has paid people to move here and is closed to new applicants for now' : paysToMove(p) ? 'pays people to move here' : 'recruits people to move here'}: {p.pays}. {name} ranks #{me.rank} of {ranked.length} places that want people to move there, with a score of {me.score} out of 100
            {a ? `, and has ${nf(a.openings)} open jobs we track in the ${a.areaKind === 'metro' ? 'metro area' : 'county'}` : ''}.
          </p>

          <div className="mt-6">
            <RelocateResumeBox slug={slug} place={p.place} board={a?.board ? { name: a.board.name } : null} />
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="offer" className="rounded-xl border border-border bg-white p-5">
              <h2 id="offer" className="text-xl font-semibold text-navy">The offer</h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div><dt className="font-medium text-navy">{paysToMove(p) ? 'What it pays' : 'What it offers'}</dt><dd>{p.pays}</dd></div>
                {p.perks && p.perks.length > 0 && (
                  <div>
                    <dt className="font-medium text-navy">Every perk on the program page ({p.perks.length})</dt>
                    <dd><ul className="mt-1 list-disc space-y-0.5 pl-5">{p.perks.map((k) => <li key={k}>{k}</li>)}</ul></dd>
                  </div>
                )}
                <div><dt className="font-medium text-navy">Who it is for</dt><dd>{p.tracks.map((t) => TRACK_LABEL[t]).join(', ')}. {p.eligibility}</dd></div>
                {p.sponsor && <div><dt className="font-medium text-navy">Run by</dt><dd>{p.sponsor}</dd></div>}
                <div><dt className="font-medium text-navy">Status</dt><dd>{STATUS_LABEL[p.status]} when we checked on {new Date(`${p.checked}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}. Amounts and rules change; check the program page before you plan.</dd></div>
              </dl>
              <TrackedLink prefetch={false} href={p.url} event="relocate_program_link_clicked" properties={{ slug, program: p.program }} className={`mt-3 inline-block text-sm font-medium ${LINK}`}>
                Go to the {p.program} page
              </TrackedLink>
            </section>

            <section aria-labelledby="living" className="rounded-xl border border-border bg-white p-5">
              <h2 id="living" className="text-xl font-semibold text-navy">Living and working there</h2>
              {a ? (
                <dl className="mt-3 space-y-2 text-sm">
                  <div><dt className="font-medium text-navy">Size</dt><dd>{sizeLabel(a)}: {a.population != null ? `${nf(a.population)} people in the ${a.areaName}` : a.areaName}{a.populationChangePct != null ? `, ${a.populationChangePct >= 0 ? 'up' : 'down'} ${Math.abs(a.populationChangePct).toFixed(1)}% since 2020` : ''}.</dd></div>
                  {a.similar.length > 0 && <div><dt className="font-medium text-navy">Similar to</dt><dd>{a.similar.join('; ')}: the metro areas closest in size, prices, pay and the share of professional jobs.</dd></div>}
                  <div><dt className="font-medium text-navy">Cost of living</dt><dd>{costLabel(a.rpp)}{a.costBasis === 'state' ? ' (state figure)' : ''}.{a.home ? ` Typical home ${usd(a.home)}` : ''}{a.rent ? `${a.home ? ',' : ' Typical'} rent ${usd(a.rent)} a month` : ''}{a.home || a.rent ? '.' : ''}{a.payMed ? ` Professionals earn a median ${usd(a.payMed)} a year.` : ''}</dd></div>
                  {a.topIndustries.length > 0 && <div><dt className="font-medium text-navy">Major industries</dt><dd>{a.topIndustries.map((i) => `${i.label} (${pct(i.share)} of jobs)`).join(', ')}.</dd></div>}
                  <div><dt className="font-medium text-navy">Open jobs</dt><dd>{nf(a.openings)}{jobs.length ? `, most of them in ${jobs.slice(0, 3).map((j) => `${j.label.toLowerCase()} (${nf(j.n)})`).join(', ')}` : ''}.{a.flexShare != null ? ` ${pct(a.flexShare)} are remote or hybrid.` : ''}{a.wcUnemp != null ? ` Unemployment for professional jobs is about ${a.wcUnemp.toFixed(1)}%.` : ''}</dd></div>
                  {a.board && <div><dt className="font-medium text-navy">Local workforce board</dt><dd><Link prefetch={false} href={a.board.href} className={LINK}>{a.board.name}</Link>: the public agency that funds training and connects job seekers with local employers.</dd></div>}
                  {a.placeHref && <div><dd><Link prefetch={false} href={a.placeHref} className={LINK}>More about jobs and pay in {p.place}</Link></dd></div>}
                </dl>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">The job and cost figures for {name} are rebuilt each month and are not in yet.</p>
              )}
            </section>
          </div>

          <section aria-labelledby="score" className="mt-6 rounded-xl border border-border bg-white p-5">
            <h2 id="score" className="text-xl font-semibold text-navy">Why it scores {me.score}</h2>
            <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {me.parts.map((part) => (
                <li key={part.key} className="rounded-lg bg-off-white p-3">
                  <span className="font-medium text-navy">{part.label}</span> <span className="text-muted-foreground">({part.weight}% of the score)</span>
                  <span className="mt-1 block tabular-nums">{part.known ? `${part.score} out of 100 against the other places` : 'No figure yet; counted as the middle of the list'}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm"><Link prefetch={false} href={LIST_PATH} className={LINK}>See all {RELOCATE_PROGRAMS.length} places and how we score them</Link>{others.length ? <> · Also in {p.st}: {others.map((o, i) => <span key={o.program.slug}>{i ? ', ' : ''}<Link href={placePath(o.program.slug)} className={LINK}>{o.program.place}</Link></span>)}</> : null}</p>
          </section>
        </div>
      </main>
      <PublicSiteFooter page="seo" cta={false} />
    </div>
  )
}
