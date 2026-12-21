import type { ReactNode } from 'react'
import Link from 'next/link'
import { InstitutionMark } from '@/components/higher-ed/InstitutionMark'
import { readableTextOn } from '@/lib/higher-ed/branding'
import { compareLines, headlineFigure, type PlaceFigures } from '@/components/newcomers/NewcomerWelcomeView'
import { FromCityPicker, IncentiveLink } from '@/components/newcomers/NewcomerClient'
import { ComeHomeViewed, FieldPicker } from './ComeHomeClient'
import type { NewcomerItem } from '@/lib/newcomers/core'

export interface ComeHomeJob { id: string; title: string; company: string; pay: string | null }

export interface ComeHomeViewProps {
  org: { id: string; slug: string; name: string; logoUrl: string | null; accentColor: string | null }
  college: string | null
  partnerId: string | null
  campaignLink: string | null
  region: string
  /** The city the jobs are in ("Louisville"). */
  city: string | null
  field: { soc: string; label: string } | null
  /** False when no job in the field is open, so the list is the newest of all. */
  fieldMatched: boolean
  jobs: ComeHomeJob[]
  jobsHref: string | null
  here: PlaceFigures | null
  from: PlaceFigures | null
  fromCbsa: string | null
  options: { code: string; name: string }[]
  sources: string
  incentives: NewcomerItem[]
  /** The one registration ask (ComeHomeSignUpBox). */
  ask: ReactNode
}

// "Come home to <region>" (owner brief, 2026-12-21): a college's alumni who live elsewhere see the region's jobs in their field,
// pay after housing next to where they live now, and the help for people who move here. One headline, one ask (the navy box,
// right under the heading), three sections.
export function ComeHomeView(p: ComeHomeViewProps) {
  const accent = p.org.accentColor ?? '#1f5f8b'
  const lines = p.here ? compareLines(p.here, p.from) : []
  const figure = p.here ? headlineFigure(p.here, p.from) : null
  const where = p.city ? `in ${p.city}` : `in ${p.region}`
  return (
    <div className="min-h-screen bg-background" style={{ ['--primary' as string]: accent, ['--primary-foreground' as string]: readableTextOn(accent) }}>
      <ComeHomeViewed orgId={p.org.id} campaignLink={p.campaignLink} partnerId={p.partnerId} field={p.field?.soc ?? null} fromCbsa={p.fromCbsa} />
      <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
        <div className="flex items-center gap-3">
          <InstitutionMark name={p.org.name} logoUrl={p.org.logoUrl} />
          <p className="font-semibold">
            {p.org.name}
            {p.college && <span className="font-normal text-muted-foreground"> · with {p.college}</span>}
          </p>
        </div>
        <header className="space-y-2">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">Come home to {p.region}</h1>
          <p className="text-base text-muted-foreground">
            {p.college ? `For ${p.college} alumni who live somewhere else. ` : ''}The jobs open {where} in your field, what your pay is worth after housing next to where you live now, and the help on offer when you move back.
          </p>
        </header>
        {p.ask}

        <section aria-labelledby="ch-jobs" className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 id="ch-jobs" className="text-lg font-semibold text-ink">
            {p.field && p.fieldMatched ? `${p.field.label} jobs open ${where}` : `Jobs open ${where}`}
          </h2>
          <FieldPicker value={p.field?.soc ?? null} orgId={p.org.id} campaignLink={p.campaignLink} />
          {p.field && !p.fieldMatched && p.jobs.length > 0 && <p className="text-sm text-muted-foreground">No {p.field.label.toLowerCase()} jobs are open {where} today, so these are the newest of all.</p>}
          {p.jobs.length > 0 ? (
            <ul className="divide-y divide-border rounded-xl border border-border text-sm">
              {p.jobs.map((j) => (
                <li key={j.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
                  <Link prefetch={false} href={`/jobs/${j.id}`} className="font-medium text-brand underline-offset-4 hover:underline">
                    {j.title}
                  </Link>
                  <span className="text-muted-foreground">{[j.company, j.pay].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">The job list is being refreshed. Check back in a few minutes.</p>
          )}
          {p.jobsHref && (
            <p className="text-sm">
              <Link prefetch={false} href={p.jobsHref} className="font-medium text-brand underline underline-offset-4">
                See every job {where}
              </Link>
            </p>
          )}
        </section>

        <section aria-labelledby="ch-pay" className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 id="ch-pay" className="text-lg font-semibold text-ink">
            {p.from ? `${p.region} next to ${p.from.name}` : `What your pay is worth in ${p.region}`}
          </h2>
          <FromCityPicker options={p.options} value={p.fromCbsa} orgId={p.org.id} />
          {figure && <p className="text-xl font-semibold text-ink">{figure}</p>}
          {lines.length > 0 ? (
            <ul className="space-y-1 text-base text-ink">
              {lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">We do not have cost figures for this area yet.</p>
          )}
          <p className="text-xs text-muted-foreground">Sources: {p.sources}. Pay is before tax.</p>
        </section>

        <section aria-labelledby="ch-help" className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 id="ch-help" className="text-lg font-semibold text-ink">
            Help for people who move back
          </h2>
          {p.incentives.length > 0 ? (
            <ul className="space-y-2">
              {p.incentives.map((i) => (
                <li key={i.id} className="text-base">
                  {i.url ? (
                    <IncentiveLink href={i.url} orgId={p.org.id} itemId={i.id} level={i.level} kind={i.kind}>
                      {i.title}
                    </IncentiveLink>
                  ) : (
                    <span className="font-medium">{i.title}</span>
                  )}
                  {(i.amount || i.whoQualifies) && <span className="block text-sm text-muted-foreground">{[i.amount, i.whoQualifies].filter(Boolean).join(' · ')}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{p.org.name} lists its help for newcomers on its welcome page.</p>
          )}
          <p className="text-sm">
            <Link prefetch={false} href={`/i/${p.org.slug}/newcomers${p.fromCbsa ? `?from=${p.fromCbsa}` : ''}`} className="font-medium text-brand underline underline-offset-4">
              See all the help, and check what you qualify for
            </Link>
          </p>
        </section>
        <p className="text-xs text-muted-foreground">powered by NextChapter</p>
      </main>
    </div>
  )
}
