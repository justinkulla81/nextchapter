import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getCurrentUser } from '@/lib/supabase/get-current-user'
import { AREA_COSTS_SOURCE, metroOptions } from '@/lib/market/area-costs'
import { orgKindOf } from '@/lib/higher-ed/workspaces'
import { listNewcomerItems } from '@/lib/newcomers/store'
import { publishedView } from '@/lib/newcomers/core'
import { placeFiguresReader } from '@/lib/newcomers/place-figures'
import { homeMetro } from '@/lib/places/home-metro'
import { cityJobs, payText } from '@/lib/places/city-jobs'
import { familyLabel, isFamily } from '@/lib/campaigns/campaign-links'
import { homeJobsPath } from '@/lib/regions/regions'
import { comeHomeFor, orgNameOf, regionNameOf } from '@/lib/alumni/come-home-server'
import { ComeHomeView } from '@/components/alumni/ComeHomeView'
import { ComeHomeSignUpBox } from '@/components/alumni/ComeHomeClient'
import { comeHomeSignUpAction } from './actions'

// "Come home to <region>" (src/lib/alumni/come-home.ts): where a college's Come home link lands (/i/<org>/c/<key> counts the visit
// and remembers the link, then sends the visitor here with ?c=<key>). Jobs in the alum's field (?field=<SOC group>), pay after
// housing next to where they live now (?from=<CBSA>), the organization's published help for newcomers, and the one ask.
//
// Data use per view: one Institution row and one EcosystemPartner row by id; the city's jobs from the shared six-hour job list
// (city-jobs.ts: 10 narrow rows, ~150 B each, per city and field); at most 200 narrow NewcomerResource rows (~80 KB); metro figures
// from the hour-long shared memo. ~0.1 MB a view; a few hundred views a day is under 0.05 GB a day.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function ComeHomePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ c?: string; from?: string; field?: string }> }) {
  const { slug } = await params
  const sp = await searchParams
  const found = await comeHomeFor(slug, sp.c)
  if (!found || orgKindOf(found.org.orgType) !== 'workforce') notFound()
  const { org, link, college } = found
  const soc = isFamily(sp.field) ? sp.field : isFamily(link?.family) ? link!.family! : null
  const fromCbsa = sp.from && /^\d{5}$/.test(sp.from) ? sp.from : null
  const [home, figures, { items }, user] = await Promise.all([
    homeMetro(org.enabledFeatures),
    placeFiguresReader(),
    listNewcomerItems(org.id, { activeOnly: true }).catch(() => ({ items: [], ready: false })),
    getCurrentUser().catch(() => null),
  ])
  let jobs = home ? await cityJobs(home.state, home.city, soc, 10) : []
  const fieldMatched = !soc || jobs.length > 0
  if (home && soc && !jobs.length) jobs = await cityJobs(home.state, home.city, null, 10)
  const region = regionNameOf(org)
  const name = orgNameOf(org)
  const incentives = publishedView(items).incentives.flatMap((g) => g.items).slice(0, 4)
  const meta = (user?.user_metadata ?? {}) as { first_name?: string; last_name?: string; full_name?: string }
  const [first, ...rest] = (meta.full_name ?? '').split(' ')
  return (
    <ComeHomeView
      org={{ id: org.id, slug: org.slug, name, logoUrl: org.logoUrl, accentColor: org.accentColor }}
      college={college}
      partnerId={link?.partnerId ?? null}
      campaignLink={link?.key ?? null}
      region={region}
      city={home?.city ?? null}
      field={soc ? { soc, label: familyLabel(soc)! } : null}
      fieldMatched={fieldMatched}
      jobs={jobs.map((j) => ({ id: j.id, title: j.title, company: j.company, pay: payText(j) }))}
      jobsHref={home ? homeJobsPath(home) : null}
      here={figures(home?.cbsa ?? null)}
      from={fromCbsa && fromCbsa !== home?.cbsa ? figures(fromCbsa) : null}
      fromCbsa={fromCbsa}
      options={metroOptions().filter((m) => m.code !== home?.cbsa)}
      sources={`${AREA_COSTS_SOURCE}; BLS Occupational Employment and Wage Statistics (white-collar pay)`}
      incentives={incentives}
      ask={
        <ComeHomeSignUpBox
          headline={college ? `${college} alumni: start your move home` : `Start your move to ${region}`}
          sentence={`A free NextChapter account from ${name}: jobs ${home ? `in ${home.city}` : 'here'} that fit you, a weekly email with new ones, and the help on offer when you move.`}
          action={comeHomeSignUpAction.bind(null, slug, link?.key ?? '')}
          orgId={org.id}
          campaignLink={link?.key ?? null}
          partnerId={link?.partnerId ?? null}
          signedIn={user ? { firstName: meta.first_name ?? (first || null), lastName: meta.last_name ?? (rest.join(' ') || null), email: user.email ?? null } : null}
        />
      }
    />
  )
}
