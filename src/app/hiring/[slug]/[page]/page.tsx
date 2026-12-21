import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { SeoPage, H2, LINK } from '@/components/seo/SeoPage'
import { IndustryLandingViewed } from '@/components/workforce/IndustryLandingViewed'
import { prisma } from '@/lib/prisma'
import { titleMeta } from '@/lib/seo/title'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import { placeKeys } from '@/lib/workforce/places'
import { cityFacts, metroByCbsa } from '@/lib/places/compare-cities-data'
import { compareCities, comparePath, metroSlug, type CompareRow } from '@/lib/places/compare-cities'
import { loadIndustryLayoffs, orgRegion, regionRecruitStored, type RecruitJob } from '@/lib/workforce/industries-data'
import { NextStepCard } from '@/components/workforce/NextStepCard'
import { LayoffLandingAsk } from '@/components/workforce/LayoffLandingAsk'
import { layoffNextStep } from '@/lib/workforce/ai-retraining-data'
import { orgBoardHref } from '@/lib/workforce/ai-retraining'
import { REGIONS } from '@/lib/regions/regions'
import { cityMatchesSlug, industryWords, matchOccupations, parseLandingSlug, rolesText, type OccupationMatch } from '@/lib/workforce/industries'

// "Laid off in finance and insurance in Columbus? Louisville is hiring" (/hiring/<org>/<industry>-in-<city>-<st>): the public
// landing page of an organization's industry kit (Talent Hub › Market › Industry layoffs). The region's live jobs in the occupations
// the industry employs most, pay after housing next to the visitor's city, and the page's one registration ask (SeoPage's box).
// It never names an employer. Rendered per request and kept by the CDN ten minutes (next.config.ts): one Institution row by its
// unique slug and three stored figures (industry-layoffs, industry-recruit:<cbsa>, metro-stats), plus two metros' county labor rows
// and the organization's Education Hub catalog (at most 60 narrow rows, held 10 minutes) for the next step's short course.

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string; page: string }> }

const titleCase = (s: string) => s.split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ')
const COMPARE_KEYS = new Set(['pay-after', 'cost', 'home', 'rent'])

const loadLanding = cache(async (slug: string, page: string) => {
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !/^[a-z0-9-]{3,120}$/.test(page)) return null
  const parsed = parseLandingSlug(page)
  if (!parsed) return null
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { id: true, name: true, programBrandName: true, orgType: true, profile: true, enabledFeatures: true } }).catch(() => null)
  if (!inst) return null
  const region = await orgRegion(inst)
  if (!region) return null
  // The city: as the layoff figures name it, else a real place in that state (the place index), else not a page.
  const [layoffs, { placeCounty }, metros] = await Promise.all([loadIndustryLayoffs(), loadCountyContext(), loadMetros()])
  const known = layoffs?.sectors[parsed.sector]?.byCity.find((p) => p.city && p.state === parsed.state && cityMatchesSlug(p.city, parsed.citySlug))
  let city = known?.city ?? null
  let cbsa = known?.cbsa ?? null
  if (!city) {
    const fips = placeKeys(parsed.citySlug.replace(/-/g, ' ')).map((k) => placeCounty[`${parsed.state}|${k}`]).find(Boolean)
    if (!fips) return null
    city = titleCase(parsed.citySlug)
    cbsa = metros.find((m) => m.counties.includes(fips))?.cbsa ?? null
  }
  const [recruit, newcomers] = await Promise.all([
    regionRecruitStored(region.cbsa),
    // The organization's newcomer welcome page (/i/<slug>/newcomers), linked when it has a published item. One indexed count.
    prisma.newcomerResource.count({ where: { institutionId: inst.id, active: true } }).catch(() => 0),
  ])
  const match = matchOccupations(parsed.sector, recruit?.openBySoc ?? {})
  // The next step (similar local roles and a short course): stored figures plus the organization's catalog (one narrow read, held 10 minutes).
  const next = await layoffNextStep({ sector: parsed.sector, institutionId: inst.id, recruit }).catch(() => null)
  return { inst: { id: inst.id, orgName: inst.programBrandName ?? inst.name }, newcomersPath: newcomers > 0 ? `/i/${slug}/newcomers` : null, region, sector: parsed.sector, city, state: parsed.state, cbsa, match, jobs: pickJobs(recruit?.jobs ?? [], match), next }
})

/** The region's newest jobs in the matched occupations, the occupations with the most openings first, each title and company once. */
function pickJobs(jobs: RecruitJob[], m: OccupationMatch, limit = 12): RecruitJob[] {
  const order = new Map(m.roles.map((r, i) => [r.soc, i]))
  const seen = new Set<string>()
  return jobs
    .filter((j) => order.has(j.soc))
    .sort((a, b) => order.get(a.soc)! - order.get(b.soc)!)
    .filter((j) => {
      const k = `${j.title.toLowerCase()}|${j.company.toLowerCase()}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .slice(0, limit)
}

async function compareRows(homeCbsa: string, cbsa: string | null): Promise<{ rows: CompareRow[]; path: string; there: string; here: string } | null> {
  if (!cbsa || cbsa === homeCbsa) return null
  const [a, b] = await Promise.all([metroByCbsa(homeCbsa), metroByCbsa(cbsa)])
  if (!a || !b) return null
  const [fa, fb] = await Promise.all([cityFacts(a), cityFacts(b)])
  const rows = compareCities(fa, fb).filter((r) => COMPARE_KEYS.has(r.key) && r.a && r.b)
  return rows.length ? { rows, path: comparePath(metroSlug(a.name), metroSlug(b.name)), here: fa.city, there: fb.city } : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, page } = await params
  const l = await loadLanding(slug, page)
  if (!l) return {}
  return { title: titleMeta(`Laid off in ${industryWords(l.sector)} in ${l.city}? ${l.region.short} is hiring`) }
}

export default async function IndustryLandingPage({ params }: Props) {
  const { slug, page } = await params
  const l = await loadLanding(slug, page)
  if (!l) notFound()
  const words = industryWords(l.sector)
  const cmp = await compareRows(l.region.cbsa, l.cbsa).catch(() => null)
  const path = `/hiring/${slug}/${page}`
  const trail = [{ name: 'Jobs', path: '/jobs' }, { name: `${l.region.short} is hiring`, path }]
  const winner = (r: CompareRow) => (r.winner === 'a' ? cmp!.here : r.winner === 'b' ? cmp!.there : 'Even')

  return (
    <SeoPage
      trail={trail}
      box={<LayoffLandingAsk region={REGIONS.find((r) => r.ownerSlug === slug)?.slug ?? null} regionName={l.region.short} state={l.state} city={l.city} slug={slug} industry={l.sector} institutionId={l.inst.id} course={!!l.next?.retraining} />}
      h1={`Laid off in ${words} in ${l.city}? ${l.region.short} is hiring`}
      lede={
        l.match.open > 0
          ? <>{l.match.open.toLocaleString('en-US')} jobs are open in the {l.region.short} area in the work people in {words} do most{l.match.roles.length ? <>: {rolesText(l.match.roles)}</> : null}. {l.inst.orgName} put this page together for people weighing a move.</>
          : <>The {l.region.short} area is hiring. {l.inst.orgName} put this page together for people in {words} weighing a move.</>
      }
    >
      <IndustryLandingViewed institutionId={l.inst.id} orgSlug={slug} industry={l.sector} city={l.city} state={l.state} />
      {l.next && l.next.targets.length > 0 && (
        <section aria-labelledby="next-step">
          <h2 id="next-step" className={H2}>A next step from {words}</h2>
          <div className="mt-4 rounded-xl border border-border bg-white p-4">
            <NextStepCard step={l.next} region={l.region.short} home={l.region.home} boardHref={orgBoardHref(slug)} audience="public" linkClass={LINK} />
          </div>
        </section>
      )}
      {l.jobs.length > 0 ? (
        <section aria-labelledby="jobs">
          <h2 id="jobs" className={H2}>Open now in {l.region.short}</h2>
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-white text-sm">
            {l.jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
                <Link prefetch={false} href={`/jobs/${j.id}`} className={LINK}>{j.title}</Link>
                <span className="text-muted-foreground">{[j.company, j.city, j.pay].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
          {l.region.home && (
            <p className="mt-3 text-sm">
              <Link prefetch={false} href={`/jobs?loc=${encodeURIComponent(`${l.region.home.city}, ${l.region.home.state}`)}`} className={LINK}>See every job in {l.region.home.city}</Link>
            </p>
          )}
        </section>
      ) : (
        <p className="mt-4 text-sm">The job list is being refreshed. Check back in a few minutes.</p>
      )}
      {cmp && (
        <section aria-labelledby="living">
          <h2 id="living" className={H2}>{cmp.here} and {cmp.there}: what a paycheck covers</h2>
          <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-white">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{cmp.here} against {cmp.there}</caption>
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Measure</th>
                  <th scope="col" className="px-4 py-2 font-medium">{cmp.here}</th>
                  <th scope="col" className="px-4 py-2 font-medium">{cmp.there}</th>
                  <th scope="col" className="px-4 py-2 font-medium">Ahead</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {cmp.rows.map((r) => (
                  <tr key={r.key}>
                    <td className="px-4 py-2">{r.label} <span className="block text-xs text-muted-foreground">{r.better}</span></td>
                    <td className="px-4 py-2 tabular-nums">{r.a}</td>
                    <td className="px-4 py-2 tabular-nums">{r.b}</td>
                    <td className="px-4 py-2">{winner(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm">
            <Link prefetch={false} href={cmp.path} className={LINK}>The full comparison of {cmp.here} and {cmp.there}</Link>, with jobs, layoffs, commutes and unemployment, and where each figure comes from.
          </p>
        </section>
      )}
      {l.newcomersPath && (
        <p className="text-sm">
          Moving here? <Link prefetch={false} href={l.newcomersPath} className={LINK}>What {l.inst.orgName} offers people moving to {l.region.short}</Link>: incentives and resources for newcomers.
        </p>
      )}
    </SeoPage>
  )
}
