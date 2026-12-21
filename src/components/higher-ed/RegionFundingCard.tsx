// "Funding for your region" (owner, 2026-12-21): at the top of the Workforce Hub's funding area, up to six open grants this
// kind of organization could apply for or partner on, in its state or nationwide, soonest close first, each with its source.

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { regionFunding } from '@/lib/workforce/region-funding'
import { STATE_NAMES } from '@/lib/workforce/places'
import { FundingOpportunityLink } from './FundingOpportunityLink'

const day = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : null)
const money = (n: number | null) => (n ? `up to ${n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : `$${Math.round(n / 1000).toLocaleString('en-US')}k`}` : null)

export async function RegionFundingCard({ ctx }: { ctx: WorkspaceContext }) {
  const inst = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { orgType: true, profile: true, enabledFeatures: true } })
  if (!inst) return null
  const { state, rows } = await regionFunding(inst)
  const where = state ? STATE_NAMES[state] ?? state : null
  return (
    <section aria-labelledby="region-funding" className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h2 id="region-funding" className="text-base font-semibold">Funding for your region</h2>
        <p className="text-sm text-muted-foreground">
          Open grants an organization like yours can apply for or partner on{where ? `, in ${where} or nationwide` : ', nationwide (set your region in Admin to add state grants)'}. Checked daily.
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No open grants match right now. New ones show here the day they are posted.</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((o) => (
            <li key={o.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
              <span className="min-w-0">
                <FundingOpportunityLink href={o.url} opportunityId={o.id} source={o.source} institutionId={ctx.institution.id}>
                  {o.title}
                </FundingOpportunityLink>
                <span className="block text-xs text-muted-foreground">{[o.agency, money(o.awardCeiling), o.eligibility === 'VIA_PARTNER' ? 'as a partner' : null].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{day(o.closesAt) ? `Closes ${day(o.closesAt)}` : 'No close date given'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
