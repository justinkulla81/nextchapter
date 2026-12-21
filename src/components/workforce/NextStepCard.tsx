// A layoff's "Next step" (src/lib/workforce/ai-retraining.ts): 2-3 local occupations close to the affected work with their open
// jobs, and a short retraining option from the organization's catalog. Staff see it on the layoff to-do and in the industry kit,
// with the retraining seat's price; the public landing page shows it with no price and no employer.

import Link from 'next/link'
import { BAND_LABEL } from '@/lib/skills/ai-exposure'
import { SEAT_PRICE_TEXT, nextStepWhy, retrainingText, roleJobsHref, type NextStep } from '@/lib/workforce/ai-retraining'

const n0 = (n: number) => Math.round(n).toLocaleString('en-US')

export function NextStepCard({ step, region, home, boardHref, audience, linkClass = 'text-primary underline-offset-2 hover:underline' }: {
  step: NextStep
  region: string
  home: { city: string; state: string } | null
  /** The region's job board, when the region has one. */
  boardHref: string | null
  audience: 'staff' | 'public'
  linkClass?: string
}) {
  if (!step.targets.length) {
    return audience === 'staff'
      ? <p className="text-sm text-muted-foreground">Next step: none of {region}’s open jobs are in this work or work close to it today.</p>
      : null
  }
  const staff = audience === 'staff'
  return (
    <div className={staff ? 'space-y-2 rounded-md border border-sky-200 bg-sky-50/60 p-3 dark:border-sky-900 dark:bg-sky-950/20' : 'space-y-3'}>
      {staff && <p className="text-sm font-semibold">Next step for these workers</p>}
      <ul className="space-y-1 text-sm">
        {step.targets.map((t) => (
          <li key={t.soc}>
            <Link prefetch={false} href={roleJobsHref(t.title, home)} className={`${linkClass} font-medium first-letter:uppercase`}>
              {n0(t.open)} {t.title} {t.open === 1 ? 'job' : 'jobs'}
            </Link>
            <span className="text-muted-foreground">
              {' · '}
              {t.same ? 'the same work' : `close to ${t.from.title}${t.shared.length ? `: both use ${t.shared.join(' and ').toLowerCase()}` : ''}`}
              {t.band ? ` · ${BAND_LABEL[t.band].toLowerCase()} AI exposure` : ''}
            </span>
          </li>
        ))}
      </ul>
      {step.retraining && (
        <p className="text-sm">
          <span className="font-medium">{staff ? 'Retraining seat:' : 'A short course to get there:'}</span> {retrainingText(step.retraining)}.{' '}
          <span className="text-muted-foreground">{step.retraining.reason}</span>
          {staff && <span className="block text-xs text-muted-foreground">{SEAT_PRICE_TEXT}</span>}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {nextStepWhy(step)}
        {boardHref && <> <Link prefetch={false} href={boardHref} className="underline">Every job on the {region} board</Link>.</>}
      </p>
    </div>
  )
}
