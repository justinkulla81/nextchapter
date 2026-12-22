import Link from 'next/link'
import { CopyBox } from '@/components/admin/CopyBox'
import { DEAL_TYPE_LABELS, type DealScore } from '@/lib/crm/lead-score/core'
import { leadScript, nextStepFor } from '@/lib/crm/lead-score/scripts'
import { isHunterSourced } from '@/lib/mailing/warm-rules'

/**
 * The lead brief at the top of an organization page (act on this): who they are and why now, the key data points from the winning
 * deal type's parts, the best contact, the next step and a template script for that deal type with a Copy button
 * (lead_script_copied). No AI call. An address is shown as emailable only when Hunter called it deliverable and it is not on the
 * do-not-email list; anything else says why it is not emailed (outreach rules, CLAUDE.md).
 */

export interface BriefPerson {
  id: string
  fullName: string
  title: string | null
  email: string | null
  emailVerifiedStatus: string | null
  emailSource: string | null
  warmth: string
  connected: boolean
  suppressed: boolean
  decisionMaker: boolean
}

type EmailState = 'deliverable' | 'unverified' | 'not_deliverable' | 'do_not_email' | 'none'

export function emailState(p: Pick<BriefPerson, 'email' | 'emailVerifiedStatus' | 'suppressed'>): EmailState {
  if (!p.email) return 'none'
  if (p.suppressed) return 'do_not_email'
  const s = (p.emailVerifiedStatus ?? '').toLowerCase()
  if (s === 'deliverable' || s === 'valid') return 'deliverable'
  return s ? 'not_deliverable' : 'unverified'
}

const isWarm = (p: BriefPerson) => !isHunterSourced(p.emailSource) && (p.warmth === 'HOT' || p.warmth === 'WARM' || p.connected)

/** Best contact first: deliverable and warm, deliverable, a decision maker, then anyone. */
export function bestContact(people: BriefPerson[]): BriefPerson | null {
  const rank = (p: BriefPerson) => (emailState(p) === 'deliverable' ? 4 : 0) + (isWarm(p) ? 2 : 0) + (p.decisionMaker ? 1 : 0)
  return [...people].sort((a, b) => rank(b) - rank(a))[0] ?? null
}

const EMAIL_WORDS: Record<EmailState, string> = {
  deliverable: 'Deliverable',
  unverified: 'Not verified yet: check it before writing',
  not_deliverable: 'Not deliverable: not emailed',
  do_not_email: 'Asked not to be emailed',
  none: 'No email on file',
}

export function CrmLeadBrief({ orgId, orgName, context, score, people }: {
  orgId: string
  orgName: string
  /** Who they are, in a line: types, place, focus. */
  context: string
  score: DealScore | null
  people: BriefPerson[]
}) {
  if (!score) {
    return (
      <section aria-label="Lead brief" className="rounded-lg border border-orange/40 bg-orange/5 p-4 text-sm">
        <h2 className="font-semibold">Lead brief</h2>
        <p className="mt-1 text-muted-foreground">{context}</p>
        <p className="mt-2 text-muted-foreground">No deal type scored yet, so there is no brief. It appears after the nightly scoring once this organization has a deal type (an opportunity, a chamber, college, funder, bid or investor record, or its type).</p>
      </section>
    )
  }
  const contact = bestContact(people)
  const state = contact ? emailState(contact) : 'none'
  const points = [...score.parts].filter((p) => p.note && p.max > 0 && !p.note.startsWith('Not known')).sort((a, b) => b.points / b.max - a.points / a.max).slice(0, 4)
  const script = leadScript({ orgName, firstName: contact?.fullName.split(/\s+/)[0] ?? null, dataPoint: points[0]?.note ?? null, score })
  const step = nextStepFor(score, { named: !!contact, emailable: state === 'deliverable' })

  return (
    <section aria-label="Lead brief" className="space-y-3 rounded-lg border border-orange/40 bg-orange/5 p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Lead brief · {DEAL_TYPE_LABELS[score.type]}{score.stage === 'after_award' ? ', after the award' : ''}</h2>
        <span className="text-xs text-muted-foreground">from the stored lead score</span>
      </div>
      <p><span className="font-medium">Who they are:</span> {context}</p>
      {score.why && <p><span className="font-medium">Why now:</span> {score.why}</p>}
      {points.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5">
          {points.map((p, i) => <li key={`${p.label}-${i}`}><span className="font-medium">{p.label}:</span> {p.note}</li>)}
        </ul>
      )}
      <p>
        <span className="font-medium">Best contact:</span>{' '}
        {contact ? (
          <>
            <Link href={`/support/admin/crm/people/${contact.id}`} className="underline">{contact.fullName}</Link>
            {contact.title && <span className="text-muted-foreground">, {contact.title}</span>}
            {' · '}
            {state === 'deliverable' && contact.email
              ? <a href={`mailto:${contact.email}`} className="underline">{contact.email}</a>
              : <span className="text-muted-foreground">{EMAIL_WORDS[state]}</span>}
          </>
        ) : <span className="text-muted-foreground">No one named here yet</span>}
      </p>
      <p><span className="font-medium">Next step:</span> {step}</p>
      <CopyBox label="Script" text={`Subject: ${script.subject}\n\n${script.body}`} kind="lead_script" event="lead_script_copied" props={{ orgId, dealType: score.type, stage: score.stage ?? 'open' }} />
    </section>
  )
}
