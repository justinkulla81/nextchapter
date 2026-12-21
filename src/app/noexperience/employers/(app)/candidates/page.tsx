import type { Metadata } from 'next'
import { prisma } from '@/lib/prisma'
import { parseListParams, paginatedResult } from '@/lib/admin/pagination'
import { AdminDataTable, type AdminColumn } from '@/components/admin/AdminDataTable'
import { CRUCIBLE_BAND_LABEL, CRUCIBLE_VARIANTS, type CrucibleVariantKey } from '@/lib/crucible/variants'
import Link from 'next/link'
import { CandidateResumeDownloadButton } from '@/components/crucible/employers/CandidateResumeDownloadButton'
import { CandidateFilters } from '@/components/crucible/employers/CandidateFilters'
import {
  AVAILABILITY_LABEL,
  CANDIDATE_FILTER_KEYS,
  HIRING_OUTCOME_LABEL,
  TIER_LABEL,
  candidateWhere,
  cleanCandidateFilters,
  gradYearOptions,
  hardestTier,
  type TierKey,
} from '@/lib/crucible/employers/candidate-filters'
import { getCrucibleEmployerDashboardData } from '@/lib/crucible/employers/get-employer-dashboard-data'
import { Squiggle } from '@/components/ui/squiggle'

export const metadata: Metadata = {
  title: { absolute: 'noexperienceneeded.ai — Candidates' },
  robots: { index: false, follow: false },
}

interface Row {
  id: string
  score: number | null
  jobIntent: string | null
  variant: string | null
  resumeFileName: string | null
  qaTier: TierKey
  promptTier: TierKey
  datasetTier: TierKey
  locationCity: string | null
  locationState: string | null
  gradYear: number | null
  availability: string | null
  workShareConsentAt: Date | null
  outcome: string | null
}

// Candidate-side intent labels (matches CrucibleTestFlow's JOB_INTENT_OPTIONS
// wording) — kept as a small local map rather than a shared export since
// this is the only employer-facing spot that needs it.
const JOB_INTENT_LABEL: Record<string, string> = {
  TECH: 'Tech / Software',
  MARKETING: 'Marketing / Content',
  DATA: 'Data / Analytics',
  DESIGN: 'Design / Creative',
  BUSINESS: 'Business / Ops',
  UNSURE: 'Not sure yet',
}

// The whole free-tier pitch is full visibility, no teaser/locked tier — the
// gate is exactly finished (score set) AND resumeFilePath present AND
// resumeShareConsent=true, nothing else: no score cutoff and no ranking. Never selects or renders the
// candidate's raw email anywhere on this page.
export default async function CrucibleEmployerCandidatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const rawParams = await searchParams
  const employer = await getCrucibleEmployerDashboardData()
  const params = parseListParams(rawParams, [...CANDIDATE_FILTER_KEYS], 25)
  const filters = cleanCandidateFilters(params.filters)
  const where = candidateWhere(filters)

  // One page of narrow rows (no submissions or feedback text) plus a count;
  // the pool is small (tens of rows) and every filter is on this table.
  const [rows, total] = await Promise.all([
    prisma.crucibleSession.findMany({
      where,
      // Newest first, never by score (see BASE_CANDIDATE_WHERE).
      orderBy: [{ completedAt: 'desc' }, { startedAt: 'desc' }],
      skip: params.skip,
      take: params.take,
      select: {
        id: true,
        score: true,
        jobIntent: true,
        variant: true,
        resumeFileName: true,
        qaTier: true,
        promptTier: true,
        datasetTier: true,
        locationCity: true,
        locationState: true,
        gradYear: true,
        availability: true,
        workShareConsentAt: true,
        hiringOutcomes: { where: { employerId: employer.id }, select: { status: true }, take: 1 },
      },
    }),
    prisma.crucibleSession.count({ where }),
  ])

  const result = paginatedResult(
    rows.map(({ hiringOutcomes, ...r }) => ({ ...r, outcome: hiringOutcomes[0]?.status ?? null })) as Row[],
    total,
    params
  )

  const columns: AdminColumn<Row>[] = [
    {
      header: 'Candidate',
      render: (r) => (
        <Link
          href={`/noexperience/employers/candidates/${r.id}`}
          className="font-medium text-primary underline underline-offset-4"
        >
          {r.workShareConsentAt ? 'See their work' : 'See their results'}
        </Link>
      ),
    },
    { header: 'Score', className: 'px-3 py-2 tabular-nums', render: (r) => (r.score != null ? `${r.score}/100` : '—') },
    { header: 'Result', render: (r) => (r.score != null ? CRUCIBLE_BAND_LABEL(r.score) : '—') },
    {
      header: 'Track',
      render: (r) => (r.variant ? (CRUCIBLE_VARIANTS[r.variant as CrucibleVariantKey]?.label ?? r.variant) : '—'),
    },
    { header: 'Hardest level', render: (r) => TIER_LABEL[hardestTier(r.qaTier, r.promptTier, r.datasetTier)] },
    { header: 'Wants to work in', render: (r) => (r.jobIntent ? (JOB_INTENT_LABEL[r.jobIntent] ?? r.jobIntent) : '—') },
    {
      header: 'Location',
      render: (r) => [r.locationCity, r.locationState].filter(Boolean).join(', ') || '—',
    },
    { header: 'Grad year', render: (r) => r.gradYear ?? '—' },
    { header: 'Can start', render: (r) => (r.availability ? (AVAILABILITY_LABEL[r.availability] ?? '—') : '—') },
    { header: 'Your outcome', render: (r) => (r.outcome ? HIRING_OUTCOME_LABEL[r.outcome] : '—') },
    {
      header: 'Resume',
      render: (r) => <CandidateResumeDownloadButton sessionId={r.id} />,
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Candidates</h1>
          <Squiggle className="mt-2" />
          <p className="mt-1 text-muted-foreground">
            {total} candidate{total === 1 ? '' : 's'} finished the challenge and chose to share their resume, newest first.
          </p>
        </div>
      </div>

      <CandidateFilters current={filters} gradYears={gradYearOptions()} />

      <AdminDataTable
        columns={columns}
        rows={result.rows}
        rowKey={(r) => r.id}
        emptyMessage="No candidates match these filters yet. Clear a filter to see more."
        pagination={{
          page: result.page,
          totalPages: result.totalPages,
          total: result.total,
          basePath: '/noexperience/employers/candidates',
          baseParams: filters as Record<string, string>,
        }}
      />
    </div>
  )
}
