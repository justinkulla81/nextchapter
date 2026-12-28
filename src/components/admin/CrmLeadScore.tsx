'use client'

import { useId, useState } from 'react'
import { posthog } from '@/lib/posthog/client'
import { BAND_LABELS, DEAL_TYPE_LABELS, type DealScore, type DealType, type LeadBand } from '@/lib/crm/lead-score/core'

/**
 * The one lead score on an organization page: the best deal type's score with its band in words, the lead type, a chip per other
 * deal type, and a "Why" button that opens the chosen type's parts. Every list reads the same stored score
 * (CrmOrganization.leadScore). Priority, how urgent the next step is, is shown apart from it.
 */

export const BAND_CLASS: Record<LeadBand, string> = {
  hot: 'bg-success/15 text-success',
  warm: 'bg-warning/15 text-warning',
  cool: 'bg-muted text-foreground',
  cold: 'bg-muted text-muted-foreground',
}

export function CrmLeadScore({ orgId, scores, scoredAt, estimate = false, priority }: {
  orgId: string
  scores: DealScore[]
  /** ISO date of the nightly run that stored it. */
  scoredAt: string | null
  /** Not stored yet: worked out from what this page loaded. */
  estimate?: boolean
  priority: number | null
}) {
  const [open, setOpen] = useState<DealType | null>(null)
  const id = useId()
  const best = scores[0]
  const toggle = (type: DealType) => {
    const next = open === type ? null : type
    setOpen(next)
    if (next) posthog.capture('lead_score_parts_opened', { orgId, dealType: type, score: scores.find((s) => s.type === type)?.score ?? null, estimate })
  }
  const shown = open ? scores.find((s) => s.type === open) : undefined

  return (
    <section aria-label="Lead score" className="w-full rounded-lg border border-border p-4 sm:w-96">
      {!best ? (
        <div>
          <p className="text-sm font-semibold">Lead score: not scored yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {scoredAt
              ? 'No deal type fits it yet: it is not an employer, workforce partner, college, funder, RFP issuer or investor on our records. Add an opportunity or set its type to score it.'
              : 'The nightly scoring (crm-scores) fills this in for every organization with a person, a deal or a linked record.'}
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <span className={`flex h-12 min-w-12 items-center justify-center rounded-lg px-2 text-2xl font-semibold tabular-nums ${BAND_CLASS[best.band]}`}>
              {Math.round(best.score)}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">{BAND_LABELS[best.band]} · {DEAL_TYPE_LABELS[best.type]}{best.stage === 'after_award' ? ' (after the award)' : ''}</p>
              <p className="text-xs text-muted-foreground">
                Lead score {Math.round(best.score)}/100 from the {best.source}
                {estimate ? ' · estimate from this page, not stored yet' : scoredAt ? ` · scored ${new Date(scoredAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}
              </p>
            </div>
          </div>
          {best.why && <p className="mt-2 text-xs">{best.why}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Score by deal type">
            {scores.map((s) => (
              <button
                key={s.type}
                type="button"
                onClick={() => toggle(s.type)}
                aria-expanded={open === s.type}
                aria-controls={id}
                className={`rounded-full border px-2.5 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${open === s.type ? 'border-foreground' : 'border-border hover:bg-muted'}`}
              >
                {s === best ? 'Why' : `${DEAL_TYPE_LABELS[s.type]} ${Math.round(s.score)}`}
              </button>
            ))}
          </div>
          {shown && (
            <div id={id} className="mt-3 border-t border-border pt-3">
              <p className="text-xs font-semibold">{DEAL_TYPE_LABELS[shown.type]}: {Math.round(shown.score)}/100 · {BAND_LABELS[shown.band]}</p>
              <ul className="mt-2 space-y-1.5 text-xs">
                {shown.parts.map((p, i) => (
                  <li key={`${p.label}-${i}`}>
                    <div className="flex justify-between gap-2"><span className="font-medium">{p.label}</span>{p.max > 0 && <span className="tabular-nums text-muted-foreground">{p.points}/{p.max}</span>}</div>
                    {p.max > 0 && <div className="mt-0.5 h-1 rounded bg-muted"><div className="h-1 rounded bg-foreground/60" style={{ width: `${Math.min(100, (p.points / p.max) * 100)}%` }} /></div>}
                    {p.note && <p className="mt-0.5 text-muted-foreground">{p.note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <p className="mt-3 text-xs text-muted-foreground" title="How urgent the next step is: deadlines, promised follow-ups, replies. A different number from the lead score.">
        Priority {priority != null ? Math.round(priority) : 'not set'} · how urgent the next step is, not the lead score
      </p>
    </section>
  )
}

/** A small lead score badge for lists: the score, its band colour and the lead type in the title. */
export function LeadScoreBadge({ score, dealType }: { score: number | null | undefined; dealType: string | null | undefined }) {
  if (score == null) return <span className="text-muted-foreground" title="Not scored yet: the nightly scoring fills it in">—</span>
  const band: LeadBand = score >= 60 ? 'hot' : score >= 40 ? 'warm' : score >= 20 ? 'cool' : 'cold'
  const label = dealType && dealType in DEAL_TYPE_LABELS ? DEAL_TYPE_LABELS[dealType as DealType] : null
  return (
    <span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${BAND_CLASS[band]}`} title={`Lead score ${Math.round(score)}: ${BAND_LABELS[band]}${label ? ` · ${label}` : ''}`}>
      {Math.round(score)}{label ? <span className="ml-1 font-normal">{label}</span> : null}
    </span>
  )
}
