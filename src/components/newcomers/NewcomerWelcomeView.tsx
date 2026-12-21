import type { ReactNode } from 'react'
import { InstitutionMark } from '@/components/higher-ed/InstitutionMark'
import { readableTextOn } from '@/lib/higher-ed/branding'
import type { PublishedView } from '@/lib/newcomers/core'
import { FromCityPicker, IncentiveLink, NewcomerIntroForm, NewcomerPageViewed, type IntroResult } from './NewcomerClient'

/** One place's figures for the comparison. Any figure we do not have is null and its line is left out. */
export interface PlaceFigures {
  name: string
  /** BEA all-items price parity, US = 100. */
  rpp: number | null
  rent: number | null
  home: number | null
  /** Median white-collar pay (BLS OEWS), and the same after a year of owning the median home and local prices (national dollars). */
  payMed: number | null
  payAdj: number | null
}

export interface NewcomerWelcomeProps {
  org: { id: string; name: string; logoUrl: string | null; accentColor: string | null }
  regionName: string
  view: PublishedView
  here: PlaceFigures | null
  from: PlaceFigures | null
  fromCbsa: string | null
  options: { code: string; name: string }[]
  sources: string
  intro: (input: { name: string; email: string; note: string; fromCbsa: string | null; website: string }) => Promise<IntroResult>
  signedIn?: { name: string | null; email: string | null } | null
  /** The one registration ask (NextStepBox) for public visitors; omitted when signed in. */
  ask?: ReactNode
}

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
const pct = (a: number, b: number) => Math.round((a / b - 1) * 100)
const diff = (d: number, more = 'higher', less = 'lower') => (d === 0 ? 'about the same' : `${Math.abs(d)}% ${d > 0 ? more : less}`)

/** Plain lines comparing the region with the mover's city; each says what it rests on. */
export function compareLines(here: PlaceFigures, from: PlaceFigures | null): string[] {
  const out: string[] = []
  if (from) {
    if (here.rpp && from.rpp) out.push(`Everyday prices: ${diff(pct(here.rpp, from.rpp))} than in ${from.name}.`)
    if (here.rent && from.rent) out.push(`Typical rent: ${usd(here.rent)} a month, against ${usd(from.rent)} in ${from.name}.`)
    if (here.home && from.home) out.push(`Typical home value: ${usd(here.home)}, against ${usd(from.home)} in ${from.name}.`)
    if (here.payMed && from.payMed) out.push(`Median white-collar pay: ${usd(here.payMed)}, against ${usd(from.payMed)} in ${from.name}.`)
    if (here.payAdj && from.payAdj) out.push(`Pay left after owning the median home and local prices: ${usd(here.payAdj)} here, ${usd(from.payAdj)} in ${from.name}.`)
  } else {
    if (here.rent) out.push(`Typical rent: ${usd(here.rent)} a month.`)
    if (here.home) out.push(`Typical home value: ${usd(here.home)}.`)
    if (here.payMed) out.push(`Median white-collar pay: ${usd(here.payMed)}.`)
  }
  return out
}

/** The headline figure: what the move does to pay after housing, when we have it for both places. */
function headlineFigure(here: PlaceFigures, from: PlaceFigures | null): string | null {
  if (!from?.payAdj || !here.payAdj) return null
  const d = Math.round(here.payAdj - from.payAdj)
  if (Math.abs(d) < 500) return `Pay after housing works out about the same as in ${from.name}.`
  return `Pay after housing runs about ${usd(Math.abs(d))} a year ${d > 0 ? 'more' : 'less'} here than in ${from.name}.`
}

// The mover-facing welcome page (owner, 2026-12-21): the organization's published incentives and resources by level, cost of
// living and pay after housing next to the mover's city, its newcomer links, and "Talk to <org>". Three sections; the one
// registration ask (NextStepBox) closes the page for public visitors.
export function NewcomerWelcomeView(p: NewcomerWelcomeProps) {
  const accent = p.org.accentColor ?? '#2e7d5b'
  const lines = p.here ? compareLines(p.here, p.from) : []
  const figure = p.here ? headlineFigure(p.here, p.from) : null
  const published = p.view.incentives.reduce((n, g) => n + g.items.length, 0) + p.view.links.length
  return (
    <div className="min-h-screen bg-background" style={{ ['--primary' as string]: accent, ['--primary-foreground' as string]: readableTextOn(accent) }}>
      <NewcomerPageViewed orgId={p.org.id} fromCbsa={p.fromCbsa} published={published} />
      <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
        <div className="flex items-center gap-3">
          <InstitutionMark name={p.org.name} logoUrl={p.org.logoUrl} />
          <p className="font-semibold">{p.org.name}</p>
        </div>
        <header className="space-y-2">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">Moving to {p.regionName}</h1>
          <p className="text-base text-muted-foreground">
            What it costs to live here next to where you live now, the help on offer for people who move, and a person at {p.org.name} to talk to.
          </p>
          <a href="#talk" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-base font-semibold text-primary-foreground hover:brightness-95">
            Talk to {p.org.name}
          </a>
        </header>

        <section aria-labelledby="compare-h" className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 id="compare-h" className="text-lg font-semibold text-ink">
            {p.from ? `${cap(p.regionName)} next to ${p.from.name}` : `What it costs to live in ${p.regionName}`}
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

        <section aria-labelledby="help-h" className="space-y-4">
          <h2 id="help-h" className="text-lg font-semibold text-ink">
            Help for people who move here
          </h2>
          {p.view.incentives.length === 0 ? (
            <p className="text-base text-muted-foreground">{p.org.name} has not listed incentives yet. Ask them below what is on offer for your situation.</p>
          ) : (
            p.view.incentives.map((g) => (
              <div key={g.level} className="space-y-2">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</h3>
                <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
                  {g.items.map((i) => (
                    <li key={i.id} className="space-y-1 p-4">
                      <p className="text-base font-semibold text-ink">
                        {i.url ? (
                          <IncentiveLink href={i.url} orgId={p.org.id} itemId={i.id} level={i.level} kind={i.kind}>
                            {i.title}
                          </IncentiveLink>
                        ) : (
                          i.title
                        )}
                      </p>
                      {i.amount && <p className="text-base text-ink">{i.amount}</p>}
                      {i.whoQualifies && <p className="text-sm text-muted-foreground">Who qualifies: {i.whoQualifies}</p>}
                      {i.verifiedOn && <p className="text-xs text-muted-foreground">Checked {fmtDay(i.verifiedOn)}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>

        <section id="talk" aria-labelledby="talk-h" className="scroll-mt-6 space-y-4 rounded-2xl border border-border bg-white p-5">
          <h2 id="talk-h" className="text-lg font-semibold text-ink">
            Talk to {p.org.name}
          </h2>
          {p.view.links.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Start with these, then ask for an introduction.</p>
              <ul className="space-y-1">
                {p.view.links.map((l) => (
                  <li key={l.id} className="text-base">
                    <IncentiveLink href={l.url!} orgId={p.org.id} itemId={l.id} level={l.level} kind={l.kind}>
                      {l.title}
                    </IncentiveLink>
                    {l.whoQualifies && <span className="text-muted-foreground"> · {l.whoQualifies}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-base text-ink">Tell {p.org.name} what you do and when you plan to move. Someone on their team writes back by email.</p>
          <NewcomerIntroForm orgName={p.org.name} orgId={p.org.id} fromCbsa={p.fromCbsa} action={p.intro} signedInName={p.signedIn?.name} signedInEmail={p.signedIn?.email} />
        </section>

        {p.ask}
      </main>
    </div>
  )
}

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
