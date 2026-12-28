import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getCrucibleEmployerDashboardData } from '@/lib/crucible/employers/get-employer-dashboard-data'
import Link from 'next/link'
import { publishCrucibleContest, closeCrucibleContest, reopenCrucibleContestBrief } from '../actions'
import { ContestBriefDraftButton, ContestBriefEditor } from '@/components/crucible/employers/ContestBriefBuilder'
import { HiringOutcomeButtons } from '@/components/crucible/employers/HiringOutcomeButtons'
import { parseStoredBrief, parseStoredGrade, type CrucibleContestBrief } from '@/lib/crucible/employers/contest-brief'
import type { HiringOutcomeValue } from '@/lib/crucible/employers/candidate-filters'
import { CandidateResumeDownloadButton } from '@/components/crucible/employers/CandidateResumeDownloadButton'
import { ShortlistToggleButton } from '@/components/crucible/employers/ShortlistToggleButton'
import { SubmitButton } from '@/components/ui/submit-button'
import { CRUCIBLE_BAND_LABEL } from '@/lib/crucible/variants'
import { Squiggle } from '@/components/ui/squiggle'

export const metadata: Metadata = {
  title: { absolute: 'noexperienceneeded.ai — Contest' },
  robots: { index: false, follow: false },
}

const STATE_LABEL: Record<string, string> = { DRAFT: 'Draft', OPEN: 'Open', CLOSED: 'Closed' }

export default async function CrucibleContestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const employer = await getCrucibleEmployerDashboardData()

  const contest = await prisma.crucibleContest.findUnique({
    where: { id },
    include: {
      entries: {
        orderBy: [{ status: 'desc' }, { shortlisted: 'desc' }, { submittedAt: 'desc' }],
        include: {
          session: { select: { id: true, score: true, variant: true, jobIntent: true, resumeFilePath: true } },
        },
      },
    },
  })
  if (!contest || contest.employerId !== employer.id) notFound()

  const brief = parseStoredBrief(contest.brief)
  const approved = !!brief && !!contest.briefApprovedAt
  const outcomes = await prisma.crucibleHiringOutcome.findMany({
    where: { employerId: employer.id, sessionId: { in: contest.entries.map((e) => e.sessionId) } },
    select: { sessionId: true, status: true },
  })
  const outcomeBySession = new Map(outcomes.map((o) => [o.sessionId, o.status as HiringOutcomeValue]))
  // Scored entries first, highest score first; the rest keep their order.
  const entries = [...contest.entries].sort((a, b) => (b.aiScore ?? -1) - (a.aiScore ?? -1))
  const reopenAction = reopenCrucibleContestBrief.bind(null, contest.id)

  const publishAction = publishCrucibleContest.bind(null, contest.id)
  const closeAction = closeCrucibleContest.bind(null, contest.id)

  return (
    <div className="space-y-8">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">{contest.title}</h1>
          <Squiggle className="mt-2" />
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {STATE_LABEL[contest.state]}
            </span>
            {contest.state === 'DRAFT' && (approved || !brief) && (
              <form action={publishAction}>
                <SubmitButton variant={approved ? 'default' : 'outline'}>
                  {approved ? 'Publish & notify candidates' : 'Publish without scoring'}
                </SubmitButton>
              </form>
            )}
            {contest.state === 'DRAFT' && brief && !approved && (
              <p className="max-w-56 text-xs text-muted-foreground">Approve the brief below to publish.</p>
            )}
            {contest.state === 'OPEN' && (
              <form action={closeAction}>
                <SubmitButton variant="outline">Close contest</SubmitButton>
              </form>
            )}
          </div>
        </div>
        <details className="mt-3" open={!brief}>
          <summary className="cursor-pointer text-sm font-medium text-foreground">The problem you pasted</summary>
          <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{contest.businessProblem}</p>
        </details>
        {contest.referenceFilePath && (
          <a
            href={contest.referenceFilePath}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block text-sm font-medium text-primary underline underline-offset-4"
          >
            {contest.referenceFileName ?? 'Reference file'}
          </a>
        )}
      </div>

      {contest.state === 'DRAFT' && !brief && (
        <section className="space-y-3 rounded-lg border border-border bg-white p-5">
          <h2 className="text-lg font-semibold text-foreground">Turn it into a scored challenge</h2>
          <p className="text-sm text-muted-foreground">
            The AI writes a brief candidates can do in about an hour and a rubric to score every entry. You edit and approve
            it before anyone sees it.
          </p>
          <ContestBriefDraftButton contestId={contest.id} draftsUsed={contest.briefDraftCount} />
        </section>
      )}

      {contest.state === 'DRAFT' && brief && !approved && (
        <section className="space-y-4 rounded-lg border border-border bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-foreground">Check the brief, then approve it</h2>
              <p className="text-sm text-muted-foreground">Change anything. Entries are scored on the criteria you approve.</p>
            </div>
            <ContestBriefDraftButton contestId={contest.id} draftsUsed={contest.briefDraftCount} redraft />
          </div>
          <ContestBriefEditor key={JSON.stringify(brief)} contestId={contest.id} brief={brief} />
        </section>
      )}

      {approved && brief && (
        <section className="space-y-3 rounded-lg border border-border bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="text-lg font-semibold text-foreground">The brief candidates see</h2>
            {contest.state === 'DRAFT' && (
              <form action={reopenAction}>
                <SubmitButton variant="outline" size="sm">
                  Edit the brief
                </SubmitButton>
              </form>
            )}
          </div>
          <ApprovedBrief brief={brief} />
        </section>
      )}

      <div>
        <h2 className="text-lg font-semibold text-foreground">
          Entries ({contest.entries.filter((e) => e.status === 'SUBMITTED').length} submitted of{' '}
          {contest.entries.length} invited)
        </h2>

        {contest.entries.length === 0 ? (
          <p className="mt-3 rounded-lg border border-border p-6 text-center text-muted-foreground">
            {contest.state === 'DRAFT'
              ? 'Publish this contest to invite qualified candidates.'
              : 'No candidates were eligible when this was published.'}
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {entries.map((entry) => {
              const grade = parseStoredGrade(entry.aiGrade)
              const stale = !!entry.gradedAt && !!entry.submittedAt && entry.submittedAt > entry.gradedAt
              return (
              <li key={entry.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                    {entry.aiScore != null && (
                      <span className="text-base font-semibold text-foreground">Entry {entry.aiScore}/100</span>
                    )}
                    <span>Challenge {entry.session.score != null ? `${entry.session.score}/100` : '—'}</span>
                    <span>{entry.session.score != null ? CRUCIBLE_BAND_LABEL(entry.session.score) : ''}</span>
                    <span>{entry.session.variant ?? '—'}</span>
                    <span className="uppercase tracking-wide">{entry.status === 'SUBMITTED' ? 'Entered' : 'Invited'}</span>
                    <Link
                      href={`/noexperience/employers/candidates/${entry.session.id}`}
                      className="font-medium text-primary underline underline-offset-4"
                    >
                      See their profile
                    </Link>
                  </div>
                  <div className="flex items-center gap-3">
                    {entry.session.resumeFilePath && (
                      <CandidateResumeDownloadButton sessionId={entry.session.id} contestId={contest.id} />
                    )}
                    <ShortlistToggleButton entryId={entry.id} shortlisted={entry.shortlisted} />
                  </div>
                </div>
                {grade && (
                  <div className="mt-3 space-y-2 rounded-md bg-muted p-3 text-sm">
                    <p className="text-foreground">{grade.feedback}</p>
                    {grade.criteria.length > 0 && (
                      <ul className="space-y-1 text-muted-foreground">
                        {grade.criteria.map((g) => (
                          <li key={g.name}>
                            <span className="font-medium text-foreground">
                              {g.name}: {g.score}
                            </span>{' '}
                            {g.note}
                          </li>
                        ))}
                      </ul>
                    )}
                    {stale && <p className="text-xs text-muted-foreground">This score is for an earlier version of the entry.</p>}
                  </div>
                )}
                {entry.submission ? (
                  <details className="mt-3" open={!grade}>
                    <summary className="cursor-pointer text-sm font-medium text-foreground">Their entry</summary>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{entry.submission}</p>
                  </details>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">
                    {entry.openedAt ? 'Opened, no submission yet.' : 'Not opened yet.'}
                  </p>
                )}
                {entry.status === 'SUBMITTED' && (
                  <div className="mt-3">
                    <HiringOutcomeButtons
                      sessionId={entry.session.id}
                      contestId={contest.id}
                      initial={outcomeBySession.get(entry.session.id) ?? null}
                    />
                  </div>
                )}
              </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

function ApprovedBrief({ brief }: { brief: CrucibleContestBrief }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="whitespace-pre-wrap text-foreground">{brief.brief}</p>
      <p className="text-foreground">
        <span className="font-medium">Hand in: </span>
        {brief.deliverable} <span className="text-muted-foreground">({brief.timeGuide})</span>
      </p>
      <div>
        <p className="font-medium text-foreground">Scored on</p>
        <ul className="mt-1 space-y-1 text-muted-foreground">
          {brief.criteria.map((c) => (
            <li key={c.name}>
              <span className="font-medium text-foreground">
                {c.name} ({c.weight}%):
              </span>{' '}
              {c.lookFor}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-medium text-foreground">A strong answer (only you see this)</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
          {brief.strongAnswer.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}
