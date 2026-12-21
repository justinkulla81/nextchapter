import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { STATE_NAMES } from '@/lib/workforce/places'
import { formatDate } from '@/lib/crm/labels'
import { MONEY_LABELS, leadContact, moneyLabel, type MoneyKind } from '@/lib/workforce/initiatives-core'
import { WorkforceOpportunitiesViewTracker } from '@/components/admin/WorkforceBoardsViewTracker'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Workforce opportunities · CRM' }

const LIMIT = 200
const FILTERS = { all: 'Everything', money: 'Money we can reach', person: 'Stakeholders to reach' } as const
const SIZES = { all: 'Any size', mid: 'Small and mid-size', large: 'Large metros and statewide' } as const
type Filter = keyof typeof FILTERS
type Size = keyof typeof SIZES
const REACHABLE: MoneyKind[] = ['OPEN_APPLICATION', 'PROCUREMENT', 'PARTNER_SPEND']

/**
 * Every local workforce initiative the research found (mayor's and governor's initiatives, employer and white-collar retraining,
 * programs attracting professionals), ranked by what the owner can act on: someone to reach, money we can reach, fit, local need,
 * community size, timing. Each row opens the initiative's page with who to reach and the pitch at the top.
 * Reads at most 200 narrow rows a view.
 */
export default async function WorkforceOpportunitiesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin()
  const sp = await searchParams
  const state = sp.state && STATE_NAMES[sp.state] ? sp.state : ''
  const filter: Filter = sp.f && sp.f in FILTERS ? (sp.f as Filter) : 'all'
  const size: Size = sp.size && sp.size in SIZES ? (sp.size as Size) : 'all'

  const where: Prisma.WorkforceInitiativeWhereInput = {
    supersededAt: null,
    ...(state ? { state } : {}),
    ...(filter === 'money' ? { moneyKind: { in: REACHABLE } } : {}),
    ...(filter === 'person' ? { NOT: { contacts: { equals: [] } } } : {}),
    ...(size === 'mid' ? { level: { not: 'STATE' }, OR: [{ communityLaborForce: null }, { communityLaborForce: { lte: 500_000 } }] } : {}),
    ...(size === 'large' ? { OR: [{ level: 'STATE' }, { communityLaborForce: { gt: 500_000 } }] } : {}),
  }
  let rows: Awaited<ReturnType<typeof load>> = []
  let total = 0
  let scanned = 0
  let failed = false
  async function load() {
    return prisma.workforceInitiative.findMany({
      where, orderBy: [{ score: 'desc' }], take: LIMIT,
      select: { id: true, name: true, sponsor: true, state: true, level: true, communityName: true, moneyKind: true, dollars: true, nextDeadline: true, contacts: true, score: true, version: true },
    })
  }
  try {
    ;[rows, total, scanned] = await Promise.all([load(), prisma.workforceInitiative.count({ where }), prisma.workforceInitiativeScan.count({ where: { version: { gte: 2 } } })])
  } catch {
    failed = true
  }

  const href = (p: Partial<{ state: string; f: Filter; size: Size }>) => {
    const q = new URLSearchParams()
    const s = p.state ?? state
    const f = p.f ?? filter
    const z = p.size ?? size
    if (s) q.set('state', s)
    if (f !== 'all') q.set('f', f)
    if (z !== 'all') q.set('size', z)
    const str = q.toString()
    return `/support/admin/crm/workforce-opportunities${str ? `?${str}` : ''}`
  }
  const btn = (on: boolean) => `rounded-md px-3 py-1.5 text-sm ${on ? 'bg-foreground text-background' : 'border border-border hover:bg-muted'}`

  return (
    <div className="space-y-6">
      <WorkforceOpportunitiesViewTracker state={state} filter={filter} size={size} results={rows.length} />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Workforce opportunities</h1>
        <p className="text-sm text-muted-foreground">
          Mayor&apos;s and governor&apos;s initiatives, employer and white-collar retraining, and programs that attract professionals, ranked by
          what we can act on: someone to reach (25), money we can reach (25), fit (20), local need (15), community size (10), timing (5).
          Open one for who to reach and the pitch. Also in the CRM as the{' '}
          <Link href="/support/admin/crm/pipelines/workforce_opportunities" className="underline underline-offset-4">Workforce opportunities pipeline</Link>.
          {' '}Researched so far: {scanned.toLocaleString('en-US')} areas with the current research.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
          {(Object.keys(FILTERS) as Filter[]).map((f) => <Link key={f} href={href({ f })} className={btn(filter === f)} aria-current={filter === f ? 'true' : undefined}>{FILTERS[f]}</Link>)}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Community size">
          {(Object.keys(SIZES) as Size[]).map((z) => <Link key={z} href={href({ size: z })} className={btn(size === z)} aria-current={size === z ? 'true' : undefined}>{SIZES[z]}</Link>)}
        </div>
        <form action="/support/admin/crm/workforce-opportunities" className="flex items-center gap-2">
          {filter !== 'all' && <input type="hidden" name="f" value={filter} />}
          {size !== 'all' && <input type="hidden" name="size" value={size} />}
          <label htmlFor="wfo-state" className="text-sm text-muted-foreground">State</label>
          <select id="wfo-state" name="state" defaultValue={state} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm">
            <option value="">All states</option>
            {Object.entries(STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <button type="submit" className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted">Show state</button>
        </form>
      </div>

      {failed ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-sm">We could not load the initiatives. Reload the page in a minute.</p>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-sm">
          Nothing matches yet. The research runs every hour and works through every state, the boards that issue RFPs and the hardest-hit small and mid-size places;
          try <Link href={href({ f: 'all', size: 'all', state: '' })} className="underline">everything</Link>.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <p className="mb-2 text-xs text-muted-foreground">{total > rows.length ? `Top ${rows.length} of ${total.toLocaleString('en-US')}` : `${total.toLocaleString('en-US')}`} · best first</p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3 text-right font-medium">Rank</th>
                <th className="py-2 pr-3 font-medium">Initiative</th>
                <th className="py-2 pr-3 font-medium">Community</th>
                <th className="py-2 pr-3 font-medium">Money</th>
                <th className="py-2 pr-3 font-medium">Who to reach</th>
                <th className="py-2 font-medium">Deadline</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const lead = leadContact(r.contacts)
                const reachable = r.moneyKind && REACHABLE.includes(r.moneyKind as MoneyKind)
                return (
                  <tr key={r.id} className="border-b border-border align-top">
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">{Math.round(r.score)}</td>
                    <td className="max-w-sm py-2 pr-3">
                      <Link href={`/support/admin/crm/workforce-opportunities/${r.id}`} className="font-medium text-primary underline underline-offset-4">{r.name}</Link>
                      <span className="block text-xs text-muted-foreground">{r.sponsor}{r.version < 2 ? ' · older research' : ''}</span>
                    </td>
                    <td className="py-2 pr-3">{r.level === 'STATE' ? `${STATE_NAMES[r.state] ?? r.state} (statewide)` : `${r.communityName ?? '—'}, ${r.state}`}</td>
                    <td className="py-2 pr-3">
                      <span className={reachable ? 'font-medium' : 'text-muted-foreground'}>{r.moneyKind ? MONEY_LABELS[r.moneyKind as MoneyKind] ?? r.moneyKind : 'Not known'}</span>
                      {r.dollars ? <span className="block text-xs text-muted-foreground">{moneyLabel(r.dollars)}</span> : null}
                    </td>
                    <td className="py-2 pr-3">
                      {lead ? (
                        <>
                          {lead.personId ? <Link href={`/support/admin/crm/people/${lead.personId}`} className="hover:underline">{lead.name}</Link> : lead.name}
                          <span className="block text-xs text-muted-foreground">{[lead.title, lead.email ? 'email' : lead.phone ? 'phone' : lead.linkedinUrl ? 'LinkedIn' : 'name only'].filter(Boolean).join(' · ')}</span>
                        </>
                      ) : <span className="text-muted-foreground">Nobody named yet</span>}
                    </td>
                    <td className="py-2 tabular-nums">{r.nextDeadline ? formatDate(r.nextDeadline) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
