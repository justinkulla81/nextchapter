// Workforce Hub › Reports, for a chamber or economic development organization (src/lib/regions/partner-benefits.ts), two panels:
// - "Recruiting where the layoffs are" (Essentials, owner 2026-12-21): the "<Region> is hiring" box on our public layoff pages in its
//   recruiting markets, and the clicks it got by market and month.
// - "Monthly jobs report" (Complete): the jobs report under its name (the primary action: download the latest) and the comparison
//   pages that credit it.
// A demo organization sees both as a preview made from its region board's real jobs; nothing of the demo is ever public.

import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { PLAN_CONTACT_EMAIL } from '@/lib/plans/entitlements'
import { comparePath, metroCity, metroSlug } from '@/lib/places/compare-cities'
import { metroByCbsa } from '@/lib/places/compare-cities-data'
import { isRegionalProgramOrg } from '@/lib/regions/program-org-types'
import { clickTable, lastMonths, partnerBenefitsOn, partnerBenefitsPreview, recruitLayoffsOn, type ClickRow, type PartnerBox, type PartnerEntry, type PartnerMarket } from '@/lib/regions/partner-benefits'
import { loadPartnerBenefits, partnerClicks, partnerMarkets, partnerReportMonths, previewPartnerBox } from '@/lib/regions/partner-benefits-server'
import { editionLabel, editionMonth } from '@/lib/regions/partner-report'
import { regionForOrg } from '@/lib/regions/region-org'
import { PartnerHiringBox } from './PartnerHiringBox'
import { PartnerReportLink } from './PartnerReportLink'
import { HIRING_BOX_IMPRESSIONS_MIN, gate, hiringBoxEnough, type Gate } from '@/lib/regions/portal-thresholds'
import { EnoughDataNote } from '@/components/workforce/EnoughData'

const SECTION = 'space-y-3 rounded-lg border border-border bg-card p-5'
const ORG_SELECT = { id: true, slug: true, name: true, plan: true, isDemo: true, orgType: true, logoUrl: true, enabledFeatures: true } as const

const NoRegion = ({ title }: { title: string }) => (
  <section className={SECTION}>
    <h2 className="text-xl font-semibold">{title}</h2>
    <p className="text-sm text-muted-foreground">Set your region first (Admin › Region): it is built from your region board’s jobs.</p>
  </section>
)

export const RECRUITING_TITLE = 'Recruiting where the layoffs are'

/** Reports › Recruiting where the layoffs are (Essentials): live for a real paying organization, a preview otherwise. */
export async function RecruitingLayoffsPanel({ ctx }: { ctx: WorkspaceContext }) {
  const org = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: ORG_SELECT })
  const on = recruitLayoffsOn(org)
  const preview = !on && isRegionalProgramOrg(org.orgType)
  const region = regionForOrg(org.enabledFeatures)
  if (!on && !preview) return null
  if (!region) return <NoRegion title={RECRUITING_TITLE} />
  const fig = on ? await loadPartnerBenefits() : null
  const stored = fig?.partners.find((p) => p.orgId === org.id) ?? null
  // The box's clicks are reported from HIRING_BOX_IMPRESSIONS_MIN impressions a month (portal-thresholds.ts). Impressions are not
  // counted yet (the box is on CDN-cached public pages), so a real organization's clicks stay unread and unshown; a demo shows them.
  const clicksGate = gate(hiringBoxEnough(null), org.isDemo)
  const [clicks, shown] = await Promise.all([
    on && clicksGate !== 'hide' ? partnerClicks(org.id) : Promise.resolve([]),
    previewPartnerBox({ ...org, orgType: String(org.orgType) }, region, stored),
  ])
  return <RecruitingLayoffsView org={{ id: org.id, name: org.name }} regionName={region.name} preview={preview} clicks={clicks} shown={shown} clicksGate={clicksGate} now={new Date()} />
}

/** The panel itself, from loaded figures (the dev preview renders it with sample figures). */
export function RecruitingLayoffsView({ org, regionName, preview, clicks, shown, now, clicksGate = 'show' }: {
  org: { id: string; name: string }
  regionName: string
  preview: boolean
  clicks: ClickRow[]
  shown: { entry: PartnerEntry; box: PartnerBox | null; markets: Record<string, PartnerMarket> }
  now: Date
  /** Whether the box's clicks are reported yet (portal-thresholds.ts). */
  clicksGate?: Gate
}) {
  const region = { name: regionName }
  const recent = lastMonths(now, 6)
  const table = clickTable(clicks, (c) => shown.markets[c]?.short ?? c)
  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-xl font-semibold">{RECRUITING_TITLE}</h2>
        <p className="text-sm text-muted-foreground">
          {org.name} · {region.name}
          {preview && ' · Preview: built from your board’s real jobs today, never shown on a public page'}
        </p>
        <p className="mt-2 max-w-3xl text-sm">
          When employers in the cities you recruit from lay people off, our public layoff pages there show {region.name}’s open jobs that fit them, with a link to your board.
          Included with your board.
        </p>
      </header>

      <section aria-labelledby="pb-box" className={SECTION}>
        <h3 id="pb-box" className="text-base font-semibold">“{region.name} is hiring” on layoff pages in your markets</h3>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Shown on our public layoff pages for {shown.entry.markets.map((c) => shown.markets[c]?.short).filter(Boolean).join(', ') || 'your markets'}: the state pages and each employer’s page
          with a notice there. The roles fit the laid-off industry when we know it. When several partners recruit from one market, each page shows one of them, shared evenly.
        </p>
        {shown.box ? (
          <PartnerHiringBox box={shown.box} page="/preview" preview className="mt-2" />
        ) : (
          <p className="text-sm text-muted-foreground">Not enough coded jobs on your board yet to name two roles. The box appears once there are.</p>
        )}
        {clicksGate === 'hide' ? (
          <p className="pt-2 text-sm text-muted-foreground">How many people see the box and click through to your board shows here once it reaches {HIRING_BOX_IMPRESSIONS_MIN} impressions in a month.</p>
        ) : (
        <>
        <h4 className="pt-2 text-sm font-semibold">Clicks to your board, by market</h4>
        {clicksGate === 'demo' && <EnoughDataNote />}
        {table.length ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2">Market</th>
                  {recent.map((m) => <th key={m} scope="col" className="px-3 py-2 tabular-nums">{editionLabel(m).replace(/ 20(\d\d)$/, " ’$1")}</th>)}
                </tr>
              </thead>
              <tbody>
                {table.map((r) => (
                  <tr key={r.market} className="border-t border-border">
                    <th scope="row" className="px-3 py-2 font-medium">{r.name}</th>
                    {recent.map((m) => {
                      const c = r.byMonth[m]
                      return <td key={m} className="px-3 py-2 tabular-nums">{c ? `${c.box + c.compare}` : '0'}{c && c.compare > 0 ? <span className="block text-xs text-muted-foreground">{c.compare} from comparison pages</span> : null}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{preview ? 'Clicks are counted once the box is live on public pages.' : 'No clicks yet. Counts show here the day after the first one.'}</p>
        )}
        </>
        )}
      </section>
    </div>
  )
}

// ── Monthly jobs report (Complete) ───────────────────────────────────

/** Reports › Monthly jobs report (Complete): the jobs report under the organization's name and the comparison pages that credit it. */
export async function PartnerBenefitsPanel({ ctx }: { ctx: WorkspaceContext }) {
  const org = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: ORG_SELECT })
  const on = partnerBenefitsOn(org)
  const preview = !on && partnerBenefitsPreview(org)
  const region = regionForOrg(org.enabledFeatures)

  if (!on && !preview) {
    return (
      <section className={SECTION}>
        <h2 className="text-xl font-semibold">Monthly jobs report</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Part of the Complete package: a monthly jobs report for your region under your name, and a public comparison page for each market you recruit from that
          credits you and links to your board. Ask us to switch it on at {PLAN_CONTACT_EMAIL}.
        </p>
      </section>
    )
  }
  if (!region) return <NoRegion title="Monthly jobs report" />

  const months = on ? await partnerReportMonths(org.id) : []
  const pairs = await Promise.all(
    partnerMarkets(org, region).map(async (c) => {
      const [a, b] = await Promise.all([region.homeCbsa ? metroByCbsa(region.homeCbsa) : null, metroByCbsa(c)])
      return a && b ? { cbsa: c, label: `${metroCity(a.name).city} vs ${metroCity(b.name).city}`, path: comparePath(metroSlug(a.name), metroSlug(b.name)) } : null
    }),
  )
  return (
    <PartnerBenefitsView
      org={{ id: org.id, slug: org.slug, name: org.name }} regionName={region.name} preview={preview} on={on} months={months}
      pairs={pairs.filter((p): p is NonNullable<typeof p> => !!p)} now={new Date()}
    />
  )
}

/** The panel itself, from loaded figures (the dev preview renders it with sample figures). */
export function PartnerBenefitsView({ org, regionName, preview, on, months, pairs, now }: {
  org: { id: string; slug: string; name: string }
  regionName: string
  preview: boolean
  on: boolean
  months: string[]
  pairs: { cbsa: string; label: string; path: string }[]
  now: Date
}) {
  const region = { name: regionName }
  const latest = on ? months[0] ?? null : editionMonth(now)
  const reportHref = (m: string) => `/i/${org.slug}/export/partner-report?month=${m}`

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Monthly jobs report</h2>
          <p className="text-sm text-muted-foreground">
            {org.name} · {region.name}
            {preview && ' · Preview: built from your board’s real jobs today, never shown on a public page'}
          </p>
        </div>
        {latest ? (
          <PartnerReportLink href={reportHref(latest)} institutionId={org.id} month={latest} primary>
            Download the {editionLabel(latest)} jobs report (PDF){preview ? ', preview' : ''}
          </PartnerReportLink>
        ) : (
          <p className="text-sm text-muted-foreground">Your first report is built in the first days of next month.</p>
        )}
      </header>

      <section aria-labelledby="pb-report" className={SECTION}>
        <h3 id="pb-report" className="text-base font-semibold">Monthly jobs report, under your name</h3>
        <p className="max-w-3xl text-sm text-muted-foreground">
          White-collar jobs on your board by level and occupation, the employers hiring most, posted pay, layoffs in your counties and how {region.name} compares with
          the markets you recruit from. Every figure has its source and date. A new edition is built in the first days of each month and posted to What’s happening.
        </p>
        {on && months.length > 1 && (
          <ul className="flex flex-wrap gap-2">
            {months.slice(1, 12).map((m) => (
              <li key={m}><PartnerReportLink href={reportHref(m)} institutionId={org.id} month={m}>{editionLabel(m)}</PartnerReportLink></li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="pb-compare" className={SECTION}>
        <h3 id="pb-compare" className="text-base font-semibold">Comparison pages for each of your markets</h3>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Public pages that set {region.name} against each market on pay after housing, cost of living, open jobs and layoffs. {preview ? 'With the Complete package each' : 'Each'} carries
          “From {org.name}, a NextChapter partner”, your board’s most-posted roles and a link to your board. A market you add gets its page the next day.
        </p>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {pairs.map((p) => (
            <li key={p.cbsa}><Link prefetch={false} className="text-brand underline underline-offset-4" href={p.path}>{p.label}</Link></li>
          ))}
        </ul>
      </section>
    </div>
  )
}
