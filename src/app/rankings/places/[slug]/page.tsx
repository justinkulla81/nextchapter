import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SeoPage, H2, LINK } from '@/components/seo/SeoPage'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { RANKINGS_HERO } from '@/lib/rankings/art'
import { PLACE_LISTS, PLACES_PATH, fmtDollars, placeListBySlug, placeListPath, rankEmployerPlaces, rankMetric, rankProgramPlaces, rankRemotePlaces, remoteWorkerPrograms, type EmployerRow, type RemoteRow, type NewGradEmployer, type PlaceList, type ProgramRow } from '@/lib/rankings/place-lists'
import { NEW_GRAD_CHECKED, NEW_GRAD_EMPLOYERS, PLACES_CHECKED, PLACE_PROGRAMS, RESEARCHED_METROS, loadMetroStats, metroName, remoteMetroOf } from '@/lib/rankings/place-lists-data'
import { STATUS_LABEL } from '@/lib/relocate/programs'
import { LIST_PATH as RELOCATE_PATH, placePath as relocatePath } from '@/lib/relocate/score'
import { SITE_URL } from '@/lib/seo/facts'
import { employerSlug } from '@/lib/seo/employer-slug'
import { titleMeta } from '@/lib/seo/title'

// One ranking of places per address (/rankings/places/places-attracting-data-centers). Program lists come from the bundled place
// research; the white-collar decline, layoff and AI-exposure lists from the monthly metro figures (one row, see place-lists-data.ts).

export const revalidate = 21600
export const dynamicParams = false
export function generateStaticParams() {
  return PLACE_LISTS.map((l) => ({ slug: l.slug }))
}

type Props = { params: Promise<{ slug: string }> }
const monthYear = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

// The list of places attracting talent also names the employers hiring new graduates that are based in each place.
const TALENT_LIST = 'places-attracting-ai-talent-and-investment'
const EMPLOYER_LIST = 'cities-where-employers-hiring-new-graduates-are-based'

function describe(l: PlaceList): string {
  if (l.kind === 'remote') return `${l.what} Every metro and state with one, linked to our page on each program.`
  if (l.kind === 'employers') return `${l.what} Every US metro and state where one is headquartered.`
  return l.kind === 'programs'
    ? `${l.what} The largest ${RESEARCHED_METROS} US metros and every state, with each program linked to its source.`
    : `${l.what} Metro areas with at least 200,000 residents.`
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const l = placeListBySlug((await params).slug)
  if (!l) return {}
  const description = describe(l).slice(0, 300)
  return { title: titleMeta(l.title), description, alternates: { canonical: placeListPath(l.slug) }, openGraph: { title: l.title, description, url: `${SITE_URL}${placeListPath(l.slug)}`, type: 'website' } }
}

export default async function PlaceListPage({ params }: Props) {
  const l = placeListBySlug((await params).slug)
  if (!l) notFound()
  const path = placeListPath(l.slug)
  const others = PLACE_LISTS.filter((x) => x.slug !== l.slug)
  const trail = [{ name: 'Rankings', path: '/rankings' }, { name: 'Places', path: PLACES_PATH }, { name: l.h1, path }]

  let body: React.ReactNode
  let items: { name: string; position: number }[] = []
  let lede: React.ReactNode
  if (l.kind === 'remote') {
    const { metros, states } = rankRemotePlaces(remoteWorkerPrograms(), await remoteMetroOf().catch(() => () => null))
    items = states.slice(0, 50).map((r, i) => ({ name: r.place, position: i + 1 }))
    const top = states[0]
    lede = <>{l.what} {top ? <>{top.place} has the most ({top.count}). </> : null}Each program is on our <Link prefetch={false} href={RELOCATE_PATH} className={LINK}>cities that pay you to move</Link> ranking, with its terms, jobs and costs.</>
    body = (
      <>
        <RemoteTable id="states" title="States" rows={states} slug={l.slug} />
        <RemoteTable id="metros" title="Metros" rows={metros} slug={l.slug} />
      </>
    )
  } else if (l.kind === 'employers') {
    const { metros, states } = rankEmployerPlaces(NEW_GRAD_EMPLOYERS)
    items = metros.slice(0, 50).map((r, i) => ({ name: r.place, position: i + 1 }))
    const top = metros[0]
    lede = <>{l.what} {top ? <>{top.place} is home to the most ({top.count}, with {top.openings.toLocaleString('en-US')} open entry-level jobs between them). </> : null}Counted {monthYear(NEW_GRAD_CHECKED)}.</>
    body = (
      <>
        <EmployerTable id="metros" title="Metros" rows={metros} slug={l.slug} />
        <EmployerTable id="states" title="States" rows={states} slug={l.slug} />
      </>
    )
  } else if (l.kind === 'programs') {
    const { metros, states } = rankProgramPlaces(l, PLACE_PROGRAMS, metroName)
    items = [...metros, ...states].slice(0, 50).map((r, i) => ({ name: r.place, position: i + 1 }))
    const top = metros[0]
    lede = <>{l.what} {top ? <>Among the {RESEARCHED_METROS} largest metros, {top.place} has the most ({top.count}{top.dollars ? `, ${fmtDollars(top.dollars)} named` : ''}). </> : null}Researched {monthYear(PLACES_CHECKED)}.</>
    body = (
      <>
        {metros.length > 0 && <ProgramTable id="metros" title={`Metros (of the ${RESEARCHED_METROS} largest)`} rows={metros} slug={l.slug} dollars={!!l.byDollars} hiring={l.slug === TALENT_LIST ? hiringBy('metro') : undefined} />}
        {states.length > 0 && <ProgramTable id="states" title="States" rows={states} slug={l.slug} dollars={!!l.byDollars} hiring={l.slug === TALENT_LIST ? hiringBy('state') : undefined} />}
        {!metros.length && !states.length && <p className="mt-4 text-sm">This list is being researched. Check back soon.</p>}
      </>
    )
  } else {
    const stats = await loadMetroStats()
    const rows = stats ? rankMetric(l, stats.metros) : []
    items = rows.slice(0, 50).map((r) => ({ name: r.place, position: r.rank }))
    lede = <>{l.what}{rows[0] ? <> {rows[0].place} ranks first at {l.show(rows[0].value)}.</> : null}{stats ? <> Figures from {monthYear(stats.builtAt)}.</> : null}</>
    body = rows.length ? (
      <section aria-labelledby="list">
        <h2 id="list" className={H2}>The ranking</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="py-2 pr-3">Rank</th><th scope="col" className="py-2 pr-3">Metro</th><th scope="col" className="py-2 pr-3">{l.valueLabel}</th>{l.extra && <th scope="col" className="py-2">{l.extra.label}</th>}</tr></thead>
            <tbody>{rows.map((r) => <tr key={r.cbsa} className="border-t border-border"><td className="py-2 pr-3 tabular-nums">{r.rank}</td><td className="py-2 pr-3">{r.place}</td><td className="py-2 pr-3 font-semibold tabular-nums">{l.show(r.value)}</td>{l.extra && <td className="py-2 tabular-nums">{r.extra == null ? '—' : l.extra.show(r.extra)}</td>}</tr>)}</tbody>
          </table>
        </div>
      </section>
    ) : <p className="mt-4 text-sm">The metro figures are being rebuilt. Check back within the hour.</p>
  }

  return (
    <SeoPage
      look="scene"
      calm
      hero={RANKINGS_HERO}
      trail={trail}
      h1={l.h1}
      lede={lede}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'ItemList', name: l.title, url: `${SITE_URL}${path}`, numberOfItems: items.length, itemListElement: items.map((x) => ({ '@type': 'ListItem', position: x.position, name: x.name })) }]}
    >
      {body}
      <section aria-labelledby="method">
        <h2 id="method" className={H2}>How we built it</h2>
        {l.kind === 'remote' ? (
          <p className="mt-2 max-w-3xl text-sm">We read each remote-worker program on its own page or its MakeMyMove listing and keep the ones still taking people (open, on a waitlist, or not yet confirmed open). A place is ranked on how many programs it has, then on the most cash one pays. Metros are Census core-based statistical areas; a program in a county outside a metro counts only for its state. Check a program&rsquo;s page before you rely on it, because amounts and rules change.</p>
        ) : l.kind === 'employers' ? (
          <p className="mt-2 max-w-3xl text-sm">We counted every open job on our board, read from employers&rsquo; own career sites, that is entry level or early career, or whose posting says no experience is needed, and kept the employers with at least 60. Staffing and recruiting firms, government agencies and school districts are left out, and an employer&rsquo;s divisions are counted together. Each employer is placed at its US headquarters, read from its own site or filings; the jobs themselves can be anywhere. Metros are Census core-based statistical areas.</p>
        ) : l.kind === 'programs' ? (
          <p className="mt-2 max-w-3xl text-sm">We read each program on its own page: the state, city, county, college or sponsor that runs it. Where a site blocked reading, we used the best news source and mark the program &ldquo;not confirmed on the official page&rdquo;. Programs that have ended or are paused are left out. A place is ranked on the number of programs{l.byDollars ? ' after the money named' : ''}; check a program&rsquo;s page before you rely on it, because amounts and deadlines change. Metros are the {RESEARCHED_METROS} largest by population (Census core-based statistical areas).</p>
        ) : (
          <p className="mt-2 max-w-3xl text-sm">Metro areas are Census core-based statistical areas with at least 200,000 residents and 200 open white-collar roles. White-collar means Census major occupation groups 1 and 2. The figures are rebuilt every month with the <Link prefetch={false} href="/rankings/best-places-for-white-collar-professionals" className={LINK}>best places for professionals</Link> rankings.</p>
        )}
      </section>
      <section aria-labelledby="more">
        <h2 id="more" className={H2}>More place rankings</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{others.map((o) => <li key={o.slug}><Link prefetch={false} href={placeListPath(o.slug)} className={LINK}>{o.h1}</Link></li>)}</ul>
      </section>
    </SeoPage>
  )
}

/** The employers hiring new graduates based in each metro (by cbsa) or state. */
function hiringBy(scope: 'metro' | 'state'): Map<string, NewGradEmployer[]> {
  const { metros, states } = rankEmployerPlaces(NEW_GRAD_EMPLOYERS)
  return new Map((scope === 'metro' ? metros : states).map((r) => [r.key, r.employers]))
}

const openingsLabel = (e: NewGradEmployer) => `${e.openings.toLocaleString('en-US')} entry-level opening${e.openings === 1 ? '' : 's'}${e.noExperience ? `, ${e.noExperience.toLocaleString('en-US')} saying no experience needed` : ''}`

const cashLabel = (p: { cash: number | null; value: number | null }) => (p.cash ? `$${p.cash.toLocaleString('en-US')} cash` : p.value ? 'perks, no cash' : 'relocation help, no cash')

function RemoteTable({ id, title, rows, slug }: { id: string; title: string; rows: RemoteRow[]; slug: string }) {
  if (!rows.length) return null
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className={H2}>{title}</h2>
      <ol className="mt-3 space-y-4">
        {rows.map((r) => (
          <li key={r.key} className="rounded-lg border border-border bg-white p-4">
            <p className="font-semibold text-navy">{r.rank}. {r.place} <span className="text-sm font-normal text-muted-foreground">· {r.count} program{r.count === 1 ? '' : 's'}{r.topCash ? ` · up to $${r.topCash.toLocaleString('en-US')}` : ''}</span></p>
            <ul className="mt-2 space-y-1 text-sm">
              {r.programs.map((p) => (
                <li key={p.slug}>
                  <TrackedLink href={relocatePath(p.slug)} prefetch={false} className={LINK} event="place_ranking_remote_program_opened" properties={{ list: slug, scope: r.scope, place: r.key, program: p.slug }}>{p.place.includes(`, ${p.st}`) ? p.place : `${p.place}, ${p.st}`}</TrackedLink>
                  <span className="text-muted-foreground"> ({p.program})</span>: {cashLabel(p)}{p.value && p.value !== p.cash ? `, package worth $${p.value.toLocaleString('en-US')}` : ''}{p.status !== 'open' && p.status !== 'active' ? <span className="text-xs text-muted-foreground"> · {STATUS_LABEL[p.status].toLowerCase()}</span> : null}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}

function EmployerTable({ id, title, rows, slug }: { id: string; title: string; rows: EmployerRow[]; slug: string }) {
  if (!rows.length) return null
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className={H2}>{title}</h2>
      <ol className="mt-3 space-y-4">
        {rows.map((r) => (
          <li key={r.key} className="rounded-lg border border-border bg-white p-4">
            <p className="font-semibold text-navy">{r.rank}. {r.place} <span className="text-sm font-normal text-muted-foreground">· {r.count} employer{r.count === 1 ? '' : 's'} · {r.openings.toLocaleString('en-US')} entry-level openings</span></p>
            <ul className="mt-2 space-y-1 text-sm">
              {r.employers.map((e) => (
                <li key={e.name}>
                  <TrackedLink href={`/employers/${employerSlug(e.companyKey, e.companyId)}`} prefetch={false} className={LINK} event="place_ranking_employer_opened" properties={{ list: slug, scope: r.scope, place: r.key, employer: e.name }}>{e.name}</TrackedLink>
                  <span className="text-muted-foreground"> ({e.hqCity}, {e.hqState})</span>: {openingsLabel(e)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}

function ProgramTable({ id, title, rows, slug, dollars, hiring }: { id: string; title: string; rows: ProgramRow[]; slug: string; dollars: boolean; hiring?: Map<string, NewGradEmployer[]> }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className={H2}>{title}</h2>
      <ol className="mt-3 space-y-4">
        {rows.map((r) => (
          <li key={r.key} className="rounded-lg border border-border bg-white p-4">
            <p className="font-semibold text-navy">{r.rank}. {r.place} <span className="text-sm font-normal text-muted-foreground">· {r.count} program{r.count === 1 ? '' : 's'}{(dollars || r.dollars) && r.dollars ? ` · ${fmtDollars(r.dollars)} named` : ''}</span></p>
            <ul className="mt-2 space-y-1 text-sm">
              {r.programs.map((p) => (
                <li key={p.name}>
                  <TrackedLink href={p.url} prefetch={false} rel="nofollow" className={LINK} event="place_ranking_program_opened" properties={{ list: slug, scope: p.scope, cbsa: p.cbsa, state: p.state, category: p.category }}>{p.name}</TrackedLink>
                  {p.sponsor ? <span className="text-muted-foreground"> ({p.sponsor})</span> : null}
                  {p.gives ? `: ${p.gives.replace(/\.$/, '')}` : ''}
                  {p.status === 'ANNOUNCED' ? ' (announced)' : ''}
                  {p.verified ? '' : <span className="text-xs text-muted-foreground"> · not confirmed on the official page</span>}
                </li>
              ))}
            </ul>
            {hiring?.get(r.key)?.length ? (
              <p className="mt-3 text-sm">
                <span className="font-medium">Employers based here hiring new graduates:</span>{' '}
                {hiring.get(r.key)!.slice(0, 6).map((e, i) => (
                  <span key={e.name}>{i > 0 ? ', ' : ''}<TrackedLink href={`/employers/${employerSlug(e.companyKey, e.companyId)}`} prefetch={false} className={LINK} event="place_ranking_employer_opened" properties={{ list: slug, scope: r.scope, place: r.key, employer: e.name }}>{e.name}</TrackedLink> <span className="text-muted-foreground">({e.openings.toLocaleString('en-US')})</span></span>
                ))}
                {hiring.get(r.key)!.length > 6 ? <> and <Link prefetch={false} href={`${placeListPath(EMPLOYER_LIST)}#${r.scope === 'metro' ? 'metros' : 'states'}`} className={LINK}>{hiring.get(r.key)!.length - 6} more</Link></> : null}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  )
}
