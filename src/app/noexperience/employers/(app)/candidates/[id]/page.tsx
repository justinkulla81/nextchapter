import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getCrucibleEmployerDashboardData } from '@/lib/crucible/employers/get-employer-dashboard-data'
import { loadEmployerCandidateProfile } from '@/lib/crucible/employers/candidate-profile'
import { AVAILABILITY_LABEL, TIER_LABEL } from '@/lib/crucible/employers/candidate-filters'
import { CRUCIBLE_BAND_LABEL } from '@/lib/crucible/variants'
import { captureServerEvent } from '@/lib/posthog/server'
import { CandidateResumeDownloadButton } from '@/components/crucible/employers/CandidateResumeDownloadButton'
import { HiringOutcomeButtons } from '@/components/crucible/employers/HiringOutcomeButtons'
import { CrucibleSkillProfile } from '@/components/crucible/CrucibleSkillProfile'

export const metadata: Metadata = {
  title: { absolute: 'noexperienceneeded.ai — Candidate' },
  robots: { index: false, follow: false },
}

const VERDICT_LABEL: Record<string, string> = { SHIP: 'Ship it', BLOCK: 'Block it', SHIP_WITH_CONDITIONS: 'Ship with conditions' }
const WORKSPACE_TASK_LABEL: Record<string, string> = {
  prompt: 'Write the prompt',
  dataset: 'Find the insight in the data',
  results: 'Read the results',
}

export default async function CrucibleEmployerCandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const employer = await getCrucibleEmployerDashboardData()
  const c = await loadEmployerCandidateProfile(id, employer.id)
  if (!c) notFound()

  captureServerEvent(employer.userId, 'crucible_employer_viewed_candidate', {
    sessionId: c.id,
    workShared: c.workShared,
    score: c.score,
  })

  const facts = [
    c.trackLabel && `${c.trackLabel} track`,
    `Reached ${TIER_LABEL[c.hardest].toLowerCase()}`,
    c.hiringFor && `Wants to work in ${c.hiringFor}`,
    c.location,
    c.gradYear && `Class of ${c.gradYear}`,
    c.availability && `Can start: ${AVAILABILITY_LABEL[c.availability]?.toLowerCase()}`,
  ].filter(Boolean) as string[]

  const byTask = new Map<string, { role: string; content: string }[]>()
  for (const m of c.conversation) byTask.set(m.task, [...(byTask.get(m.task) ?? []), m])

  return (
    <div className="space-y-10">
      <div className="space-y-4">
        <Link href="/noexperience/employers/candidates" className="text-sm text-muted-foreground underline underline-offset-4">
          All candidates
        </Link>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">{c.score}/100</h1>
          <p className="text-lg text-muted-foreground">{CRUCIBLE_BAND_LABEL(c.score)}</p>
        </div>
        <p className="text-sm text-muted-foreground">{facts.join(' · ')}</p>
        <p className="text-sm text-muted-foreground">
          {c.attemptNumber === 1 ? 'First attempt.' : `Attempt ${c.attemptNumber}: they came back and took it again.`}
          {c.laterAttempts > 0 ? ' They have taken it again since.' : ''}
          {c.lessonCompleted ? ' Finished the lesson.' : ''}
          {c.weeklyDone > 0 ? ` Did ${c.weeklyDone} weekly challenge${c.weeklyDone === 1 ? '' : 's'}.` : ''}
        </p>

        <div className="flex flex-wrap items-start gap-6 rounded-lg border border-border bg-white p-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">What happened with this candidate?</p>
            <HiringOutcomeButtons sessionId={c.id} initial={c.outcome} />
          </div>
          <div className="pt-6">
            <CandidateResumeDownloadButton sessionId={c.id} />
          </div>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">Skill profile</h2>
        <CrucibleSkillProfile skills={c.skills} />
      </section>

      {!c.workShared ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">Task scores</h2>
          <p className="text-sm text-muted-foreground">
            This candidate shared their resume and scores but not their answers, so their work isn&apos;t shown.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {c.tasks.map((t) => (
              <li key={t.key} className="rounded-lg border border-border bg-white p-4 text-sm">
                <p className="font-medium text-foreground">{t.title}</p>
                <p className="text-muted-foreground">
                  {t.score != null ? `${t.score}/100` : 'Not done'}
                  {t.tier ? ` · ${TIER_LABEL[t.tier]} version` : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          {c.call && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">Their call: ship or block</h2>
              <div className="space-y-3 rounded-lg border border-border bg-white p-4 text-sm">
                <p className="text-muted-foreground">
                  {c.call.scenarioTitle} · {TIER_LABEL[c.tiers.qa]} version
                </p>
                <p className="text-foreground">
                  Verdict: <strong>{c.call.verdict ? VERDICT_LABEL[c.call.verdict] : 'None'}</strong> ·{' '}
                  {c.call.caught ? 'caught the real problem' : 'missed the real problem'}
                  {c.call.overblocked ? ' · blocked over a cosmetic issue' : ''}
                </p>
                {c.call.reason && <p className="text-foreground">Why, in their words: “{c.call.reason}”</p>}
                <div>
                  <p className="font-medium text-foreground">What they flagged</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                    {c.call.picked.length === 0 && <li>Nothing.</li>}
                    {c.call.picked.map((p) => (
                      <li key={p.label}>
                        {p.label}
                        {p.isDefect ? ' (a real problem)' : ''}
                      </li>
                    ))}
                  </ul>
                </div>
                {c.call.missed.length > 0 && (
                  <div>
                    <p className="font-medium text-foreground">Real problems they missed</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                      {c.call.missed.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-foreground">Their work</h2>
            {c.tasks.map((t) => {
              const chat = byTask.get(t.key) ?? []
              return (
                <article key={t.key} className="space-y-3 rounded-lg border border-border bg-white p-4 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-semibold text-foreground">
                      {t.title}
                      {t.tier ? <span className="font-normal text-muted-foreground"> · {TIER_LABEL[t.tier]} version</span> : null}
                    </h3>
                    <p className="font-semibold text-foreground">{t.score != null ? `${t.score}/100` : 'Not done'}</p>
                  </div>
                  <details>
                    <summary className="cursor-pointer text-muted-foreground">The task they were given</summary>
                    <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{t.instructions}</p>
                  </details>
                  {t.submission ? (
                    <div>
                      <p className="font-medium text-foreground">What they wrote</p>
                      <p className="mt-1 whitespace-pre-wrap rounded-md bg-muted p-3 text-foreground">{t.submission}</p>
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No answer on file.</p>
                  )}
                  {t.aiResponse && (
                    <div>
                      <p className="font-medium text-foreground">What the AI said back to their follow-up</p>
                      <p className="mt-1 whitespace-pre-wrap rounded-md bg-muted p-3 text-muted-foreground">{t.aiResponse}</p>
                    </div>
                  )}
                  {t.feedback && (
                    <p className="text-muted-foreground">
                      <span className="font-medium text-foreground">Grader&apos;s note: </span>
                      {t.feedback}
                    </p>
                  )}
                  {t.key in WORKSPACE_TASK_LABEL && (
                    <details>
                      <summary className="cursor-pointer text-muted-foreground">
                        {chat.length === 0
                          ? 'They did not use the built-in AI on this task'
                          : `Their chat with the built-in AI (${chat.filter((m) => m.role === 'user').length} message${chat.filter((m) => m.role === 'user').length === 1 ? '' : 's'})`}
                      </summary>
                      {chat.length > 0 && (
                        <ol className="mt-2 space-y-2">
                          {chat.map((m, i) => (
                            <li
                              key={i}
                              className={m.role === 'user' ? 'rounded-md bg-muted p-3 text-foreground' : 'rounded-md border border-border p-3 text-muted-foreground'}
                            >
                              <p className="mb-1 text-xs font-medium uppercase tracking-wide">{m.role === 'user' ? 'Candidate' : 'AI'}</p>
                              <p className="whitespace-pre-wrap">{m.content}</p>
                            </li>
                          ))}
                        </ol>
                      )}
                    </details>
                  )}
                </article>
              )
            })}
          </section>
        </>
      )}

      {c.aiTools && (c.aiTools.tools.length > 0 || c.aiTools.bestMove) && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-foreground">AI tools they use</h2>
          {c.aiTools.tools.length > 0 && <p className="text-sm text-muted-foreground">{c.aiTools.tools.join(', ')}</p>}
          {c.aiTools.bestMove && c.workShared && (
            <p className="text-sm text-foreground">Their best move, in their words: “{c.aiTools.bestMove}”</p>
          )}
        </section>
      )}

      {c.contestEntries.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-foreground">Your contests</h2>
          <ul className="space-y-1 text-sm">
            {c.contestEntries.map((e) => (
              <li key={e.contestId}>
                <Link href={`/noexperience/employers/contests/${e.contestId}`} className="text-primary underline underline-offset-4">
                  {e.title}
                </Link>{' '}
                <span className="text-muted-foreground">
                  · {e.status === 'SUBMITTED' ? 'entered' : 'invited'}
                  {e.aiScore != null ? ` · scored ${e.aiScore}/100` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
