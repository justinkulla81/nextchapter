'use client'

// The Complete package in the portal (src/lib/regions/plan-items.ts): a quiet "Complete" label on Complete parts (a demo, or a
// real organization without Complete), the short preview a real organization without Complete sees in place of a Complete report or
// page, and the plan page's links. The label is grey text on a thin border: not the accent colour (it is not an action) and not
// greyed out (the part works).

import { useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'

export function CompleteTag({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground', className)}>
      Complete
    </span>
  )
}

const askHref = (email: string, orgName: string, label: string) =>
  `mailto:${email}?subject=${encodeURIComponent(`Complete for ${orgName}: ${label}`)}`

/** In place of a Complete report or page: what it is, one line on what it does, and "Part of Complete — ask us". */
export function CompletePreview({ orgId, orgName, item, label, line, email, planHref }: {
  orgId: string; orgName: string; item: string; label: string; line: string; email: string; planHref: string | null
}) {
  useEffect(() => {
    posthog.capture('complete_preview_viewed', { orgId, item })
  }, [orgId, item])
  return (
    <section aria-labelledby={`cp-${item}`} className="max-w-2xl space-y-3 rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={`cp-${item}`} className="text-xl font-semibold">{label}</h2>
        <CompleteTag />
      </div>
      <p className="text-sm">{line}</p>
      <p className="text-sm text-muted-foreground">
        Part of Complete —{' '}
        <a
          href={askHref(email, orgName, label)}
          onClick={() => posthog.capture('complete_ask_clicked', { orgId, item, from: 'preview' })}
          className="font-medium text-foreground underline underline-offset-2"
        >
          ask us
        </a>
        {planHref && (
          <>
            {' · '}
            <Link href={planHref} className="underline underline-offset-2">See your plan</Link>
          </>
        )}
      </p>
    </section>
  )
}

/** A short "part of Complete" line inside an Essentials report (a Complete column or section that is not shown). */
export function CompleteAskLine({ orgId, orgName, item, label, text, email }: { orgId: string; orgName: string; item: string; label: string; text: string; email: string }) {
  return (
    <p className="text-xs text-muted-foreground">
      {text} Part of Complete —{' '}
      <a href={askHref(email, orgName, label)} onClick={() => posthog.capture('complete_ask_clicked', { orgId, item, from: 'report' })} className="font-medium text-foreground underline underline-offset-2">
        ask us
      </a>
    </p>
  )
}

/** A Complete item on the plan page: opening it is counted (plan_complete_item_viewed). */
export function PlanCompleteLink({ href, orgId, item, children }: { href: string; orgId: string; item: string; children: ReactNode }) {
  return (
    <Link href={href} onClick={() => posthog.capture('plan_complete_item_viewed', { orgId, item })} className="font-medium text-foreground underline-offset-2 hover:underline">
      {children}
    </Link>
  )
}

/** The plan page's ask, counted. */
export function PlanAskLink({ email, orgId, orgName }: { email: string; orgId: string; orgName: string }) {
  return (
    <a
      href={`mailto:${email}?subject=${encodeURIComponent(`Complete for ${orgName}`)}`}
      onClick={() => posthog.capture('complete_ask_clicked', { orgId, item: 'plan', from: 'plan' })}
      className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
    >
      Ask us about Complete
    </a>
  )
}
