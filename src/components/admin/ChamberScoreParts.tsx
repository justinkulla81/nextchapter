'use client'

import { Fragment, useId, useState, type ReactNode } from 'react'
import { posthog } from '@/lib/posthog/client'
import type { FitBreakdown } from '@/components/admin/FitScoreBadge'

type Part = NonNullable<NonNullable<FitBreakdown>['parts']>[number]

/** Each part of a chamber's lead score in plain view: points out of its maximum, a bar, and the note that says why. */
export function ScorePartsList({ parts }: { parts: Part[] }) {
  if (!parts.length) return <p className="text-sm text-muted-foreground">Not scored yet: the chamber-prospects job scores every chamber weekly.</p>
  return (
    <ul className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
      {parts.map((p) => {
        const share = p.max ? Math.max(0, Math.min(1, p.points / p.max)) : 0
        return (
          <li key={p.key} className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="w-36 shrink-0 font-medium">{p.label}</span>
              <span className="w-14 shrink-0 tabular-nums">{p.points}/{p.max}</span>
              <span className="h-1.5 w-20 shrink-0 overflow-hidden rounded bg-muted" aria-hidden="true">
                <span className="block h-full bg-foreground/60" style={{ width: `${Math.round(share * 100)}%` }} />
              </span>
              {!p.known && <span className="rounded bg-muted px-1 text-xs text-muted-foreground">unknown, half points</span>}
            </div>
            <p className="mt-0.5 break-words text-muted-foreground">{p.note}</p>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * One chamber row of the list and, under it, its score's parts. The score button opens and closes them (keyboard and screen
 * reader friendly: a real button with aria-expanded and aria-controls).
 */
export function ChamberScoreRow({ chamberId, score, breakdown, colSpan, defaultOpen = false, children }: {
  chamberId: string; score: number | null; breakdown: FitBreakdown; colSpan: number; defaultOpen?: boolean; children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  const parts = breakdown?.parts ?? []
  const tone = score == null ? 'bg-muted text-muted-foreground' : score >= 75 ? 'bg-success/15 text-success' : score >= 55 ? 'bg-warning/15 text-warning' : 'bg-muted text-muted-foreground'
  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next) posthog.capture('chamber_score_parts_opened', { chamberId, score, unknownParts: parts.filter((p) => !p.known).length })
  }
  return (
    <Fragment>
      <tr className="border-b border-border last:border-0 hover:bg-muted/30">
        <td className="px-3 py-2 align-top">
          {score == null ? (
            <span className="text-muted-foreground" title="Not scored yet: the weekly chamber-prospects job scores it">—</span>
          ) : (
            <button type="button" onClick={toggle} aria-expanded={open} aria-controls={id} aria-label={`Score ${Math.round(score)}: ${open ? 'hide' : 'show'} its parts`}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${tone}`}>{Math.round(score)}</span>
              <span className="text-xs text-muted-foreground underline">{open ? 'Hide why' : 'Why'}</span>
            </button>
          )}
        </td>
        {children}
      </tr>
      <tr id={id} hidden={!open} className="border-b border-border bg-muted/20">
        <td colSpan={colSpan} className="px-3 py-3">
          <ScorePartsList parts={parts} />
        </td>
      </tr>
    </Fragment>
  )
}
