// The grant Home (src/lib/workforce/grant-home.ts): one line and one primary action, then three parts only: grant progress, what
// needs you, the next state report. Everything else is under "More", closed. No reads here: the screen (screens-grant-home.tsx)
// and the dev preview (src/app/dev-preview/grant-home) hand it what to show.

import type { ReactNode } from 'react'
import { PortalHomeLink } from '@/components/partners/PortalHomeLink'
import { PortalHomeMore, PortalNeeds, type NeedsItem } from '@/components/partners/PortalHome'
import { GoalBar } from './GrantProgramView'
import { GrantHomeLink, GrantHomeViewed } from './GrantHomeTrack'
import { daysLeftText, dueText, type GrantHomeAction, type NextGrantReport } from '@/lib/workforce/grant-home'
import type { GrantProgramReport } from '@/lib/workforce/grant-program'

const SampleTag = () => <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">Sample</span>
const linkCls = 'text-sm font-semibold text-[color:var(--portal,var(--ink))] underline underline-offset-4'
const day = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))

/** Part 1. `report`: the loaded report; null when it could not be built; 'loading' while it is being read. */
/** `reportLink`: false when the page's primary action already opens the report. */
export function GrantProgress({ report, name, start, reportHref, institutionId, now, reportLink = true }: { report: GrantProgramReport | null | 'loading'; name: string; start: string; reportHref: string; institutionId: string; now: Date; reportLink?: boolean }) {
  const beforeStart = now.getTime() < new Date(`${start}T00:00:00Z`).getTime()
  return (
    <section aria-labelledby="grant-progress" aria-busy={report === 'loading'} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="grant-progress" className="flex flex-wrap items-center gap-2 font-display text-xl font-semibold text-ink">
          {name}: since the grant began
          {report && report !== 'loading' && report.sample && <SampleTag />}
        </h2>
        {reportLink && (
          <GrantHomeLink href={reportHref} institutionId={institutionId} action="open_grant_report" className={linkCls}>
            Open the state grant report
          </GrantHomeLink>
        )}
      </div>
      {report === 'loading' ? (
        <div className="grid gap-3 sm:grid-cols-2" role="status" aria-label="Counting the grant’s progress">
          {[0, 1].map((i) => <div key={i} className="h-36 animate-pulse rounded-lg border border-border bg-muted/50" />)}
        </div>
      ) : report === null ? (
        <p role="alert" className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          The grant’s progress could not be counted just now. Reload the page in a minute, or open the state grant report.
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <GoalBar g={report.goals.applications} />
            <GoalBar g={report.goals.leads} />
          </div>
          {report.sample ? (
            <p className="text-xs text-muted-foreground">Sample figures: this demo shows made-up counts so you can see what the {report.name} report will hold.</p>
          ) : beforeStart ? (
            <p className="text-xs text-muted-foreground">The grant begins {day(start)}. Counts start then; no count under 10 is shown.</p>
          ) : (
            <p className="text-xs text-muted-foreground">No count under 10 is shown, the same rule as the report to the state.</p>
          )}
        </>
      )}
    </section>
  )
}

/** Part 3: which report is next, when it is due, and its draft. */
export function NextReport({ next, pdfHref, institutionId, sample }: { next: NextGrantReport; pdfHref: string; institutionId: string; sample: boolean }) {
  return (
    <section aria-labelledby="next-report" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-white p-5">
      <div className="min-w-0 space-y-1">
        <h2 id="next-report" className="font-display text-xl font-semibold text-ink">Next state report</h2>
        <p className="font-semibold text-ink">{next.period.label}</p>
        <p className={next.overdue ? 'text-sm font-medium text-destructive' : 'text-sm text-muted-foreground'}>
          Due {dueText(next.period)} · {daysLeftText(next)}
        </p>
        {sample && <p className="text-xs text-muted-foreground">The dates are the grant’s own; the draft carries this demo’s sample figures, marked Sample.</p>}
      </div>
      <GrantHomeLink
        href={pdfHref}
        download
        institutionId={institutionId}
        action="download_draft_pdf"
        className="shrink-0 rounded-lg border border-ink/15 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        Download the draft (PDF)
      </GrantHomeLink>
    </section>
  )
}

export function GrantHomeView({ institutionId, intro, primary, progress, needs, next, pdfHref, sample, more, moreLabel }: {
  institutionId: string
  intro: ReactNode
  primary: GrantHomeAction
  progress: ReactNode
  needs: NeedsItem[]
  next: NextGrantReport
  pdfHref: string
  sample: boolean
  more: ReactNode
  moreLabel: string
}) {
  const also = { event: 'grant_home_action_clicked', props: { institutionId } }
  return (
    <div className="space-y-8">
      <GrantHomeViewed institutionId={institutionId} sample={sample} needs={needs.length} />
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-2xl space-y-1 text-base text-muted-foreground">{intro}</div>
        <PortalHomeLink
          href={primary.href}
          portal="workforce"
          item={primary.key}
          also={also}
          className="nc-action inline-flex h-11 shrink-0 items-center rounded-lg px-5 text-sm font-semibold shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {primary.label}
        </PortalHomeLink>
      </div>
      {progress}
      <PortalNeeds portal="workforce" items={needs} also={also} empty="Nothing needs you this week. The state grant report is up to date as people sign up and apply." />
      <NextReport next={next} pdfHref={pdfHref} institutionId={institutionId} sample={sample} />
      <PortalHomeMore label={moreLabel}>{more}</PortalHomeMore>
    </div>
  )
}
