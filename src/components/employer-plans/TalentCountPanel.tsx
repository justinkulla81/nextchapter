'use client'

import Link from 'next/link'
import { Users } from 'lucide-react'
import { posthog } from '@/lib/posthog/client'

// A Free member employer's view of the people who share with hiring companies: the count, and the way to see who they are
// (the plan page, where Hiring is the next plan to ask for). Owner decision, 2026-12-21.

export function TalentCountPanel(props: { line: string; planHref: string; companyId: string; orgId: string; count: number; planLabel: string; previewNote?: string | null }) {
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
        These are people who chose to share their profile with hiring companies. On {props.planLabel} you see who they are and can ask each one for an introduction; they say yes or no, and you see their email only if they say yes.
      </p>
      <Link
        href={props.planHref}
        onClick={() => posthog.capture('employer_talent_upgrade_clicked', { companyId: props.companyId, orgId: props.orgId, count: props.count })}
        className="inline-flex h-10 items-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground"
      >
        See who they are
      </Link>
    </section>
  )
}
