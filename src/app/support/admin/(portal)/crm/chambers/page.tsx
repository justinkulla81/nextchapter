import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { AdminFilterBar } from '@/components/admin/AdminFilterBar'
import { SortHeader, readSort } from '@/components/admin/SortHeader'
import { STATE_NAMES } from '@/lib/workforce/places'
import { FitScoreBadge, type FitBreakdown } from '@/components/admin/FitScoreBadge'

// The national chamber of commerce prospect list (src/lib/chambers/refresh.ts), ranked by lead score. Reads one page of 100
// narrow rows and the people on it: a few KB a view.
export const maxDuration = 30
const BASE = '/support/admin/crm/chambers'
const PAGE_SIZE = 100
const SORTS: Record<string, (d: 'asc' | 'desc') => Prisma.ChamberProspectOrderByWithRelationInput> = {
  score: (d) => ({ leadScore: { sort: d, nulls: 'last' } }),
  name: (d) => ({ name: d }),
  rev: (d) => ({ revenue: { sort: d, nulls: 'last' } }),
}
const RELATIONS = [
  { value: '', label: 'Any link' },
  { value: 'COMBINED', label: 'Chamber and economic development (one org)' },
  { value: 'LINKED', label: 'Economic development org in its area' },
  { value: 'STANDALONE', label: 'No economic development org in its area' },
]
const CONTACTS = [
  { value: '', label: 'Any contact' },
  { value: 'deliverable', label: 'Deliverable email' },
  { value: 'risky', label: 'Risky email (not emailed)' },
  { value: 'none', label: 'Searched, none found' },
  { value: 'open', label: 'Not searched yet' },
]
const RELATION_SHORT: Record<string, string> = { COMBINED: 'Combined', LINKED: 'Linked', STANDALONE: 'Standalone' }
const money = (n: number | null) => (n == null ? '–' : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1000).toLocaleString()}k`)

export default async function ChambersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin()
  const sp = await searchParams
  const q = (sp.q ?? '').trim()
  const state = sp.state && STATE_NAMES[sp.state] ? sp.state : ''
  const relation = RELATIONS.some((r) => r.value === sp.relation) ? sp.relation ?? '' : ''
  const contact = CONTACTS.some((c) => c.value === sp.contact) ? sp.contact ?? '' : ''
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
  const sort = readSort(sp, Object.keys(SORTS), { sort: 'score', dir: 'desc' })

  const where: Prisma.ChamberProspectWhereInput = {
    dismissedAt: null,
    ...(q ? { name: { contains: q, mode: 'insensitive' as const } } : {}),
    ...(state ? { state } : {}),
    ...(relation ? { relation } : {}),
    ...(contact === 'open' ? { contactSearchedAt: null } : contact === 'none' ? { contactOutcome: { in: ['none', 'no-domain', 'domain-already-searched'] } } : contact ? { contactOutcome: contact } : {}),
  }
  const [total, rows] = await Promise.all([
    prisma.chamberProspect.count({ where }),
    prisma.chamberProspect.findMany({
      where, orderBy: [SORTS[sort.sort](sort.dir), { name: 'asc' }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      select: {
        id: true, name: true, city: true, state: true, scope: true, revenue: true, leadScore: true, leadBreakdown: true, regionName: true, relation: true,
        relatedEdoName: true, crmOrganizationId: true, leaderName: true, leaderTitle: true, contactOutcome: true, contactPersonId: true, website: true,
      },
    }),
  ]).catch(() => [0, []] as const)
  const personIds = rows.map((r) => r.contactPersonId).filter((x): x is string => !!x)
  const people = personIds.length
    ? await prisma.crmPerson.findMany({ where: { id: { in: personIds } }, select: { id: true, fullName: true, email: true, emailVerifiedStatus: true } }).catch(() => [])
    : []
  const personById = new Map(people.map((p) => [p.id, p]))

  const params: Record<string, string> = { q, state, relation, contact }
  const qs = (over: Record<string, string | number>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({ ...params, sort: sort.sort, dir: sort.dir, ...over })) if (v) p.set(k, String(v))
    return p.toString()
  }
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const th = (label: string, key: string, defaultDir: 'asc' | 'desc' = 'desc') => (
    <SortHeader label={label} sortKey={key} current={sort} basePath={BASE} params={params} defaultDir={defaultDir} />
  )
  const filtered = !!(q || state || relation || contact)

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Chambers of commerce</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Every local US chamber in the IRS nonprofit file, plus chambers already in the CRM, ranked by lead score: layoffs, open professional jobs,
          AI exposure and migration in the chamber&apos;s metro (or county), the chamber&apos;s own revenue, a job board it runs, and the size of its
          labor force. Hover a score for why. Refreshed weekly; the IRS file monthly.
        </p>
      </header>

      <AdminFilterBar
        basePath={BASE}
        searchValue={q}
        searchPlaceholder="Search by chamber name…"
        filters={[
          { key: 'state', label: 'State', value: state, options: [{ value: '', label: 'Any state' }, ...Object.entries(STATE_NAMES).map(([k, v]) => ({ value: k, label: v }))] },
          { key: 'relation', label: 'Economic development', value: relation, options: RELATIONS },
          { key: 'contact', label: 'Contact', value: contact, options: CONTACTS },
        ]}
      />

      <p className="text-sm text-muted-foreground">{total.toLocaleString()} chambers</p>

      {rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <p className="font-medium">{filtered ? 'No chambers match these filters.' : 'The chamber list has not been built yet.'}</p>
          <p className="mt-1 text-sm text-muted-foreground">{filtered ? 'Loosen a filter, or clear them all.' : 'It is built by the chamber-prospects job (Job health, Run now).'}</p>
          {filtered && <Link href={BASE} className="mt-2 inline-block text-sm font-medium text-brand underline">Clear filters</Link>}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-left">
                {th('Score', 'score')}
                {th('Chamber', 'name', 'asc')}
                <th className="px-3 py-2 font-medium">Metro or county</th>
                <th className="px-3 py-2 font-medium">Economic development</th>
                <th className="px-3 py-2 font-medium">Link</th>
                <th className="px-3 py-2 font-medium">Contact</th>
                <th className="px-3 py-2 font-medium">Email</th>
                {th('Revenue', 'rev')}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const p = r.contactPersonId ? personById.get(r.contactPersonId) : undefined
                const status = p?.emailVerifiedStatus ?? (r.contactOutcome && !['deliverable', 'risky'].includes(r.contactOutcome) ? r.contactOutcome : null)
                return (
                  <tr key={r.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                    <td className="px-3 py-2"><FitScoreBadge score={r.leadScore} breakdown={r.leadBreakdown as FitBreakdown} /></td>
                    <td className="px-3 py-2 font-medium">
                      {r.crmOrganizationId ? <Link href={`/support/admin/crm/organizations/${r.crmOrganizationId}`} className="text-brand hover:underline">{r.name}</Link> : r.name}
                      <span className="block text-xs font-normal text-muted-foreground">{[r.city, r.state].filter(Boolean).join(', ')}{r.scope === 'STATE' ? ' · statewide' : ''}</span>
                    </td>
                    <td className="px-3 py-2">{r.regionName ?? '–'}</td>
                    <td className="px-3 py-2">{r.relatedEdoName ?? '–'}</td>
                    <td className="px-3 py-2">{r.relation ? RELATION_SHORT[r.relation] ?? r.relation : '–'}</td>
                    <td className="px-3 py-2">
                      {p ? <Link href={`/support/admin/crm/people/${p.id}`} className="text-brand hover:underline">{p.fullName}</Link> : r.leaderName ?? '–'}
                      {!p && r.leaderTitle && <span className="block text-xs text-muted-foreground">{r.leaderTitle} (Form 990)</span>}
                    </td>
                    <td className="px-3 py-2">
                      {status === 'deliverable' || status === 'valid' ? <span className="text-success">Deliverable</span>
                        : status === 'risky' || status === 'accept_all' ? <span className="text-warning">Risky, not emailed</span>
                          : status === 'none' ? 'None found' : status === 'no-domain' ? 'No website' : status === 'has-contact' ? 'Already in CRM'
                            : status === 'domain-already-searched' ? 'Domain searched' : status ?? 'Not searched'}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{money(r.revenue)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="flex items-center gap-3 text-sm" aria-label="Pages">
          {page > 1 && <Link href={`${BASE}?${qs({ page: page - 1 })}`} className="rounded-md border border-border px-3 py-1.5 hover:bg-muted">Previous</Link>}
          <span className="text-muted-foreground">Page {page} of {totalPages}</span>
          {page < totalPages && <Link href={`${BASE}?${qs({ page: page + 1 })}`} className="rounded-md border border-border px-3 py-1.5 hover:bg-muted">Next</Link>}
        </nav>
      )}
    </div>
  )
}
