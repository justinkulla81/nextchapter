import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import type { FitBreakdown } from '@/components/admin/FitScoreBadge'

/** A chamber's lead score and its parts, on its CRM organization page (reference data). Nothing renders for other organizations. */

type Row = {
  name: string; leadScore: number | null; leadBreakdown: FitBreakdown; regionName: string | null; relation: string | null
  relatedEdoName: string | null; revenue: number | null; ein: string | null; leaderName: string | null; leaderTitle: string | null
  contactOutcome: string | null; scope: string
}

const RELATION: Record<string, string> = {
  COMBINED: 'One organization: chamber and economic development',
  LINKED: 'Economic development org in the same area',
  STANDALONE: 'No economic development org in its area',
}

export async function CrmChamberProfile({ orgId }: { orgId: string }) {
  const [c] = await prisma.$queryRaw<Row[]>`
    select name, "leadScore", "leadBreakdown", "regionName", relation, "relatedEdoName", revenue, ein, "leaderName", "leaderTitle", "contactOutcome", scope
    from "ChamberProspect" where "crmOrganizationId" = ${orgId} order by "leadScore" desc nulls last limit 1`.catch(() => [])
  if (!c) return null
  const parts = c.leadBreakdown?.parts ?? []
  return (
    <section aria-label="Chamber lead score" className="rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Chamber lead score: {c.leadScore != null ? Math.round(c.leadScore) : 'not scored yet'}</h3>
        <Link href="/support/admin/crm/chambers" className="text-xs underline">All chambers</Link>
      </div>
      <dl className="mt-2 grid gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-muted-foreground">Area</dt><dd>{c.regionName ?? 'Unknown'}{c.scope === 'STATE' ? ' (statewide chamber)' : ''}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Economic development</dt><dd>{c.relation ? RELATION[c.relation] : 'Unknown'}{c.relatedEdoName ? `: ${c.relatedEdoName}` : ''}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Leader (Form 990)</dt><dd>{c.leaderName ? `${c.leaderName}${c.leaderTitle ? `, ${c.leaderTitle}` : ''}` : 'Not looked up'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Revenue (IRS)</dt><dd>{c.revenue != null ? `$${Math.round(c.revenue).toLocaleString()}` : 'Not in the IRS file'}{c.ein ? ` · EIN ${c.ein}` : ''}</dd></div>
      </dl>
      {parts.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {parts.map((p) => (
            <li key={p.key}>
              <span className="font-medium tabular-nums">{p.points}/{p.max}</span> {p.label}: <span className="text-muted-foreground">{p.note}{p.known ? '' : ' (unknown, scored neutral)'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
