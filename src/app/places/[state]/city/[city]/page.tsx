import { placeCitySeo } from '@/lib/seo/templates'
import { acrossStateForCounties, communityForCounties } from '@/lib/seo/org-pages'
import { boardForPlace } from '@/lib/onboarding/arrived-from'
import { YourState } from '@/components/capture/YourState'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { redirectToCity } from '@/lib/places/resolve'
import { SeoPage, LINK } from '@/components/seo/SeoPage'
import { CollegeTable, EconomySection, EmployerList, HeadquarteredList, JobList, LayoffsSection, PlaceLinks, WorkforceSection } from '@/components/places/PlaceSections'
import { ConferenceSection } from '@/components/events/ConferenceSection'
import { LocalEventSection } from '@/components/events/LocalEventSection'
import { conferencesAtPlace } from '@/lib/events/conference-places'
import { canonical } from '@/lib/seo/canonical'
import { stateFromSlug, stateName } from '@/lib/seo/states'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { hasLayoffStatePage } from '@/lib/warn/layoff-pages'
import { getCityPage, placeUrl } from '@/lib/places/places'
import { placeJsonLd } from '@/lib/places/jsonld'
import { PlaceSignals } from '@/components/places/PlaceSignals'
import { PlaceRanks } from '@/components/rankings/PlaceRanks'
import { AreaPlaceStandings } from '@/components/seo/PlaceStandings'
import { RemoteWorkerPrograms } from '@/components/seo/RemoteWorkerPrograms'
import { titleMeta } from '@/lib/seo/title'
import { settingImage } from '@/lib/places/place-image'

// Rendered per request and kept by Vercel's CDN for 7 days (Vercel-CDN-Cache-Control in next.config.ts), not ISR (2026-12-19), like the
// job pages: ISR bills every saved page as 8 KB writes (~25 per page here) and crawlers read these pages about once each. CDN cache writes are free.
export const dynamic = 'force-dynamic'

async function load(stateSlug: string, citySlug: string) {
  const code = stateFromSlug(stateSlug)
  if (!code) return null
  const d = await getCityPage(code, citySlug)
  return d ? { code, name: stateName(code), d } : null
}

export async function generateMetadata({ params }: { params: Promise<{ state: string; city: string }> }): Promise<Metadata> {
  const { state, city } = await params
  const s = await load(state, city)
  if (!s) return {}
  const { d, code } = s
  const bits = [
    d.jobsOpen ? `${d.jobsOpen.toLocaleString()} open jobs` : null,
    d.layoffs.notices ? `${d.layoffs.notices} layoff notices in 12 months` : null,
    d.colleges.length ? `${d.colleges.length} ${d.colleges.length === 1 ? 'college' : 'colleges'}` : null,
  ].filter(Boolean)
  return {
    title: titleMeta(placeCitySeo(d.place.name, code).title),
    description: `${d.place.name}, ${s.name}: ${bits.length ? bits.join(', ') + '. ' : ''}Employers hiring, the local workforce board and American Job Centers.`,
    ...canonical(placeUrl.city(state, city)),
  }
}

export default async function CityPlacePage({ params }: { params: Promise<{ state: string; city: string }> }) {
  const { state, city } = await params
  const s = await load(state, city)
  if (!s) {
    await redirectToCity(state, city)
    notFound()
  }
  const { code, name, d } = s
  const p = d.place
  const path = placeUrl.city(state, city)
  const trail = [{ name: 'Local job markets', path: '/places' }, { name, path: placeUrl.state(state) }]
  if (d.county) trail.push({ name: d.county.name, path: placeUrl.county(state, d.county.slug) })
  trail.push({ name: p.name, path })

  return (
    <SeoPage
      stateSlug={state}
      look="scene"
      hero={settingImage(p.population, `${state}-${city}`, 'city')}
      situations={{ state: code, area: p.name, boardId: boardForPlace(d.boards)?.id ?? null, slug: `place_${state}-${city}`, page: 'place' }}
      capture={{ kind: 'city', slug: `${state}-${city}`, label: p.name, save: { q: '', loc: `${p.name}, ${code}` } }}
      trail={trail}
      h1={placeCitySeo(p.name, code).h1}
      lede={<>
        {d.jobsOpen > 0 && <>{d.jobsOpen.toLocaleString()} open professional jobs in {p.name}. </>}
        {d.layoffs.notices > 0 && <>Employers filed {d.layoffs.notices.toLocaleString()} layoff notices here in the last 12 months. </>}
        {d.county && <>{p.name} is in <Link href={placeUrl.county(state, d.county.slug)} className={LINK}>{d.county.name}</Link>. </>}
      </>}
      jsonLd={[placeJsonLd({ type: 'City', name: `${p.name}, ${name}`, path, population: p.population, lat: p.lat, lon: p.lon, containedIn: { name, path: placeUrl.state(state), type: 'State' } })]}
    >
      <YourState label="jobs" current={code} />
      <JobList id="jobs" title={`Jobs in ${p.name}`} jobs={d.jobs}
        searchHref={`/jobs?loc=${encodeURIComponent(`${p.name}, ${code}`)}`} searchLabel={`Search all jobs in ${p.name}`}
        event="place_jobs_search_clicked" properties={{ level: 'city', state: code, city: p.slug }} />

      <EmployerList id="hiring" title={`Employers hiring most in ${p.name}`} items={d.hiring} />
      <HeadquarteredList id="largest" title={`Largest employers headquartered in ${p.name}`} items={d.headquartered} />

      <LayoffsSection id="layoffs" title={`${p.name} layoffs`} scope={p.name} stats={d.layoffs} notices={d.notices} trackerHref={(await hasLayoffStatePage(code)) ? `/layoffs/${state}` : null} />

      <CollegeTable id="colleges" title={`Colleges in ${p.name}`} colleges={d.colleges} showCity={false} />

      <LocalEventSection id="local-events" title={`Job fairs and business events in ${p.name}`} intro={`Hiring events, career workshops and business events in ${p.name}.`} scope={{ state: code, cityKey: p.key }} />


      <ConferenceSection id="conferences" title={`Conferences in ${p.name}`} intro={`Industry conferences and trade shows held in ${p.name}.`}
        source={`place:city:${code}:${p.slug}`} load={() => conferencesAtPlace('city', code, p.slug, 12)} more={{ href: '/conferences', label: 'All conferences' }} />

      <PlaceRanks placeKey={`${code}|${p.key}`} scope={p.name} />
      <AreaPlaceStandings state={code} fips={d.county ? [d.county.fips] : []} stateLabel={name} />
      <RemoteWorkerPrograms state={code} stateLabel={name} fips={d.county?.fips ?? null} scope={p.name} surface="city_page" />
      <PlaceSignals scope={p.name} outlookScope={d.county?.name} fips={d.county ? [d.county.fips] : []} boardIds={d.boards.map((b) => b.id)} workforceHref="#workforce" />

      <WorkforceSection id="workforce" state={name} stateSlugValue={state} boards={d.boards} centers={d.centers} scope={p.name} across={await acrossStateForCounties((d.county?.fips ? [d.county.fips] : []), code).catch(() => [])} community={await communityForCounties((d.county?.fips ? [d.county.fips] : []), code).catch(() => [])} />

      {d.county && (
        <EconomySection id="economy" title={`${d.county.name} economy`} labor={d.county} scope={d.county.name} />
      )}

      <PlaceLinks id="nearby" title={d.county ? `More cities in ${d.county.name}` : `More ${name} cities`}
        links={d.nearby.map((x) => ({ href: placeUrl.city(state, x.slug), label: x.name, note: x.jobs ? `${x.jobs.toLocaleString()} jobs` : undefined }))} />
      <p className="mt-4 text-sm"><Link prefetch={false} href={placeUrl.state(state)} className={LINK}>All of {name}</Link></p>


      <p className="mt-10 max-w-3xl text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Sources:</span> Layoff notices from {name}’s published record; job counts from our live job board, taken from employers’ own career sites;
        IPEDS for colleges; CareerOneStop for workforce boards and job centers; Census Bureau and BLS for county figures.{' '}
        <TrackedLink href={`/unemployment-benefits/${state}`} event="place_unemployment_link_clicked" properties={{ level: 'city', state: code, city: p.slug }} className={LINK}>
          {name} unemployment benefits and severance rules
        </TrackedLink>
        .
      </p>
    </SeoPage>
  )
}
