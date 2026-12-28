import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { getAuthEmail, listAllAuthUsers } from '@/lib/admin/auth-users'
import { parseListParams, paginatedResult } from '@/lib/admin/pagination'
import { AdminDataTable, type AdminColumn } from '@/components/admin/AdminDataTable'
import { BASE_CANDIDATE_WHERE, summarizeHiringOutcomes } from '@/lib/crucible/employers/candidate-filters'

export const maxDuration = 30

const FUNCTION_INTEREST_LABEL: Record<string, string> = {
  TECH: 'Tech / Engineering',
  MARKETING: 'Marketing',
  DATA: 'Data / Analytics',
  DESIGN: 'Design',
  BUSINESS: 'Business / Operations',
  GENERALIST: 'Generalist',
}

interface Row {
  id: string
  companyName: string
  contactName: string
  email: string
  functionInterest: string
  onboarded: boolean
  contestsCount: number
  resumeViewsCount: number
  suspended: boolean
  createdAt: Date
}

export default async function AdminNenEmployersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  await requireAdmin()
  const rawParams = await searchParams
  const params = parseListParams(rawParams, [], 25)

  const [employers, total, authUsers] = await Promise.all([
    prisma.crucibleEmployerProfile.findMany({
      orderBy: { createdAt: 'desc' },
      skip: params.skip,
      take: params.take,
      select: {
        id: true,
        userId: true,
        companyName: true,
        contactName: true,
        functionInterest: true,
        onboardingCompletedAt: true,
        suspendedAt: true,
        createdAt: true,
        _count: { select: { contests: true, resumeViews: true } },
      },
    }),
    prisma.crucibleEmployerProfile.count(),
    listAllAuthUsers(),
  ])

  // Hiring outcomes employers reported (a small table, bounded) and the
  // average score of the pool they pick from, to compare against.
  const [outcomeRows, pool] = await Promise.all([
    prisma.crucibleHiringOutcome.findMany({ take: 5000, select: { status: true, session: { select: { score: true } } } }),
    prisma.crucibleSession.aggregate({ where: BASE_CANDIDATE_WHERE, _avg: { score: true }, _count: true }),
  ])
  const outcomeSummary = summarizeHiringOutcomes(outcomeRows.map((o) => ({ status: o.status, score: o.session.score })))

  const rows: Row[] = employers.map((e) => ({
    id: e.id,
    companyName: e.companyName,
    contactName: e.contactName ?? '—',
    email: getAuthEmail(authUsers, e.userId),
    functionInterest: e.functionInterest ? FUNCTION_INTEREST_LABEL[e.functionInterest] : 'Any',
    onboarded: !!e.onboardingCompletedAt,
    contestsCount: e._count.contests,
    resumeViewsCount: e._count.resumeViews,
    suspended: !!e.suspendedAt,
    createdAt: e.createdAt,
  }))

  const columns: AdminColumn<Row>[] = [
    {
      header: 'Company',
      render: (r) => (
        <span className="flex items-center gap-2">
          <Link href={`/support/admin/nen-employers/${r.id}`} className="text-primary underline underline-offset-4">
            {r.companyName}
          </Link>
          {r.suspended && (
            <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
              Suspended
            </span>
          )}
        </span>
      ),
    },
    { header: 'Contact', render: (r) => r.contactName },
    { header: 'Email', render: (r) => r.email },
    { header: 'Function interest', render: (r) => r.functionInterest },
    { header: 'Onboarded', render: (r) => (r.onboarded ? 'Yes' : 'No') },
    { header: 'Contests', className: 'px-3 py-2 font-medium tabular-nums', render: (r) => r.contestsCount },
    { header: 'Resume views', className: 'px-3 py-2 font-medium tabular-nums', render: (r) => r.resumeViewsCount },
    { header: 'Joined', className: 'px-3 py-2 font-medium tabular-nums', render: (r) => r.createdAt.toLocaleDateString() },
  ]

  const result = paginatedResult(rows, total, params)

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">NEN Employers</h1>
        <p className="mt-1 text-muted-foreground">{total} noexperienceneeded.ai employer accounts.</p>
      </div>
      <section className="rounded-lg border border-border bg-white p-4">
        <h2 className="text-sm font-semibold text-foreground">Hiring outcomes employers reported</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Average challenge score of the {pool._count} candidates employers can see:{' '}
          {pool._avg.score != null ? Math.round(pool._avg.score) : '—'}. Compare each outcome against it.
        </p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-3">
          {outcomeSummary.map((o) => (
            <li key={o.status} className="rounded-md bg-muted p-3 text-sm">
              <p className="font-medium text-foreground">{o.label}</p>
              <p className="text-muted-foreground">
                {o.count} candidate{o.count === 1 ? '' : 's'} · average score {o.averageScore ?? '—'}
              </p>
            </li>
          ))}
        </ul>
      </section>
      <AdminDataTable
        columns={columns}
        rows={result.rows}
        rowKey={(r) => r.id}
        emptyMessage="No employers yet."
        pagination={{
          page: result.page,
          totalPages: result.totalPages,
          total: result.total,
          basePath: '/support/admin/nen-employers',
          baseParams: {},
        }}
      />
    </div>
  )
}
