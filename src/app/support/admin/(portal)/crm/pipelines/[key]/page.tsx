import Link from 'next/link'
import { LeadScoreBadge } from '@/components/admin/CrmLeadScore'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { CrmStageButtons } from '@/components/admin/CrmStageButtons'
import { CrmStageEditor } from '@/components/admin/CrmStageEditor'
import { OFFER_LABELS, type Offer } from '@/lib/crm/pitch'
import { qualityClass, formatDate, ELIGIBILITY_LABELS } from '@/lib/crm/labels'

export const maxDuration = 30

// Rows rendered per stage (highest priority first). Counts stay exact; the
// rest are one click away in All leads. Each card carries a client-side stage
// select, so a stage with hundreds of deals made this page very heavy.
const CARDS_PER_STAGE = 50

function money(min: number | null, max: number | null): string | null {
  const fmt = (n: number) => (n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : `$${Math.round(n / 1000)}K`)
  if (min && max && min !== max) return `${fmt(min)}–${fmt(max)}`
  if (max) return `up to ${fmt(max)}`
  if (min) return fmt(min)
  return null
}

// Initiative titles often repeat the sponsor in parentheses ("Labs (Sponsor)"); the sponsor is shown on its own line.
function shortTitle(title: string, orgName: string | undefined): string {
  if (!orgName) return title
  const suffix = ` (${orgName})`
  return title.endsWith(suffix) ? title.slice(0, -suffix.length) : title
}

export default async function CrmPipelineBoardPage({ params }: { params: Promise<{ key: string }> }) {
  await requireAdmin()
  const { key } = await params

  const pipeline = await prisma.crmPipeline.findUnique({
    where: { key },
    include: {
      stages: {
        orderBy: { sortOrder: 'asc' },
        include: { _count: { select: { opportunities: true } } },
      },
    },
  })
  if (!pipeline) notFound()

  const opps = await prisma.crmOpportunity.findMany({
    where: { pipelineId: pipeline.id },
    orderBy: [{ priorityScore: 'desc' }],
    select: {
      id: true, title: true, stageId: true, leadQuality: true, eligibility: true,
      priorityScore: true, priorityWhy: true, priorityOverride: true, leadScore: true, leadDealType: true, amountUsdMin: true, amountUsdMax: true,
      nextStep: true, nextStepDueAt: true, committedFollowUpAt: true, pitchOffers: true, pitchConstraints: true,
      org: { select: { id: true, name: true } },
    },
  })

  // Workforce opportunities open their initiative page (rank, who to reach, pitch), not the sponsor's organization page, whose
  // prospect rating is a different score.
  const initiativeByOpp = pipeline.key === 'workforce_opportunities' && opps.length
    ? new Map((await prisma.workforceInitiative.findMany({
      where: { crmOpportunityId: { in: opps.map((o) => o.id) } },
      select: { id: true, crmOpportunityId: true },
    })).map((w) => [w.crmOpportunityId, w.id]))
    : null

  const stageOptions = pipeline.stages.map((s) => ({ id: s.id, label: s.label }))
  const byStage = new Map(pipeline.stages.map((s) => [s.id, opps.filter((o) => o.stageId === s.id)]))
  const filledStages = pipeline.stages.filter((s) => (byStage.get(s.id)?.length ?? 0) > 0)
  const emptyStages = pipeline.stages.filter((s) => (byStage.get(s.id)?.length ?? 0) === 0)
  const totalOpen = opps.filter((o) => !pipeline.stages.find((s) => s.id === o.stageId)?.isLost).length

  return (
    <div className="space-y-6">
      <nav className="text-sm">
        <Link href="/support/admin/crm/pipelines" className="text-muted-foreground hover:underline">← All pipelines</Link>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{pipeline.label}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {totalOpen} open of {opps.length}. Highest priority first within each stage; click a stage to move a deal.
          </p>
        </div>
        <CrmStageEditor
          pipelineId={pipeline.id}
          pipelineLabel={pipeline.label}
          stages={pipeline.stages.map((s) => ({
            id: s.id, label: s.label, sortOrder: s.sortOrder,
            isWon: s.isWon, isLost: s.isLost, dealCount: s._count.opportunities,
          }))}
        />
      </header>

      {opps.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <p className="font-medium">Nothing in this pipeline yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Opportunities arrive from the source import, or you can add one from an organization page.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {emptyStages.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Nothing yet in: {emptyStages.map((s) => s.label).join(', ')}.
            </p>
          )}
          {filledStages.map((stage) => {
            const cards = byStage.get(stage.id) ?? []
            return (
              <section key={stage.id}>
                <h2 className="mb-3 flex items-baseline gap-2 border-b border-border pb-2 text-lg font-semibold">
                  <span className={stage.isWon ? 'text-brand' : stage.isLost ? 'text-muted-foreground' : ''}>
                    {stage.label}
                  </span>
                  <span className="text-sm font-normal text-muted-foreground">{cards.length}</span>
                </h2>
                <ol className="divide-y divide-border">
                  {cards.slice(0, CARDS_PER_STAGE).map((o) => {
                    const amount = money(o.amountUsdMin, o.amountUsdMax)
                    const score = o.priorityOverride ?? o.priorityScore
                    const initiativeId = initiativeByOpp?.get(o.id)
                    const title = shortTitle(o.title, o.org?.name)
                    const href = initiativeId
                      ? `/support/admin/crm/workforce-opportunities/${initiativeId}`
                      : o.org ? `/support/admin/crm/organizations/${o.org.id}` : null
                    const heading = initiativeId ? title : (o.org?.name ?? title)
                    return (
                      <li key={o.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:gap-4">
                        <span
                          className="w-10 shrink-0 rounded bg-muted py-1 text-center text-sm font-semibold tabular-nums"
                          title="Priority: how urgent the next step is"
                        >
                          {Math.round(score)}
                          {o.priorityOverride !== null && <span className="ml-0.5 text-brand">*</span>}
                          <span className="block text-[10px] font-normal text-muted-foreground">priority</span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium leading-snug">
                            {href ? <Link href={href} className="hover:underline">{heading}</Link> : heading}
                          </p>
                          {initiativeId && o.org && (
                            <p className="text-sm text-muted-foreground">{o.org.name}</p>
                          )}
                          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                            <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${qualityClass(o.leadQuality)}`}>
                              {o.leadQuality === 'UNGRADED' ? 'Ungraded' : o.leadQuality}
                            </span>
                            <LeadScoreBadge score={o.leadScore} dealType={o.leadDealType} />
                            {amount && <span className="text-muted-foreground">{amount}</span>}
                            {o.eligibility === 'NONPROFIT_ONLY' && (
                              <span className="text-muted-foreground">{ELIGIBILITY_LABELS.NONPROFIT_ONLY}</span>
                            )}
                            {o.committedFollowUpAt && (
                              <span className="font-medium text-orange">Promised by {formatDate(o.committedFollowUpAt)}</span>
                            )}
                          </p>
                          {o.priorityWhy && <p className="mt-1 text-sm text-muted-foreground">Why: {o.priorityWhy}</p>}
                          {o.pitchOffers.length > 0 && (
                            <p className="mt-1 text-sm">Pitch: {o.pitchOffers.map((x) => OFFER_LABELS[x as Offer] ?? x).join(', ')}</p>
                          )}
                          {o.pitchConstraints.length > 0 && (
                            <p className="mt-1 text-sm text-muted-foreground">Constraints: {o.pitchConstraints.join(' · ')}</p>
                          )}
                          {o.nextStep && <p className="mt-1 text-sm">Next: {o.nextStep}</p>}
                          <div className="mt-3">
                            <CrmStageButtons
                              opportunityId={o.id} stageId={o.stageId} stages={stageOptions}
                              label={`Stage for ${o.org?.name ?? o.title}`}
                            />
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ol>
                {cards.length > CARDS_PER_STAGE && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {cards.length - CARDS_PER_STAGE} more, lower priority —{' '}
                    <Link href={`/support/admin/crm/leads?pipeline=${encodeURIComponent(pipeline.key)}&status=all`} className="underline">
                      see them in All leads
                    </Link>
                  </p>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
