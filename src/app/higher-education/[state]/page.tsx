import { fitDescription, higherEdStateSeo } from '@/lib/seo/templates'
import { emptyStateOrNotFound } from '@/lib/seo/empty-state'
import type { Metadata } from 'next'
import Link from 'next/link'
import { layoffAndRapidLinks } from '@/lib/seo/layoff-links'
import { statePhrase } from '@/lib/branding/state-colors'
import { SeoPage, H2, LINK, Stat } from '@/components/seo/SeoPage'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { ConferenceSection } from '@/components/events/ConferenceSection'
import { LocalEventSection } from '@/components/events/LocalEventSection'
import { higherEdConferencesIn } from '@/lib/events/conference-places'
import { canonical } from '@/lib/seo/canonical'
import { collegePath } from '@/lib/seo/college-bar'
import { areaName, getStateCollegeListings } from '@/lib/seo/college-pages'
import { stateFromSlug, stateSlug } from '@/lib/seo/states'
import { isCollegeTerritory, territoryFromCodeSlug, territoryFromSlug, territorySlug } from '@/lib/seo/college-bar'
import { permanentRedirect } from 'next/navigation'
import { getStateLabor, periodLabel, rateText } from '@/lib/seo/workforce-pages'
import { titleMeta } from '@/lib/seo/title'
import { campusImage } from '@/lib/places/place-image'

export const revalidate = 86400
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

async function load(slug: string) {
  const code = stateFromSlug(slug) ?? territoryFromSlug(slug)
  if (!code) return null
  const colleges = await getStateCollegeListings(code)
  if (colleges.length === 0) return null
  const labor = await getStateLabor(code)
  return { code, name: areaName(code), colleges, labor }
}

export async function generateMetadata({ params }: { params: Promise<{ state: string }> }): Promise<Metadata> {
  const { state } = await params
  const d = await load(state)
  if (!d) return {}
  return {
    title: titleMeta(higherEdStateSeo(d.name).title),
    description: fitDescription(`${d.colleges.length} colleges in ${d.name} and the job market their graduates enter: unemployment, programs, outcomes and a free alumni workspace for career services.`),
    ...canonical(`/higher-education/${state}`),
  }
}

export default async function HigherEdStatePage({ params }: { params: Promise<{ state: string }> }) {
  const { state } = await params
  // Old links wrote a territory as its code (/higher-education/pr); its page is /higher-education/puerto-rico.
  const code = territoryFromCodeSlug(state)
  if (code) permanentRedirect(`/higher-education/${territorySlug(code)}`)
  const d = await load(state)
  if (!d) emptyStateOrNotFound(state, '/higher-education')
  const layoffLinks = await layoffAndRapidLinks(d.code)

  return (
    <SeoPage
      boxFirst
      look="scene"
      hero={campusImage(state)}
      trail={[{ name: 'Higher education', path: '/higher-education' }, { name: d.name, path: `/higher-education/${state}` }]}
      h1={higherEdStateSeo(d.name).h1}
      lede={<>{d.colleges.length} colleges in {d.name}, and the job market their graduates enter. A career services or alumni staff member can claim their college’s page and set up a free workspace.</>}
    >
      <p className="mt-3 text-xs text-muted-foreground">Independent page. Not from or affiliated with {statePhrase(d.code)}.</p>
      <section aria-labelledby="market" className="mt-10">
        <h2 id="market" className={H2}>The {d.name} job market</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {d.labor && <Stat value={rateText(d.labor)} label={`unemployment, ${periodLabel(d.labor.period)}`} note="Source: BLS Local Area Unemployment Statistics, counties summed" />}
          <Stat value={d.colleges.length.toLocaleString()} label="colleges listed" note="Source: IPEDS and the College Scorecard, U.S. Department of Education" />
        </ul>
        {!isCollegeTerritory(d.code) && (
          <p className="mt-3 text-sm">
            <Link href={`/workforce-boards/${state}`} className={LINK}>{d.name} workforce boards</Link>
            {' · '}
            <Link href={`/places/${state}`} className={LINK}>{d.name} by county and city</Link>
          </p>
        )}
      </section>

      <section aria-labelledby="colleges" className="mt-12">
        <h2 id="colleges" className={H2}>Colleges in {d.name}</h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-white">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Colleges in {d.name}</caption>
            <thead className="border-b border-border text-xs tracking-wide text-muted-foreground uppercase">
              <tr><th scope="col" className="p-3">College</th><th scope="col" className="p-3">City</th><th scope="col" className="p-3">Type</th><th scope="col" className="p-3">Students</th><th scope="col" className="p-3"><span className="sr-only">Claim</span></th></tr>
            </thead>
            <tbody>
              {d.colleges.map((c) => (
                <tr key={c.unitid} className="border-b border-border last:border-0">
                  <td className="p-3 font-medium text-navy"><Link prefetch={false} href={collegePath(state, c.slug)} className={LINK}>{c.name}</Link></td>
                  <td className="p-3">{c.city ?? ''}</td>
                  <td className="p-3">{[c.control, c.level].filter(Boolean).join(' ')}</td>
                  <td className="p-3">{c.enrollment ? c.enrollment.toLocaleString('en-US') : ''}</td>
                  <td className="p-3">
                    {c.claimSlug && (
                      <TrackedLink href={`/prepared/${c.claimSlug}`} event="seo_claim_clicked" properties={{ page: 'higher_ed_state', audience: 'higher_ed', state: d.code, collegeId: c.unitid }} className={LINK} ariaLabel={`Claim the page for ${c.name}`}>
                        Claim page
                      </TrackedLink>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <LocalEventSection id="local-events" title={`College career fairs and employer events in ${d.name}`} intro="Career fairs and employer events at colleges, plus hiring and business events nearby." scope={{ state: d.code }} />


      <ConferenceSection id="conferences" title={`Higher education conferences in ${d.name}`} intro={`Conferences for college and university staff held in ${d.name}: admissions, student affairs, advancement, institutional leadership.`}
        source={`higher_ed_state:${d.code}`} load={() => higherEdConferencesIn(d.code, 24)} more={{ href: '/conferences', label: 'All conferences' }} />

      <p className="mt-10 max-w-3xl text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Sources:</span> college directory from IPEDS (U.S. Department of Education), 2-year and 4-year public, private non-profit and for-profit institutions;
        unemployment from the Bureau of Labor Statistics.{!isCollegeTerritory(d.code) && <> <Link href={`/unemployment-benefits/${stateSlug(d.code)}`} className={LINK}>{d.name} unemployment benefits</Link>.</>}
      </p>
          {layoffLinks.length > 0 && (
        <p className="mt-10 flex max-w-3xl flex-wrap gap-x-4 gap-y-1 text-sm">
          {layoffLinks.map((l) => <Link prefetch={false} key={l.href} href={l.href} className={LINK}>{l.label}</Link>)}
        </p>
      )}
    </SeoPage>
  )
}
