'use client'

import { useState } from 'react'
import { PreviewShell } from '@/components/candidate/PreviewShell'
import { PageHeader } from '@/components/candidate/PageHeader'
import { Chip } from '@/components/candidate/ui'
import { cn } from '@/lib/utils'

// Two additions to the relocation planner (owner, 2026-12-20), sample data only:
// 1. Where you'd stand out: "Most jobs for you" becomes "Where you'd stand out". Each place says how many of its openings fit the
//    member strongly (their résumé against that city's newest openings for their role) and how many people with their background
//    already live there (BLS employment for their occupation per opening), with one named employer hiring their background.
//    "Best for you" keeps job counts heavily weighted, so "Most jobs" is not lost, only folded in.
// 2. Applying from out of town: under each place, and on every job in a city the member does not live in, what to put for an
//    address, honest answers to the location questions, a note for the recruiter, and who can help locally. We draft; the member
//    copies and sends. We never invent an address or send anything for them.
// Also: the cities in your search as one strip above the list, so choosing several and taking one out is in one place.
// Replaces: the "Most jobs for you" button (folded into Best for you), and the generic "Are you willing to relocate?" answer in the
// apply kit for jobs outside the member's area (the new answers name the city and the move date).

type Filter = 'best' | 'standout' | 'pays' | 'cost'

const PLACES = [
  { code: 'charlotte', name: 'Charlotte, NC', you: 52, strong: 14, perOpening: 410, buys: 11, employer: 'Atrium Health', fact: 'Rent about 27% lower than in Boston.', program: null },
  { code: 'louisville', name: 'Louisville, KY', you: 31, strong: 12, perOpening: 160, buys: 16, employer: 'Humana', fact: 'Rent about 45% lower than in Boston.', program: 'Live in Lou' },
  { code: 'raleigh', name: 'Raleigh, NC', you: 46, strong: 9, perOpening: 520, buys: 14, employer: 'Red Hat', fact: 'Rent about 38% lower than in Boston.', program: null },
  { code: 'indy', name: 'Indianapolis, IN', you: 33, strong: 10, perOpening: 230, buys: 13, employer: 'Eli Lilly', fact: 'Home prices about 55% lower than in Boston.', program: 'Step Into Life in the Indy Region' },
  { code: 'detroit', name: 'Detroit, MI', you: 24, strong: 5, perOpening: 640, buys: 9, employer: 'Ford', fact: 'Rent about 45% lower than in Boston.', program: 'Make Detroit Home' },
]

const score = (p: (typeof PLACES)[number], f: Filter) =>
  f === 'standout' ? p.strong / p.you - p.perOpening / 5000 : f === 'cost' ? p.buys : f === 'pays' ? (p.program ? p.you : -1) : 10 * Math.log1p(p.you) + 0.6 * p.buys + 8 * (p.strong / p.you)

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="space-y-2 rounded-xl bg-muted/60 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="whitespace-pre-line text-sm text-ink">{text}</p>
      <button type="button" onClick={() => { void navigator.clipboard?.writeText(text); setDone(true) }} className="text-sm font-medium text-brand underline underline-offset-4">
        {done ? '✓ Copied' : 'Copy'}
      </button>
    </div>
  )
}

/** Applying from out of town, for one city. Shared by the planner row and the job page. */
function FromAway({ city, st, job }: { city: string; st: string; job?: { title: string; company: string; recruiter: string | null } }) {
  const when = 'March 2027'
  return (
    <div className="space-y-4">
      <ol className="space-y-4">
        <li className="space-y-2">
          <p className="text-base text-ink"><span className="font-semibold">1. Your address.</span> Many applicant systems filter out addresses too far away. Put the city you are moving to and when, not your street address. Never give an address you do not live at.</p>
          <Copy label="Top of your résumé, in place of your address" text={`${city}, ${st} (relocating ${when})`} />
        </li>
        <li className="space-y-2">
          <p className="text-base text-ink"><span className="font-semibold">2. The location questions.</span> Answer them honestly; a clear yes with a date gets past the filter.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Copy label="Do you live within 50 miles?" text={`Not yet. I am relocating to ${city} by ${when} and can start in person then.`} />
            <Copy label="Are you willing to relocate?" text={`Yes. I am moving to ${city}, ${st} in ${when}, at my own expense.`} />
          </div>
        </li>
        <li className="space-y-2">
          <p className="text-base text-ink"><span className="font-semibold">3. Tell a person.</span> {job?.recruiter ? `${job.recruiter} recruits for this role at ${job.company}.` : 'Send this to the recruiter or hiring manager after you apply. If no one is named, find the talent team for the company on LinkedIn.'}</p>
          <Copy
            label={job ? `Note to ${job.recruiter ?? 'the recruiter'}` : 'Note to a recruiter'}
            text={`I just applied for ${job ? `the ${job.title} role` : 'your [role] opening'}. I am moving to ${city} in ${when}, so my current address may read as out of area. I can interview in person on a week's notice and start once I arrive.`}
          />
          {job?.recruiter && <a href="#" className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink hover:bg-muted">Open an email to {job.recruiter.split(' ')[0]}</a>}
        </li>
        <li className="space-y-1">
          <p className="text-base text-ink"><span className="font-semibold">4. Local help.</span> These are free and open to people moving in.</p>
          <ul className="space-y-1 text-sm text-ink">
            {city === 'Louisville' && <li><a href="#" className="font-medium text-brand underline underline-offset-4">Live in Lou</a>: a local job board where newcomers post a résumé, and volunteer City Champs who answer questions.</li>}
            <li><a href="#" className="font-medium text-brand underline underline-offset-4">KentuckianaWorks</a>: the area&apos;s workforce board and American Job Centers, with free job-search help.</li>
          </ul>
        </li>
      </ol>
      <p className="text-sm text-muted-foreground">Ask about relocation help once you have an offer, not before. Moving date wrong? <a href="#" className="font-medium text-brand underline underline-offset-4">Change it</a></p>
    </div>
  )
}

function Row({ p, rank, f, primary }: { p: (typeof PLACES)[number]; rank: number; f: Filter; primary: boolean }) {
  const [added, setAdded] = useState(p.code === 'louisville')
  const city = p.name.split(',')[0]
  const st = p.name.split(', ')[1]
  const standout = `${p.strong} of the ${p.you} openings fit you strongly, and there are about ${p.perOpening} people with your background here for each opening.`
  return (
    <li className="space-y-3 p-5">
      <div className="space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-display text-xl font-semibold text-ink">
          <span className="text-base font-normal text-muted-foreground">{rank}.</span> {p.name}
          {p.program && <Chip tone="good">Recruits newcomers</Chip>}
        </p>
        {f === 'standout' ? (
          <p className="text-base text-ink"><span className="font-semibold">You&apos;d stand out.</span> <span className="text-muted-foreground">{standout}</span></p>
        ) : (
          <p className="text-base text-ink"><span className="font-semibold">{p.you} openings for you.</span> <span className="text-muted-foreground">{p.strong} fit you strongly, and your pay buys about {p.buys}% more than in Boston.</span></p>
        )}
        <p className="text-sm text-muted-foreground">{f === 'standout' ? `${p.employer} is hiring people with your background here.` : p.fact}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setAdded((a) => !a)} aria-pressed={added}
          className={cn('inline-flex h-10 items-center rounded-full px-5 text-sm font-semibold', added ? 'border border-ink text-ink' : primary ? 'bg-action text-action-foreground' : 'border border-border text-ink hover:bg-muted')}>
          {added ? `✓ ${city} in your search` : `Add ${city} to my search`}
        </button>
        <a href="#" className="text-sm font-medium text-brand underline underline-offset-4">Compare</a>
      </div>
      <details className="text-sm" open={p.code === 'louisville' && f === 'best'}>
        <summary className="cursor-pointer font-medium text-brand underline underline-offset-4">Applying from out of town</summary>
        <div className="mt-3"><FromAway city={city} st={st} /></div>
      </details>
    </li>
  )
}

function SearchStrip() {
  const [cities, setCities] = useState(['Louisville, KY', 'Charlotte, NC', 'Raleigh, NC'])
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
      <span className="font-semibold">In your search:</span>
      <Chip tone="ink">Boston, MA (home)</Chip>
      {cities.map((c) => (
        <span key={c} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1">
          {c}
          <button type="button" aria-label={`Take ${c} out of your search`} onClick={() => setCities((x) => x.filter((y) => y !== c))} className="text-muted-foreground hover:text-ink">✕</button>
        </span>
      ))}
      <span className="text-muted-foreground">{cities.length} of 12 cities. Their jobs show up in Find a job and your daily email.</span>
    </div>
  )
}

export function RelocationStandOut() {
  const [f, setF] = useState<Filter>('best')
  const ranked = [...PLACES].filter((p) => f !== 'pays' || p.program).sort((a, b) => score(b, f) - score(a, f))
  const filters: { key: Filter; label: string }[] = [
    { key: 'best', label: 'Best for you' }, { key: 'standout', label: 'Where you’d stand out' }, { key: 'pays', label: 'Pays you to move' }, { key: 'cost', label: 'Costs less' },
  ]
  return (
    <PreviewShell place="jobs" entry="market" part="local">
      <PageHeader title="Relocation planner" intro="Places where your search goes further, ranked from your role, level, résumé and pay. Costs are compared with Boston, MA." />
      <div className="flex flex-wrap gap-2">
        <a href="#" className="inline-flex h-10 items-center rounded-full bg-ink px-6 text-sm font-semibold text-white">Places for you</a>
        <a href="#" className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink">Your places</a>
        <a href="#" className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink">Compare job markets</a>
      </div>
      <SearchStrip />
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Rank places by">
          {filters.map((x) => (
            <button key={x.key} type="button" aria-pressed={f === x.key} onClick={() => setF(x.key)}
              className={cn('inline-flex h-9 items-center rounded-full px-4 text-sm font-medium', f === x.key ? 'bg-ink text-white' : 'border border-border text-ink hover:bg-muted')}>
              {x.label}
            </button>
          ))}
        </div>
        {f === 'standout' && <p className="text-sm text-muted-foreground">Where your résumé fits the most openings, and fewer people with your background compete for each one.</p>}
        <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
          {ranked.map((p, i) => <Row key={`${f}-${p.code}`} p={p} rank={i + 1} f={f} primary={i === 0} />)}
        </ul>
        <p className="text-xs text-muted-foreground">Strong fit: your résumé against the 25 newest openings for your role in each city. People with your background: BLS employment for your occupation in the area, per open role.</p>
      </div>
    </PreviewShell>
  )
}

// The same help on a job page, for a job in a city the member does not live in.
export function JobFromAway() {
  return (
    <PreviewShell place="jobs" entry="find">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Humana · Louisville, KY · On site</p>
        <h1 className="font-display text-3xl font-semibold text-ink">Director of Operations</h1>
        <p className="text-base text-ink"><span className="font-semibold">Strong fit.</span> <span className="text-muted-foreground">You have run operations teams of this size in health care.</span></p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <a href="#" className="inline-flex h-11 items-center rounded-full bg-action px-7 text-base font-semibold text-action-foreground">Apply</a>
        <a href="#" className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink">Save</a>
      </div>
      <section aria-labelledby="away" className="space-y-3 rounded-2xl border border-border p-5">
        <h2 id="away" className="font-display text-xl font-semibold text-ink">This job is in Louisville. You live in Boston.</h2>
        <p className="text-base text-muted-foreground">On-site roles often screen out applicants from far away before a person reads the résumé. Four things keep you in the running.</p>
        <FromAway city="Louisville" st="KY" job={{ title: 'Director of Operations', company: 'Humana', recruiter: 'Dana Whitfield' }} />
      </section>
    </PreviewShell>
  )
}
