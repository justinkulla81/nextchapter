// Workforce Hub › Reports › Partner benefits: what a region partner on the Complete package gets (src/lib/regions/partner-benefits.ts),
// in one place. The monthly jobs report under its name (the primary action: download the latest), the "<Region> is hiring" box on
// public layoff pages in its recruiting markets with the clicks it got by market and month, and the comparison pages that credit it.
// A demo organization sees all three as a preview made from its region board's real jobs; nothing of the demo is ever public.

import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { PLAN_CONTACT_EMAIL } from '@/lib/plans/entitlements'
import { comparePath, metroCity, metroSlug } from '@/lib/places/compare-cities'
import { metroByCbsa } from '@/lib/places/compare-cities-data'
import { clickTable, lastMonths, partnerBenefitsOn, partnerBenefitsPreview, type ClickRow, type PartnerBox, type PartnerEntry, type PartnerMarket } from '@/lib/regions/partner-benefits'
import { loadPartnerBenefits, partnerClicks, partnerReportMonths, previewPartnerBox } from '@/lib/regions/partner-benefits-server'
import { editionLabel, editionMonth } from '@/lib/regions/partner-report'
import { regionForOrg } from '@/lib/regions/region-org'
import { PartnerHiringBox } from './PartnerHiringBox'
import { PartnerReportLink } from './PartnerReportLink'
import { HIRING_BOX_IMPRESSIONS_MIN, gate, hiringBoxEnough, type Gate } from '@/lib/regions/portal-thresholds'
import { EnoughDataNote } from '@/components/workforce/EnoughData'

const SECTION = 'space-y-3 rounded-lg border border-border bg-card p-5'

export async function PartnerBenefitsPanel({ ctx }: { ctx: WorkspaceContext }) {
  const org = await prisma.institution.findUniqueOrThrow({
    where: { id: ctx.institution.id },
    select: { id: true, slug: true, name: true, plan: true, isDemo: true, orgType: true, logoUrl: true, enabledFeatures: true },
  })
  const on = partnerBenefitsOn(org)
  const preview = !on && partnerBenefitsPreview(org)
  const region = regionForOrg(org.enabledFeatures)
  const slug = org.slug

  if (!on && !preview) {
    return (
      <section className={SECTION}>
        <h2 className="text-xl font-semibold">Partner benefits</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Part of the Complete package: a monthly jobs report for your region under your name, a “{region?.name ?? 'Your region'} is hiring” box on our public
          layoff pages in the markets you recruit from, and a public comparison page for each of those markets that credits you and links to your board.
          Ask us to switch it on at {PLAN_CONTACT_EMAIL}.
        </p>
      </section>
    )
  }
  if (!region) {
    return (
      <section className={SECTION}>
        <h2 className="text-xl font-semibold">Partner benefits</h2>
        <p className="text-sm text-muted-foreground">Set your region first (Admin › Region): every benefit is built from your region board’s jobs.</p>
      </section>
    )
  }

  const fig = on ? await loadPartnerBenefits() : null
  const stored = fig?.partners.find((p) => p.orgId === org.id) ?? null
  // The box's clicks are reported from HIRING_BOX_IMPRESSIONS_MIN impressions a month (portal-thresholds.ts). Impressions are not
  // counted yet (the box is on CDN-cached public pages), so a real organization's clicks stay unread and unshown; a demo shows them.
  const clicksGate = gate(hiringBoxEnough(null), org.isDemo)
  const [months, clicks, shown] = await Promise.all([
    on ? partnerReportMonths(org.id) : Promise.resolve([]),
    on && clicksGate !== 'hide' ? partnerClicks(org.id) : Promise.resolve([]),
    previewPartnerBox({ ...org, orgType: String(org.orgType) }, region, stored),
  ])
  const pairs = await Promise.all(
    shown.entry.markets.map(async (c) => {
      const [a, b] = await Promise.all([region.homeCbsa ? metroByCbsa(region.homeCbsa) : null, metroByCbsa(c)])
      return a && b ? { cbsa: c, label: `${metroCity(a.name).city} vs ${metroCity(b.name).city}`, path: comparePath(metroSlug(a.name), metroSlug(b.name)) } : null
    }),
  )
  return (
    <PartnerBenefitsView
      org={{ id: org.id, slug, name: org.name }} regionName={region.name} preview={preview} on={on} months={months} clicks={clicks} shown={shown} clicksGate={clicksGate}
      pairs={pairs.filter((p): p is NonNullable<typeof p> => !!p)} now={new Date()}
    />
  )
}

/** The panel itself, from loaded figures (the dev preview renders it with sample figures). */
export function PartnerBenefitsView({ org, regionName, preview, on, months, clicks, shown, pairs, now, clicksGate = 'show' }: {
  org: { id: string; slug: string; name: string }
  regionName: string
  preview: boolean
  on: boolean
  months: string[]
  clicks: ClickRow[]
  shown: { entry: PartnerEntry; box: PartnerBox | null; markets: Record<string, PartnerMarket> }
  pairs: { cbsa: string; label: string; path: string }[]
  now: Date
  /** Whether the box's clicks are reported yet (portal-thresholds.ts). */
  clicksGate?: Gate
}) {
  const region = { name: regionName }
  const recent = lastMonths(now, 6)
  const table = clickTable(clicks, (c) => shown.markets[c]?.short ?? c)
  const latest = on ? months[0] ?? null : editionMonth(now)
  const reportHref = (m: string) => `/i/${org.slug}/export/partner-report?month=${m}`

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Partner benefits</h2>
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
