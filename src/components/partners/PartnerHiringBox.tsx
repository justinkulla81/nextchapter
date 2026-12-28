import type { PartnerBox } from '@/lib/regions/partner-benefits'
import { PartnerLink } from './PartnerLink'

// "<Region> is hiring for these roles" (partner benefit 1): a small labelled box on a public layoff page in a market a region partner
// recruits from. A content link to the partner's board, not a registration ask (the page's NextStepBox stays its one ask). Every
// figure is the board's own count on the day the figure was built.

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function PartnerHiringBox({ box, page, preview = false, className = 'mt-12' }: { box: PartnerBox; page: string; preview?: boolean; className?: string }) {
  const why = box.matched && box.sectorLabel
    ? `Roles that fit people leaving ${box.sectorLabel.toLowerCase()} jobs in ${box.marketName}, from the jobs that industry employs most and the ones closest to them.`
    : `The roles ${box.regionName} employers post most.`
  return (
    <aside aria-labelledby="partner-hiring" className={`${className} rounded-xl border border-border bg-white p-6`}>
      <p className="text-xs font-medium text-muted-foreground">From {box.orgName}, a NextChapter partner</p>
      <h2 id="partner-hiring" className="mt-1 text-xl font-semibold tracking-tight text-navy">{box.regionName} is hiring for these roles</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{why}</p>
      <ul className="mt-4 divide-y divide-border text-sm">
        {box.roles.map((r) => (
          <li key={r.soc} className="flex items-baseline justify-between gap-4 py-2">
            <span className="font-medium text-foreground">{r.title}</span>
            <span className="tabular-nums text-muted-foreground">{r.open.toLocaleString('en-US')} open jobs</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm">
        <PartnerLink
          href={box.href}
          event="partner_hiring_box_clicked"
          props={{ partnerOrgId: box.orgId, region: box.regionSlug, market: box.market, page }}
          preview={preview}
          className="text-brand underline underline-offset-4"
        >
          See all {box.total.toLocaleString('en-US')} jobs on the {box.regionName} job board, with pay in {box.marketName} prices
        </PartnerLink>
      </p>
      <p className="mt-2 text-xs text-muted-foreground">Open jobs on {box.orgName}’s board on {day(box.builtAt)}.</p>
    </aside>
  )
}
