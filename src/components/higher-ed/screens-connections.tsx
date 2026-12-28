// Admin › Connected organizations: this portal's connections with other portals (src/lib/connections). Every kind of organization.

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { ecoKindLabel } from '@/lib/workforce/ecosystem'
import { connectionsFor } from '@/lib/connections/connections'
import { ConnectionsPanel } from '@/components/connections/ConnectionsPanel'
import { decideConnectionAction, endConnectionAction, requestConnectionAction, setSharesAction } from '@/app/i/[slug]/(portal)/connection-actions'

type Props = { ctx: WorkspaceContext; base: string; searchParams: Record<string, string | undefined> }

export async function AdminConnections({ ctx, searchParams }: Props) {
  const slug = ctx.institution.slug
  const q = searchParams.q?.trim() ?? ''
  const [data, invited] = await Promise.all([
    connectionsFor({ kind: 'INSTITUTION', id: ctx.institution.id }, q),
    // Who this organization brought in (owner brief, 2026-12-21): partners it invited, and which of them opened their own portal.
    prisma.ecosystemPartner.findMany({
      where: { institutionId: ctx.institution.id, isSampleData: false, status: { not: 'UNINVITED' } },
      orderBy: [{ linkedInstitutionId: { sort: 'asc', nulls: 'last' } }, { invitedAt: 'desc' }],
      take: 200,
      select: { id: true, name: true, kind: true, status: true, linkedInstitutionId: true },
    }),
  ])
  if (!data) return <p className="text-sm text-muted-foreground">This portal could not be loaded. Reload the page.</p>
  const joined = invited.filter((p) => p.linkedInstitutionId || p.status === 'CONFIRMED')
  const waiting = invited.length - joined.length
  return (
    <div className="space-y-8">
      {invited.length > 0 && (
        <section aria-labelledby="brought-in" className="space-y-2">
          <h2 id="brought-in" className="text-base font-semibold">
            Organizations you brought in <span className="text-sm font-normal text-muted-foreground">{joined.length} joined{waiting ? ` · ${waiting} invited, not yet joined` : ''}</span>
          </h2>
          {joined.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {joined.map((p) => (
                <li key={p.id} className="rounded-full border border-border bg-card px-3 py-1 text-sm">
                  {p.name} <span className="text-xs text-muted-foreground">· {p.linkedInstitutionId ? 'Has its own portal' : ecoKindLabel(p.kind)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">None has joined yet. When one does, it shows here, and you can connect with it below to share jobs, events and layoffs.</p>
          )}
        </section>
      )}
    <ConnectionsPanel
      data={data}
      q={q}
      canEdit={!ctx.readOnly}
      actions={{
        request: requestConnectionAction.bind(null, slug),
        decide: decideConnectionAction.bind(null, slug),
        shares: setSharesAction.bind(null, slug),
        end: endConnectionAction.bind(null, slug),
      }}
    />
    </div>
  )
}
