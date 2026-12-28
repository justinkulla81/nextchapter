import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import { SeoPage, H2, LINK } from '@/components/seo/SeoPage'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { RANKINGS_HERO } from '@/lib/rankings/art'
import { PLACES_PATH } from '@/lib/rankings/place-lists'
import { LIVING_COST_METHOD } from '@/lib/rankings/living-cost'
import { COMPARE_PATH, compareCities, comparePath, metroCity, metroSlug, verdictLine, type CompareRow, type Winner } from '@/lib/places/compare-cities'
import { cityFacts, metrosStatsBuiltAt, publishedPairs, resolvePair } from '@/lib/places/compare-cities-data'
import { cityJobs, payText } from '@/lib/places/city-jobs'
import { SITE_URL } from '@/lib/seo/facts'
import { titleMeta } from '@/lib/seo/title'
import { PartnerCompareCredit } from '@/components/partners/PartnerCompareCredit'
import { loadPartnerBenefits } from '@/lib/regions/partner-benefits-server'
import { partnerForPair } from '@/lib/regions/partner-benefits'

// "<A> vs <B>" for two metro areas (/rankings/places/compare/louisville-ky-vs-dallas-tx): what things cost, pay after housing, open
// jobs, layoffs, commutes and unemployment, with the winner of each row, losses included, and the live jobs in A. Any pair of metros
// resolves; only the published pairs (COMPARE_PAIRS and each region partner's markets, publishedPairs) are linked and in the sitemap. Rendered per request and cached at the CDN for six hours
// (next.config.ts), so page loads do not reach the database (figures: compare-cities-data.ts).

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ pair: string }> }

const monthYear = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await resolvePair((await params).pair)
  if (!r) return {}
  const [a, b] = await Promise.all([cityFacts(r.a), cityFacts(r.b)])
  const title = `${a.city} vs ${b.city}: cost of living, pay and jobs compared`
  const path = comparePath(metroSlug(r.a.name), metroSlug(r.b.name))
  const description = verdictLine(a, b, compareCities(a, b)).slice(0, 300)
  return { title: titleMeta(title), description, alternates: { canonical: path }, openGraph: { title, description, url: `${SITE_URL}${path}`, type: 'website' } }
}

function WinnerCell({ w, aCity, bCity }: { w: Winner | null; aCity: string; bCity: string }) {
  if (!w) return <span className="text-muted-foreground">No call</span>
  if (w === 'even') return <span className="text-muted-foreground">About even</span>
  return <span className="font-semibold text-navy">{w === 'a' ? aCity : bCity}</span>
}

export default async function ComparePairPage({ params }: Props) {
  const { pair } = await params
  const r = await resolvePair(pair)
  if (!r) notFound()
  const path = comparePath(metroSlug(r.a.name), metroSlug(r.b.name))
  if (`${COMPARE_PATH}/${pair}` !== path) permanentRedirect(path)

  const [a, b, builtAt, pairs, partnerFig] = await Promise.all([cityFacts(r.a), cityFacts(r.b), metrosStatsBuiltAt(), publishedPairs(), loadPartnerBenefits()])
  // A region partner whose region is A and who recruits from B gets the credit (src/lib/regions/partner-benefits.ts).
  const partner = partnerForPair(partnerFig, r.a.cbsa, r.b.cbsa, path)
  const jobs = await cityJobs(a.state, a.city, null, 12)
  const rows: CompareRow[] = compareCities(a, b)
  const verdict = verdictLine(a, b, rows)
  const others = pairs.filter((p) => p.a.cbsa === r.a.cbsa && p.b.cbsa !== r.b.cbsa)
  const trail = [{ name: 'Rankings', path: '/rankings' }, { name: 'Places', path: PLACES_PATH }, { name: 'Compare cities', path: COMPARE_PATH }, { name: `${a.city} vs ${b.city}`, path }]
  const sources = [...new Set(rows.map((x) => x.source))]

  return (
    <SeoPage
      look="scene"
      calm
      hero={RANKINGS_HERO}
      trail={trail}
      h1={`${a.city} vs ${b.city}`}
      lede={<>Thinking about a move from {b.city} to {a.city}, or the other way? Here is how the two metro areas compare on what things cost, the pay left after housing, open jobs and layoffs. {verdict}</>}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'WebPage', name: `${a.city} vs ${b.city}`, url: `${SITE_URL}${path}`, about: [{ '@type': 'Place', name: a.metroName }, { '@type': 'Place', name: b.metroName }] }]}
    >
      <section aria-labelledby="compare">
        <h2 id="compare" className={H2}>Side by side</h2>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Metro areas: {a.metroName} and {b.metroName}. Each row names the city that comes out ahead, and its source.</p>
        <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-white">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">{a.city} compared with {b.city}</caption>
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2">Measure</th>
                <th scope="col" className="px-4 py-2">{a.city}</th>
                <th scope="col" className="px-4 py-2">{b.city}</th>
                <th scope="col" className="px-4 py-2">Ahead</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.key} className="border-t border-border align-top">
                  <th scope="row" className="px-4 py-3 font-medium">
                    {x.label}
                    <span className="block text-xs font-normal text-muted-foreground">{x.better}. Source: {x.source}.</span>
                  </th>
                  <td className="px-4 py-3 tabular-nums">{x.a ?? <span className="text-muted-foreground">No figure</span>}</td>
                  <td className="px-4 py-3 tabular-nums">{x.b ?? <span className="text-muted-foreground">No figure</span>}</td>
                  <td className="px-4 py-3"><WinnerCell w={x.winner} aCity={a.city} bCity={b.city} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {a.unemployment?.period && <p className="mt-2 text-xs text-muted-foreground">Unemployment for {a.unemployment.period}. Job board figures from {builtAt ? monthYear(builtAt) : 'the latest monthly scan'}.</p>}
      </section>

      {partner && partnerFig && (
        <PartnerCompareCredit partner={partner} market={r.b.cbsa} marketName={b.city} page={path} builtAt={partnerFig.builtAt} />
      )}

      {jobs.length > 0 && (
        <section aria-labelledby="jobs">
          <h2 id="jobs" className={H2}>Jobs open in {a.city} now</h2>
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-white text-sm">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
                <Link prefetch={false} href={`/jobs/${j.id}`} className={LINK}>{j.title}</Link>
                <span className="text-muted-foreground">{[j.company, payText(j)].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            <TrackedLink href={`/jobs?loc=${encodeURIComponent(`${a.city}, ${a.state}`)}`} event="compare_page_jobs_search_clicked" properties={{ a: r.a.cbsa, b: r.b.cbsa }} className={LINK}>
              Search all jobs in {a.city}
            </TrackedLink>
          </p>
        </section>
      )}

      <section aria-labelledby="method">
        <h2 id="method" className={H2}>How we compared them</h2>
        <div className="mt-2 max-w-3xl space-y-2 text-sm">
          {LIVING_COST_METHOD.map((p) => <p key={p.slice(0, 24)}>{p}</p>)}
          <p>White-collar means Census major occupation groups 1 and 2 (management, business and financial; professional and related). Open jobs are from employers&rsquo; own career sites on our board, so read them against each other, not as every job in the market. White-collar pay is the median wage of the metro&rsquo;s white-collar occupations (BLS Occupational Employment and Wage Statistics). A gap under about 3% (1.5 points for cost of living, 2 points for commutes, 0.3 points for unemployment) is called even.</p>
          <p>Sources: {sources.join('; ')}.</p>
        </div>
      </section>

      {others.length > 0 && (
        <section aria-labelledby="more">
          <h2 id="more" className={H2}>{a.city} against other cities</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {others.map((o) => <li key={o.slug}><Link prefetch={false} href={`${COMPARE_PATH}/${o.slug}`} className={LINK}>{a.city} vs {metroCity(o.b.name).city}</Link></li>)}
          </ul>
        </section>
      )}
    </SeoPage>
  )
}
