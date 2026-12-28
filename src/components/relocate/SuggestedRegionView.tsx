import Link from 'next/link'
import { PageHeader } from '@/components/candidate/PageHeader'
import { ActionLink } from '@/components/candidate/ActionLink'
import { payLine, promptCopy, type PromptSource, type RegionMatch } from '@/lib/regions/relocation-prompt'
import { SuggestedNotInterested, SuggestedOptIn } from './SuggestedRegionClient'

export interface SuggestedJob {
  id: string
  title: string
  company: string
  pay: string | null
  /** "Like $72k–$88k in Chicago". */
  payThere: string | null
  href: string
  external: boolean
}

// The page a "Suggested on NextChapter" prompt opens (/dashboard/relocate/<region>), per docs/candidate-redesign.md: one headline,
// one primary action (Let <org> help with my move), two sections (the jobs that fit, the help with moving), every claim says why.
export function SuggestedRegionView({
  match, source, jobs, boardHref, newcomersHref, optIn, notInterested, preview = false,
}: {
  match: RegionMatch
  source: PromptSource
  jobs: SuggestedJob[]
  boardHref: string
  newcomersHref: string | null
  optIn: (intent: string) => Promise<{ ok: true; next: string } | { ok: false; error: string }>
  notInterested: () => Promise<{ ok: boolean }>
  preview?: boolean
}) {
  const copy = promptCopy(match, source)
  const ev = { region: match.region, orgId: match.orgId, source, occupation: match.occupation }
  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader title={`${match.town} is hiring in ${match.occupation}`} intro={payLine(match)} />

      <section aria-labelledby="fit-jobs" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="fit-jobs" className="text-lg font-semibold text-ink">
            {match.jobs.toLocaleString('en-US')} open jobs that fit you
          </h2>
          <p className="text-sm text-muted-foreground">Scored against your profile, the same way as your job matches.</p>
        </div>
        {jobs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">The jobs are on the board below.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-white">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-ink">
                    {j.title} <span className="font-normal text-muted-foreground">· {j.company}</span>
                  </p>
                  {j.pay && (
                    <p className="text-sm text-ink">
                      {j.pay}
                      {j.payThere && <span className="text-muted-foreground"> · {j.payThere}</span>}
                    </p>
                  )}
                </div>
                <ActionLink href={j.href} external={j.external} event="relocation_prompt_job_opened" props={{ ...ev, jobId: j.id }}>
                  See the job
                </ActionLink>
              </li>
            ))}
          </ul>
        )}
        <ActionLink href={boardHref} kind="text" event="relocation_prompt_board_opened" props={ev}>
          See all {match.jobs.toLocaleString('en-US')} on the {match.regionName} board
        </ActionLink>
      </section>

      <section aria-labelledby="move-help" className="space-y-4 rounded-2xl border border-paper-edge bg-paper p-5 sm:p-7">
        <div className="space-y-1.5">
          <h2 id="move-help" className="font-display text-2xl font-semibold tracking-tight text-ink">Help with your move from {match.orgName}</h2>
          <p className="max-w-2xl text-base text-ink">
            {match.orgName} helps people who move to {match.regionName}: introductions to employers hiring there, and the local programs for newcomers.{' '}
            {newcomersHref && (
              <Link href={newcomersHref} className="font-medium text-brand underline underline-offset-4">
                What it offers newcomers
              </Link>
            )}
          </p>
        </div>
        <SuggestedOptIn orgName={match.orgName} region={match.region} source={source} action={optIn} preview={preview} />
        <p className="max-w-2xl text-sm text-muted-foreground">
          {match.orgName} sees your name and email. On the next screen you choose whether it sees anything more. Nothing is shared until you press the button.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <SuggestedNotInterested label={copy.notInterestedLabel} region={match.region} source={source} action={notInterested} preview={preview} />
        <details className="group">
          <summary className="cursor-pointer list-none text-sm font-medium text-brand underline underline-offset-4 [&::-webkit-details-marker]:hidden">Why am I seeing this?</summary>
          <p className="mt-2 max-w-md rounded-lg bg-muted/60 p-3 text-sm text-ink">{copy.whyDetail}</p>
        </details>
      </div>
    </div>
  )
}
