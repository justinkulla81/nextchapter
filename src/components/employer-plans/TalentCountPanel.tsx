'use client'

import Link from 'next/link'
import { Users } from 'lucide-react'
import { posthog } from '@/lib/posthog/client'

// A Free member employer's view of the people who share with hiring companies: the count, and the way to see who they are
// (the plan page, where Hiring is the next plan to ask for). Owner decision, 2026-12-21.

/** `demand`: the line is the region's demand (the match count is under the privacy threshold), not the people who share. */
export function TalentCountPanel(props: { line: string; planHref: string; companyId: string; orgId: string; count: number; planLabel: string; demand?: boolean; previewNote?: string | null }) {
  // Explain the name once: the headline already does when it is the shared count.
  const dossier = props.line.includes('Dossier') ? 'Dossier' : 'Dossier (their candidate profile)'
  return (
    <section aria-labelledby="talent-count" className="max-w-2xl space-y-3 rounded-lg border border-primary/40 bg-card p-6">
      {props.previewNote && (
        <p role="note" className="rounded-md bg-muted px-3 py-2 text-sm">
          {props.previewNote}
        </p>
      )}
      <Users className="size-5 text-muted-foreground" aria-hidden="true" />
      <h2 id="talent-count" className="text-lg font-semibold">
        {props.line}
      </h2>
      <p className="text-sm text-muted-foreground">
        {props.demand
          ? `Counted from the job seekers in the program, never by name. On ${props.planLabel} you see each one who chooses to share their ${dossier} with hiring companies and can ask for an introduction; they say yes or no, and you see their email only if they say yes.`
          : `These are people who chose to share their ${dossier} with hiring companies. On ${props.planLabel} you see who they are and can ask each one for an introduction; they say yes or no, and you see their email only if they say yes.`}
      </p>
      <Link
        href={props.planHref}
        onClick={() => posthog.capture('employer_talent_upgrade_clicked', { companyId: props.companyId, orgId: props.orgId, count: props.count, demand: !!props.demand })}
        className="inline-flex h-10 items-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground"
      >
        {props.demand ? 'See who shares a profile' : 'See who they are'}
      </Link>
    </section>
  )
}
