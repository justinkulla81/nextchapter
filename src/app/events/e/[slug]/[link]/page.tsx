import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { SeoPage, H2, LINK } from '@/components/seo/SeoPage'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { EventPageViewed } from '@/components/events/EventPageViewed'
import { prisma } from '@/lib/prisma'
import { readCampaignLinks } from '@/lib/workforce/edo-reports'
import { familyLabel } from '@/lib/campaigns/campaign-links'
import { homeMetro } from '@/lib/places/home-metro'
import { cityJobs, payText } from '@/lib/places/city-jobs'
import { COMPARE_PAIRS, COMPARE_PATH } from '@/lib/places/compare-cities'
import { titleMeta } from '@/lib/seo/title'
import { homeJobsPath } from '@/lib/regions/regions'

// An organization's event page (/events/e/<slug>/<link>): a campaign link made for an event (Workforce Hub › Reports › Campaign report,
// "Event page"). Its QR code opens /i/<slug>/c/<link>, which counts the visit and credits the sign-up, and lands here: "Thanks for
// coming", then live jobs in the organization's city that fit the event's field, and the page's one registration ask. Rendered per
// request and kept by the CDN ten minutes (next.config.ts): one Institution row (by its unique slug) and the shared job list (city-jobs.ts).

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string; link: string }> }

const longDay = (iso: string) => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`))

const loadEvent = cache(async (slug: string, key: string) => {
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !/^[a-z0-9-]{1,40}$/.test(key)) return null
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { id: true, name: true, programBrandName: true, enabledFeatures: true } }).catch(() => null)
  if (!inst) return null
  const link = readCampaignLinks(inst.enabledFeatures).find((l) => l.key === key)
  if (!link?.event) return null
  return { institutionId: inst.id, orgName: inst.programBrandName ?? inst.name, link, event: link.event, home: await homeMetro(inst.enabledFeatures) }
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, link } = await params
  const e = await loadEvent(slug, link)
  if (!e) return {}
  return { title: titleMeta(`${e.link.label}: jobs${e.home ? ` in ${e.home.city}` : ''}`) }
}

export default async function EventPage({ params }: Props) {
  const { slug, link } = await params
  const e = await loadEvent(slug, link)
  if (!e) notFound()
  const field = familyLabel(e.link.family)
  const where = e.home ? `in ${e.home.city}` : 'near you'
  let jobs = e.home ? await cityJobs(e.home.state, e.home.city, e.link.family ?? null, 12) : []
  const fieldMatched = !!field && jobs.length > 0
  if (e.home && field && jobs.length === 0) jobs = await cityJobs(e.home.state, e.home.city, null, 12)
  const path = `/events/e/${slug}/${link}`
  const trail = [{ name: 'Events', path: '/events' }, { name: e.link.label, path }]

  return (
    <SeoPage
      trail={trail}
      h1={`Thanks for coming to ${e.link.label}`}
      lede={<>{longDay(e.event.date)}, {e.event.place}. {e.orgName} invited you. Here are jobs {where}{field ? <> that fit {field.toLowerCase()}</> : null}, open now.</>}
    >
      <EventPageViewed institutionId={e.institutionId} campaignLink={e.link.key} family={e.link.family ?? null} />
      {jobs.length > 0 ? (
        <section aria-labelledby="jobs">
          <h2 id="jobs" className={H2}>{fieldMatched && field ? `${field} jobs ${where}` : `Jobs ${where}`}</h2>
          {field && !fieldMatched && <p className="mt-2 text-sm text-muted-foreground">No {field.toLowerCase()} jobs are open {where} today, so these are the newest of all.</p>}
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-white text-sm">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
                <Link prefetch={false} href={`/jobs/${j.id}`} className={LINK}>{j.title}</Link>
                <span className="text-muted-foreground">{[j.company, payText(j)].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
          {e.home && (
            <p className="mt-3 text-sm">
              <TrackedLink href={homeJobsPath(e.home)} event="event_page_jobs_search_clicked" properties={{ institutionId: e.institutionId, campaignLink: e.link.key }} className={LINK}>
                Search all jobs in {e.home.city}
              </TrackedLink>
            </p>
          )}
        </section>
      ) : (
        <p className="mt-4 text-sm">The job list is being refreshed. Check back in a few minutes.</p>
      )}
      {e.home && COMPARE_PAIRS.some(([a]) => a === e.home!.cbsa) && (
        <section aria-labelledby="living">
          <h2 id="living" className={H2}>What living in {e.home.city} costs</h2>
          <p className="mt-2 max-w-3xl text-sm">
            <Link prefetch={false} href={COMPARE_PATH} className={LINK}>Compare {e.home.city} with your city</Link> on cost of living, pay left after housing, open jobs and commutes.
          </p>
        </section>
      )}
    </SeoPage>
  )
}
