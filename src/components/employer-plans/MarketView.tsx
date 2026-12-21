import type { ReactNode } from 'react'
import { formatUsdK, PAY_VS_MARKET_LABEL } from '@/lib/pay/market-pay'
import { LEVEL_LABELS, type NewcomerItem } from '@/lib/newcomers/core'
import type { RoleGroupMarket, RolePay } from '@/lib/employer/pro-tools-types'
import { CopyWelcomeLink, TrackedLink } from './ProTools'

// Employer view › Pay and new hires (Hiring Pro): each role against posted pay, who else is hiring those roles in the state, and the
// organization's published newcomer incentives to hand a new hire who is moving here. Data from pro-tools-server.ts (payAndMarket,
// newHireIncentives); rendered here so the portal screen and its dev preview are the same.

const usd = (n: number | null) => (n ? formatUsdK(n) : null)

export function MarketView(props: { slug: string; orgName: string; welcomeUrl: string; roles: RolePay[]; markets: RoleGroupMarket[]; incentives: NewcomerItem[]; preview?: ReactNode }) {
  const slug = props.slug
  const welcome = props.welcomeUrl
  return (
    <div className="space-y-8">
      {props.preview}

      <section aria-labelledby="pay" className="space-y-3">
        <h2 id="pay" className="text-base font-semibold">
          Your roles against posted pay
        </h2>
        {props.roles.length === 0 ? (
          <p className="text-sm text-muted-foreground">Post a job under Jobs you post to see its pay against the market.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Role</th>
                  <th className="px-3 py-2 font-medium">You post</th>
                  <th className="px-3 py-2 font-medium">Market (middle half)</th>
                  <th className="px-3 py-2 font-medium">Compared</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {props.roles.map((r) => (
                  <tr key={r.postingId}>
                    <td className="px-3 py-2">
                      <p className="font-medium">{r.title}</p>
                      <p className="text-xs text-muted-foreground">{[r.fn, r.groupLabel, r.state].filter(Boolean).join(' · ') || 'Kind of role not clear from the title'}</p>
                    </td>
                    <td className="px-3 py-2">{r.posted ? [usd(r.posted.low), usd(r.posted.high)].filter(Boolean).join('–') : <span className="text-muted-foreground">No pay posted</span>}</td>
                    <td className="px-3 py-2">
                      {r.market ? (
                        <>
                          {formatUsdK(r.market.p25)}–{formatUsdK(r.market.p75)}
                          <span className="block text-xs text-muted-foreground">
                            median {formatUsdK(r.market.p50)}, {r.market.geo === 'US' ? 'national' : r.market.geo}
                            {r.market.sample ? `, ${r.market.sample.toLocaleString()} postings` : ''}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not enough postings to compare</span>
                      )}
                    </td>
                    <td className="px-3 py-2">{r.verdict ? PAY_VS_MARKET_LABEL[r.verdict] : <span className="text-muted-foreground">Post a pay range to compare</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Market pay is the posted pay of open roles in the same field and level, in your state when it has enough postings, otherwise nationally.</p>
      </section>

      {props.markets.length > 0 && (
        <section aria-labelledby="competitors" className="space-y-3">
          <h2 id="competitors" className="text-base font-semibold">
            Who else is hiring your roles
          </h2>
          <div className="grid gap-3 md:grid-cols-3">
            {props.markets.map((m) => (
              <div key={`${m.fn}-${m.group}-${m.state}`} className="space-y-2 rounded-lg border border-border bg-card p-4">
                <p className="font-medium">
                  {m.fn}
                  {m.groupLabel ? `, ${m.groupLabel.toLowerCase()}` : ''} in {m.state}
                </p>
                {m.competitors.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No other company has these roles open right now.</p>
                ) : (
                  <ul className="space-y-1 text-sm">
                    {m.competitors.map((x) => (
                      <li key={x.companyName} className="flex justify-between gap-2">
                        <span>{x.companyName}</span>
                        <span className="text-muted-foreground">
                          {x.open} open{x.payMid ? ` · ${formatUsdK(x.payMid)}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Open roles on company job sites, counted daily. Pay is the median posted pay, where posted.</p>
        </section>
      )}

      <section aria-labelledby="new-hires" className="space-y-3">
        <h2 id="new-hires" className="text-base font-semibold">
          Help for new hires moving here
        </h2>
        {props.incentives.length === 0 ? (
          <p className="text-sm text-muted-foreground">{props.orgName} hasn’t published newcomer incentives yet. When it does, they’re listed here to hand a new hire who is moving.</p>
        ) : (
          <>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Incentives {props.orgName} publishes for people moving here. Send a new hire the welcome page with your offer; each item says who qualifies, and its own page has the rules.
            </p>
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {props.incentives.map((i) => (
                <li key={i.id} className="px-4 py-3 text-sm">
                  <p className="font-medium">
                    {i.url ? (
                      <TrackedLink href={i.url} event="employer_incentive_opened" params={{ slug, incentiveId: i.id, level: i.level }}>
                        {i.title}
                      </TrackedLink>
                    ) : (
                      i.title
                    )}
                    {i.amount ? <span className="font-normal text-muted-foreground"> · {i.amount}</span> : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {LEVEL_LABELS[i.level]}
                    {i.whoQualifies ? ` · ${i.whoQualifies}` : ''}
                  </p>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3">
              <CopyWelcomeLink slug={slug} url={welcome} />
              <TrackedLink href={welcome} event="employer_newcomer_page_opened" params={{ slug }} className="text-sm text-primary hover:underline">
                See the welcome page
              </TrackedLink>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
