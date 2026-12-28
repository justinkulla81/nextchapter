import { placeStateSeo } from '@/lib/seo/templates'
import { boardForPlace } from '@/lib/onboarding/arrived-from'
import { YourState } from '@/components/capture/YourState'
import { emptyStateOrNotFound } from '@/lib/seo/empty-state'
import { redirectFromBareSlug } from '@/lib/places/resolve'
import type { Metadata } from 'next'
import Link from 'next/link'
import { SeoPage, H2, LINK, Stat } from '@/components/seo/SeoPage'
import { CollegeTable, EconomySection, EmployerList, HeadquarteredList, LayoffsSection, PlaceLinks, WorkforceSection } from '@/components/places/PlaceSections'
import { ConferenceSection } from '@/components/events/ConferenceSection'
import { LayoffAlertForm } from '@/components/layoffs/LayoffAlertForm'
import { LocalEventSection } from '@/components/events/LocalEventSection'
import { conferencesAtPlace } from '@/lib/events/conference-places'
import { canonical } from '@/lib/seo/canonical'
import { stateFromSlug, stateName } from '@/lib/seo/states'
import { getPlaceLinker, getStatePage, placeUrl } from '@/lib/places/places'
import { placeJsonLd } from '@/lib/places/jsonld'
import { PlaceSignals } from '@/components/places/PlaceSignals'
import { AreaPlaceStandings } from '@/components/seo/PlaceStandings'
import { RemoteWorkerPrograms } from '@/components/seo/RemoteWorkerPrograms'
import { titleMeta } from '@/lib/seo/title'
import { stateImage } from '@/lib/places/place-image'

export const revalidate = 86400
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

async function load(slug: string) {
  const code = stateFromSlug(slug)
  if (!code) return null
  const d = await getStatePage(code)
  if (!d.area && d.counties.length === 0) return null
  return { code, name: stateName(code), d }
}

export async function generateMetadata({ params }: { params: Promise<{ state: string }> }): Promise<Metadata> {
  const { state } = await params
  const s = await load(state)
  if (!s) return {}
  const { d, name } = s
  const bits = [
    d.area?.unemploymentRate != null ? `${d.area.unemploymentRate.toFixed(1)}% unemployment` : null,
    d.jobsOpen ? `${d.jobsOpen.toLocaleString()} open professional jobs` : null,
    d.layoffs.notices ? `${d.layoffs.notices} layoff notices in 12 months` : null,
  ].filter(Boolean)
  return {
    title: titleMeta(placeStateSeo(name).title),
    description: `${name} job market by county and city: ${bits.join(', ')}. Largest employers, colleges, workforce boards and American Job Centers.`,
    ...canonical(placeUrl.state(state)),
  }
}

export default async function StatePlacePage({ params }: { params: Promise<{ state: string }> }) {
  const { state } = await params
  const s = await load(state)
  if (!s) {
    await redirectFromBareSlug(state)
    // Not a state, a state's start or a city we know (/places/pr, 404 alert 2026-12-22): the places index, not a 404.
    emptyStateOrNotFound(state, '/places', '/places')
  }
  const { code, name, d } = s
  const linkPlace = await getPlaceLinker(code)
  const byPop = [...d.counties].sort((a, b) => (b.population ?? 0) - (a.population ?? 0))

  return (
    <SeoPage
      stateSlug={state}
      look="scene"
      hero={stateImage(code)}
      situations={{ state: code, area: name, boardId: boardForPlace(d.boards)?.id ?? null, slug: `place_${state}`, page: 'place' }}
      capture={{ kind: 'state', slug: state, label: name, save: { q: '', loc: name } }}
      trail={[{ name: 'Local job markets', path: '/places' }, { name, path: placeUrl.state(state) }]}
      h1={placeStateSeo(name).h1}
      lede={<>
        {d.area?.unemploymentRate != null && <>{name}’s unemployment rate is {d.area.unemploymentRate.toFixed(1)}%. </>}
        {d.jobsOpen > 0 && <>{d.jobsOpen.toLocaleString()} open professional jobs are listed here. </>}
        Employers filed {d.layoffs.notices.toLocaleString()} layoff notices in the last 12 months. Choose a county or city for the same picture closer to home.
      </>}
      jsonLd={[placeJsonLd({ type: 'State', name, path: placeUrl.state(state), population: d.area?.population })]}
    >
      <YourState label="jobs" current={code} />
      {d.area && <EconomySection id="economy" title={`${name} economy`} labor={d.area} scope={name} />}
      <PlaceSignals scope={name} fips={d.counties.map((c) => c.fips)} boardIds={d.boards.map((b) => b.id)} workforceHref="#workforce" />
      <AreaPlaceStandings state={code} fips={[]} statewide stateLabel={name} />
      <RemoteWorkerPrograms state={code} stateLabel={name} fips={null} scope={name} surface="state_page" statewide />

      <LayoffsSection id="layoffs" title={`${name} layoffs`} scope={name} stats={d.layoffs} notices={d.recentNotices}
        trackerHref={d.layoffs.notices > 0 ? `/layoffs/${state}` : null} placeHref={linkPlace} />
      <div className="mt-6">
        <LayoffAlertForm state={code} stateLabel={name} source="places:state" />
      </div>

      <EmployerList id="hiring" title={`Employers hiring most in ${name}`} intro="Employers with the most open professional roles on our job board right now." items={d.hiring} />
      <HeadquarteredList id="largest" title={`Largest employers headquartered in ${name}`} items={d.headquartered} />

      <section aria-labelledby="highered" className="mt-12">
        <h2 id="highered" className={H2}>Higher education in {name}</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-3">
          <Stat value={d.collegeCount.toLocaleString()} label="public and private non-profit colleges" note="Source: IPEDS, U.S. Department of Education" />
          {d.area && d.area.higherEdEnrollmentEst > 0 && <Stat value={`about ${d.area.higherEdEnrollmentEst.toLocaleString()}`} label="students enrolled" note="Estimated from size bands" />}
        </ul>
      </section>
      <CollegeTable id="colleges" title={`Largest colleges in ${name}`} colleges={d.colleges}
        more={{ href: `/higher-education/${state}`, label: `All ${d.collegeCount.toLocaleString()} ${name} colleges` }} />

      <WorkforceSection id="workforce" state={name} stateSlugValue={state} boards={d.boards} centers={[]} scope={name} />
      {d.centerCount > 0 && (
        <p className="mt-4 text-sm"><Link href={`/workforce-boards/${state}`} className={LINK}>{d.centerCount.toLocaleString()} American Job Centers in {name}</Link></p>
      )}

      <LocalEventSection id="local-events" title={`Job fairs and business events in ${name}`} intro={`Hiring events, career workshops, small-business counseling and startup events from chambers, job centers, workforce boards, colleges and economic-development groups in ${name}.`} scope={{ state: code }} take={16} />


      <ConferenceSection id="conferences" title={`Conferences in ${name}`} intro={`Industry conferences and trade shows held in ${name}, the ones worth a trip for hiring managers and job seekers.`}
        source={`place:state:${code}`} load={() => conferencesAtPlace('state', code, null, 24)} more={{ href: '/conferences', label: 'All conferences' }} />

      <PlaceLinks id="counties" title={`${name} counties`} intro="Each county page has its own unemployment, layoffs, job openings, employers, colleges and job centers."
        links={byPop.map((c) => ({ href: placeUrl.county(state, c.slug), label: c.name, note: c.unemploymentRate != null ? `${c.unemploymentRate.toFixed(1)}% unemployed` : undefined }))} />

      <PlaceLinks id="cities" title={`${name} cities`} intro="Cities with open jobs, layoff notices, a job center or a college."
        links={d.cities.map((c) => ({ href: placeUrl.city(state, c.slug), label: c.name, note: c.jobs ? `${c.jobs.toLocaleString()} jobs` : undefined }))} />


      <p className="mt-10 max-w-3xl text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Sources:</span> Census Bureau and BLS for population, income and unemployment; layoff notices from {name}’s published record;
        job counts from our live job board, taken from employers’ own career sites; IPEDS for colleges; CareerOneStop for workforce boards and job centers.{' '}
        <Link prefetch={false} href={`/unemployment-benefits/${state}`} className={LINK}>{name} unemployment benefits and severance rules</Link>.
      </p>
    </SeoPage>
  )
}
