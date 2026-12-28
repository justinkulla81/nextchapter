import type { PartnerEntry } from '@/lib/regions/partner-benefits'
import { PartnerLink } from './PartnerLink'

// The credit on a "<Region> vs <Market>" page a region partner gets (partner benefit 3): the jobs most in demand on its board and a
// content link to it, with pay shown in the market's prices. Not a registration ask: the page's NextStepBox stays its one ask.

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function PartnerCompareCredit({ partner, market, marketName, page, builtAt, preview = false }: {
  partner: Pick<PartnerEntry, 'orgId' | 'orgName' | 'regionSlug' | 'regionName' | 'total' | 'top'>
  market: string
  marketName: string
  page: string
  builtAt: string
  preview?: boolean
}) {
  return (
    <section aria-labelledby="partner-demand" className="rounded-xl border border-border bg-white p-6">
      <p className="text-xs font-medium text-muted-foreground">From {partner.orgName}, a NextChapter partner</p>
      <h2 id="partner-demand" className="mt-1 text-xl font-semibold tracking-tight text-navy">Jobs in demand in {partner.regionName}</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">The roles {partner.regionName} employers post most on {partner.orgName}’s job board, white-collar first.</p>
      {partner.top.length > 0 && (
        <ul className="mt-4 divide-y divide-border text-sm">
          {partner.top.map((r) => (
            <li key={r.soc} className="flex items-baseline justify-between gap-4 py-2">
              <span className="font-medium text-foreground">{r.title}</span>
              <span className="tabular-nums text-muted-foreground">{r.open.toLocaleString('en-US')} open jobs</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-sm">
        <PartnerLink
          href={`/jobs/region/${partner.regionSlug}?from=${market}`}
          event="comparison_partner_link_clicked"
          props={{ partnerOrgId: partner.orgId, region: partner.regionSlug, market, page }}
          preview={preview}
          className="text-brand underline underline-offset-4"
        >
          See all {partner.total.toLocaleString('en-US')} jobs on the {partner.regionName} job board, with pay in {marketName} prices
        </PartnerLink>
      </p>
      <p className="mt-2 text-xs text-muted-foreground">Open jobs on {partner.orgName}’s board on {day(builtAt)}.</p>
    </section>
  )
}
