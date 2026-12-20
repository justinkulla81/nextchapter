import { placeCountySeo } from '@/lib/seo/templates'
import { acrossStateForCounties, communityForCounties } from '@/lib/seo/org-pages'
import { boardForPlace } from '@/lib/onboarding/arrived-from'
import { shownInSearch } from '@/lib/seo/shown-in-search'
import { YourState } from '@/components/capture/YourState'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { redirectToCounty } from '@/lib/places/resolve'
import { SeoPage, LINK } from '@/components/seo/SeoPage'
import { CollegeTable, EconomySection, EmployerList, HeadquarteredList, LayoffsSection, PlaceLinks, WorkforceSection } from '@/components/places/PlaceSections'
import { ConferenceSection } from '@/components/events/ConferenceSection'
import { LocalEventSection } from '@/components/events/LocalEventSection'
import { countyKey } from '@/lib/workforce/places'
import { conferencesAtPlace } from '@/lib/events/conference-places'
import { canonical } from '@/lib/seo/canonical'
import { stateFromSlug, stateName } from '@/lib/seo/states'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { hasLayoffStatePage } from '@/lib/warn/layoff-pages'
import { countyIndexable, getCountyPage, getPlaceLinker, placeUrl } from '@/lib/places/places'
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

async function load(stateSlug: string, countySlug: string) {
  const code = stateFromSlug(stateSlug)
  if (!code) return null
  const d = await getCountyPage(code, countySlug)
  return d ? { code, name: stateName(code), d } : null
}

export async function generateMetadata({ params }: { params: Promise<{ state: string; county: string }> }): Promise<Metadata> {
  const { state, county } = await params
  const s = await load(state, county)
  if (!s) return {}
  const { d, name } = s
  const c = d.county
  const bits = [
    c.unemploymentRate != null ? `${c.unemploymentRate.toFixed(1)}% unemployment` : null,
    d.jobsOpen ? `${d.jobsOpen.toLocaleString()} open jobs` : null,
    d.layoffs.notices ? `${d.layoffs.notices} layoff notices in 12 months` : null,
  ].filter(Boolean)
  // A county with a layoff notice in the last 12 months leads with the layoffs: that is the search it answers.
  const layoffTitle = d.layoffs.notices > 0 ? titleMeta(`${c.name}, ${s.code} Layoffs: Recent Notices and Local Help`) : null
  return {
    title: layoffTitle ?? titleMeta(placeCountySeo(c.name, s.code).title),
    description: `${c.name}, ${name}: ${bits.length ? bits.join(', ') + '. ' : ''}Employers, colleges, the local workforce board and American Job Centers.`,
    ...canonical(placeUrl.county(state, county)),
    ...(countyIndexable(c.population, d.cities.length, d.layoffs.notices) || (await shownInSearch(placeUrl.county(state, county))) ? {} : { robots: { index: false, follow: true } }),
  }
}

export default async function CountyPlacePage({ params }: { params: Promise<{ state: string; county: string }> }) {
  const { state, county } = await params
  const s = await load(state, county)
  if (!s) {
    await redirectToCounty(state, county)
    notFound()
  }
  const { code, name, d } = s
  const c = d.county
  const linkPlace = await getPlaceLinker(code)
  const path = placeUrl.county(state, county)

  return (
    <SeoPage
      stateSlug={state}
      look="scene"
      hero={settingImage(c.population, `${state}-${county}`, 'county')}
      situations={{ state: code, area: c.name, boardId: boardForPlace(d.boards)?.id ?? null, slug: `place_${state}-${county}`, page: 'place' }}
      capture={{ kind: 'county', slug: `${state}-${county}`, label: c.name, save: { q: '', loc: `${c.name}, ${code}` } }}
      trail={[{ name: 'Local job markets', path: '/places' }, { name, path: placeUrl.state(state) }, { name: c.name, path }]}
      h1={placeCountySeo(c.name, s.code).h1}
      lede={<>
        {c.unemploymentRate != null && <>{c.name}’s unemployment rate is {c.unemploymentRate.toFixed(1)}%. </>}
        {d.layoffs.notices > 0 ? <>Employers filed {d.layoffs.notices.toLocaleString()} layoff notices here in the last 12 months. </> : <>No layoff notices here in the last 12 months. </>}
        {d.jobsOpen > 0 && <>{d.jobsOpen.toLocaleString()} open professional jobs are in its cities. </>}
      </>}
      jsonLd={[placeJsonLd({ type: 'AdministrativeArea', name: `${c.name}, ${name}`, path, population: c.population, containedIn: { name, path: placeUrl.state(state), type: 'State' } })]}
    >
      <YourState label="jobs" current={code} />
      <EconomySection id="economy" title={`${c.name} economy`} labor={c} scope={c.name} />
      <PlaceRanks placeKey={c.fips} scope={c.name} />
      <AreaPlaceStandings state={code} fips={[c.fips]} stateLabel={name} />
      <RemoteWorkerPrograms state={code} stateLabel={name} fips={c.fips} scope={c.name} surface="county_page" />
      <PlaceSignals scope={c.name} fips={[c.fips]} boardIds={d.boards.map((b) => b.id)} workforceHref="#workforce" />

      <LayoffsSection id="layoffs" title={`${c.name} layoffs`} scope={c.name} stats={d.layoffs} notices={d.notices}
        trackerHref={(await hasLayoffStatePage(code)) ? `/layoffs/${state}` : null} placeHref={linkPlace} />

      <EmployerList id="hiring" title={`Employers hiring most in ${c.name}`}
        intro="Employers with the most open professional roles in this county’s cities. The county is taken from each job’s city, so roles with no city are not counted."
        items={d.hiring} />
      <HeadquarteredList id="largest" title={`Largest employers headquartered in ${c.name}`} items={d.headquartered} />

      <CollegeTable id="colleges" title={`Colleges in ${c.name}`} colleges={d.colleges} />

      <LocalEventSection id="local-events" title={`Job fairs and business events in ${c.name}`} intro={`Hiring events, career workshops and business events in and around ${c.name}.`} scope={{ state: code, countyKey: countyKey(c.name) }} />


      <ConferenceSection id="conferences" title={`Conferences in ${c.name}`} intro={`Industry conferences and trade shows held in ${c.name}.`}
        source={`place:county:${code}:${c.slug}`} load={() => conferencesAtPlace('county', code, c.slug, 12)} more={{ href: '/conferences', label: 'All conferences' }} />

      <WorkforceSection id="workforce" state={name} stateSlugValue={state} boards={d.boards} centers={d.centers} scope={c.name} across={await acrossStateForCounties([c.fips], code).catch(() => [])} community={await communityForCounties([c.fips], code).catch(() => [])} />

      <PlaceLinks id="cities" title={`Cities in ${c.name}`} links={d.cities.map((x) => ({ href: placeUrl.city(state, x.slug), label: x.name, note: x.jobs ? `${x.jobs.toLocaleString()} jobs` : undefined }))} />

      <PlaceLinks id="neighbors" title={`Other ${name} counties`}
        links={d.neighbors.map((x) => ({ href: placeUrl.county(state, x.slug), label: x.name }))} />
      <p className="mt-4 text-sm"><Link prefetch={false} href={placeUrl.state(state)} className={LINK}>All of {name}</Link></p>


      <p className="mt-10 max-w-3xl text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Sources:</span> Census Bureau and BLS (county unemployment is not seasonally adjusted); layoff notices from {name}’s published record;
        job counts from our live job board; IPEDS for colleges; CareerOneStop for workforce boards and job centers.{' '}
        <TrackedLink href={`/unemployment-benefits/${state}`} event="place_unemployment_link_clicked" properties={{ level: 'county', state: code, county: c.slug }} className={LINK}>
          {name} unemployment benefits and severance rules
        </TrackedLink>
        .
      </p>
    </SeoPage>
  )
}
