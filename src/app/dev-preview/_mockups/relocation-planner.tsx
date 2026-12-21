'use client'

import { useState } from 'react'
import { PreviewShell } from '@/components/candidate/PreviewShell'
import { PageHeader } from '@/components/candidate/PageHeader'
import { Chip } from '@/components/candidate/ui'
import { InvitePartnerForm } from '@/app/dashboard/supporters/PartnerForms'
import { cn } from '@/lib/utils'

// Relocation planner: Your move plan with a ranked "Places for you" tab first. We suggest places instead of waiting for the member to
// name them: where their own jobs are, what their pay buys, and whether the place recruits newcomers. A partner adds their own work, so
// each place says how it fits both of you. Sample data: the metro names and programs are real (src/lib/relocate/programs.ts, checked
// 2026-12-10); every count and percentage is made up.
// Replaces: the "Add the places you are thinking about" empty intro (the list is never empty now), the "Moving with a partner? Invite
// your partner" line under the places (the invite sits in the header), and the market page's single "Open to a move" switch, which
// becomes a link here.
// Events when wired: relocation_filter_changed { filter }, relocation_toggle_changed { toggle, on }, relocation_place_added
// { metroCode, rank, filter, partnered }, relocation_place_opened { metroCode, rank }, partner_invite_opened { source: 'relocation' }.

type Filter = 'both' | 'jobs' | 'pays' | 'cost'

interface Place {
  code: string
  name: string
  you: number
  them: number
  buys: number
  pays: { program: string; offer: string; forYou: boolean; why: string } | null
  hybrid: number
  miles: number
  fact: string
}

// The member: VP of Operations in Boston, out of work. The partner: Jordan, a registered nurse.
const PLACES: Place[] = [
  { code: 'raleigh', name: 'Raleigh, NC', you: 46, them: 310, buys: 14, pays: null, hybrid: 38, miles: 610, fact: 'Rent about 38% lower than Boston.' },
  { code: 'indy', name: 'Indianapolis, IN', you: 31, them: 420, buys: 27, pays: { program: 'Step Into Life in the Indy Region', offer: 'Perks worth up to $7,500, no cash', forYou: true, why: 'Open to people taking a local job, income $50,000+, moving from outside Indiana.' }, hybrid: 29, miles: 940, fact: 'Home prices about 55% lower than Boston.' },
  { code: 'charlotte', name: 'Charlotte, NC', you: 52, them: 280, buys: 11, pays: null, hybrid: 41, miles: 840, fact: 'More VP of Operations openings than anywhere on this list.' },
  { code: 'louisville', name: 'Louisville, KY', you: 18, them: 260, buys: 24, pays: { program: 'Live in Lou', offer: 'No cash: a local job board, newcomer guides and volunteer City Champs', forYou: true, why: 'Open to anyone thinking of moving to Greater Louisville.' }, hybrid: 24, miles: 960, fact: 'Everyday prices about 12% lower than Boston.' },
  { code: 'detroit', name: 'Detroit, MI', you: 24, them: 350, buys: 21, pays: { program: 'Make Detroit Home', offer: '$1,000 cash and a one-year welcome program', forYou: true, why: 'Has a track for job seekers: income $50,000+, move within 6 months.' }, hybrid: 27, miles: 710, fact: 'Rent about 45% lower than Boston.' },
]

const n = (x: number) => x.toLocaleString('en-US')

function score(p: Place, f: Filter, partnered: boolean) {
  if (f === 'jobs') return p.you
  if (f === 'cost') return p.buys
  if (f === 'pays') return p.pays?.forYou ? 1000 + p.you : -1
  // Best overall: your jobs first, then what pay buys, then (with a partner) their jobs, then a program that recruits you.
  return p.you * 2 + p.buys * 1.5 + (partnered ? p.them / 20 : 0) + (p.pays?.forYou ? 8 : 0)
}

function verdict(p: Place, f: Filter, partnered: boolean, them: string) {
  if (f === 'jobs') return { head: `${p.you} openings for you.`, why: `VP of Operations roles at your level, posted in the last 30 days.` }
  if (f === 'cost') return { head: `Your pay buys about ${p.buys}% more.`, why: 'Same salary, lower prices, rent and home costs than Boston.' }
  if (f === 'pays' && p.pays) return { head: p.pays.offer + '.', why: `${p.pays.program}. ${p.pays.why}` }
  if (partnered) return { head: `Good for both of you.`, why: `${p.you} openings for you and ${n(p.them)} for ${them}, and your pay buys about ${p.buys}% more.` }
  return { head: `${p.you} openings for you.`, why: `And your pay buys about ${p.buys}% more than in Boston.` }
}

const FILTERS: { key: Filter; label: (partnered: boolean) => string }[] = [
  { key: 'both', label: (p) => (p ? 'Best for both of you' : 'Best for you') },
  { key: 'jobs', label: () => 'Most jobs for you' },
  { key: 'pays', label: () => 'Pays you to move' },
  { key: 'cost', label: () => 'Costs less' },
]

const TOGGLES = [
  { key: 'hybrid', label: 'Lots of hybrid and remote roles', test: (p: Place) => p.hybrid >= 30 },
  { key: 'drive', label: 'Within a day’s drive of Boston', test: (p: Place) => p.miles <= 750 },
] as const

function PlaceRow({ p, rank, f, partnered, them, primary }: { p: Place; rank: number; f: Filter; partnered: boolean; them: string; primary: boolean }) {
  const [added, setAdded] = useState(false)
  const [busy, setBusy] = useState(false)
  const v = verdict(p, f, partnered, them)
  const add = () => {
    setBusy(true)
    setTimeout(() => { setAdded((a) => !a); setBusy(false) }, 600)
  }
  return (
    <li className="space-y-2 p-5">
      <div className="space-y-3">
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2 font-display text-xl font-semibold text-ink">
            <span className="text-base font-normal text-muted-foreground">{rank}.</span> {p.name}
            {p.pays?.forYou && f !== 'pays' && <Chip tone="good">Recruits newcomers</Chip>}
          </p>
          <p className="text-base text-ink"><span className="font-semibold">{v.head}</span> <span className="text-muted-foreground">{v.why}</span></p>
          <p className="text-sm text-muted-foreground">{p.fact}</p>
        </div>
        <div className={cn('flex flex-wrap items-center gap-2', busy && 'cursor-wait')}>
          <button
            type="button"
            onClick={add}
            disabled={busy}
            aria-pressed={added}
            className={cn(
              'inline-flex h-10 items-center rounded-full px-5 text-sm font-semibold disabled:cursor-wait',
              added ? 'border border-ink text-ink' : primary ? 'bg-action text-action-foreground hover:brightness-95' : 'border border-border text-ink hover:bg-muted',
            )}
          >
            {busy ? 'Adding…' : added ? `✓ ${p.name.split(',')[0]} in your search` : `Add ${p.name.split(',')[0]} to my search`}
          </button>
          <a href="#" className="text-sm font-medium text-brand underline underline-offset-4">Compare</a>
        </div>
      </div>
      {added && <p className="text-sm text-success" role="status">Added. Its jobs show up in Find a job and your daily email.</p>}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-brand underline underline-offset-4">{partnered ? `How it fits you and ${them}` : 'Why this place'}</summary>
        <dl className={cn('mt-3 grid gap-3', partnered ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
          <div className="rounded-xl bg-muted/60 p-3"><dt className="text-xs text-muted-foreground">For you · VP of Operations</dt><dd className="text-base font-semibold text-ink">{p.you} openings</dd><dd className="text-xs text-muted-foreground">{p.hybrid}% hybrid or remote</dd></div>
          {partnered && <div className="rounded-xl bg-muted/60 p-3"><dt className="text-xs text-muted-foreground">For {them} · Registered nurse</dt><dd className="text-base font-semibold text-ink">{n(p.them)} openings</dd><dd className="text-xs text-muted-foreground">Hospital and clinic roles</dd></div>}
          <div className="rounded-xl bg-muted/60 p-3"><dt className="text-xs text-muted-foreground">What your pay buys</dt><dd className="text-base font-semibold text-ink">About {p.buys}% more</dd><dd className="text-xs text-muted-foreground">Than the same pay in Boston</dd></div>
        </dl>
        {p.pays && f !== 'pays' && <p className="mt-3 text-ink"><span className="font-semibold">{p.pays.program}:</span> {p.pays.offer}. {p.pays.why} <a href="#" className="font-medium text-brand underline underline-offset-4">See the program</a></p>}
      </details>
    </li>
  )
}

function Planner({ partner }: { partner: string | null }) {
  const partnered = !!partner
  const them = partner ?? ''
  const [f, setF] = useState<Filter>('both')
  const [on, setOn] = useState<Record<string, boolean>>({})
  const [inviting, setInviting] = useState(false)
  const shown = PLACES.filter((p) => TOGGLES.every((t) => !on[t.key] || t.test(p)))
    .filter((p) => f !== 'pays' || p.pays?.forYou)
    .sort((a, b) => score(b, f, partnered) - score(a, f, partnered))
  const intro = partnered
    ? `Places where you and ${them} could both find work, ranked from what you each do. Costs are compared with Boston.`
    : 'Places where your search goes further, ranked from your role, level and pay. Costs are compared with Boston.'
  return (
    <PreviewShell place="network" entry="circles" part="close">
      <PageHeader title="Relocation planner" intro={intro} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Relocation planner sections">
        <a href="#" aria-current="page" className="inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm font-semibold text-white">Places for you</a>
        <a href="#" className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink hover:bg-muted">Your places (2)</a>
        <a href="#" className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink hover:bg-muted">Compare job markets</a>
      </div>

      {partnered ? (
        <p className="text-base text-ink">Planning with <span className="font-semibold">{them}</span>. You each see the same places; your own searches stay your own. <a href="#" className="text-sm font-medium text-brand underline underline-offset-4">What {them} can see</a></p>
      ) : (
        <div className="space-y-3 rounded-2xl bg-muted/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base text-ink"><span className="font-semibold">Moving with someone?</span> Invite them, and each place shows how their work fits there too.</p>
            <button type="button" onClick={() => setInviting((x) => !x)} aria-expanded={inviting} className="inline-flex h-10 items-center rounded-full border border-border bg-white px-5 text-sm font-medium text-ink hover:bg-muted">
              {inviting ? 'Close' : 'Invite your partner'}
            </button>
          </div>
          {inviting && <InvitePartnerForm />}
        </div>
      )}

      <section aria-labelledby="places-for-you" className="space-y-3">
        <h2 id="places-for-you" className="sr-only">Places for you</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Rank places by">
          {FILTERS.map((x) => (
            <button key={x.key} type="button" aria-pressed={f === x.key} onClick={() => setF(x.key)}
              className={cn('inline-flex h-9 items-center rounded-full px-4 text-sm font-medium', f === x.key ? 'bg-ink text-white' : 'border border-border text-ink hover:bg-muted')}>
              {x.label(partnered)}
            </button>
          ))}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-brand underline underline-offset-4">More filters{Object.values(on).filter(Boolean).length ? ` (${Object.values(on).filter(Boolean).length} on)` : ''}</summary>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            {TOGGLES.map((t) => (
              <label key={t.key} className="inline-flex items-center gap-2 text-ink">
                <input type="checkbox" checked={!!on[t.key]} onChange={(e) => setOn((o) => ({ ...o, [t.key]: e.target.checked }))} className="size-4 accent-[var(--color-ink)]" />
                {t.label}
              </label>
            ))}
          </div>
        </details>
        {f === 'pays' && <p className="text-sm text-muted-foreground">Only programs you qualify for while looking for work. Most cash offers are for remote workers who keep their job, so they are left out until you have an offer.</p>}
        {shown.length > 0 ? (
          <ul aria-label="Places for you" className="divide-y divide-border rounded-2xl border border-border bg-white">
            {shown.map((p, i) => <PlaceRow key={`${f}-${p.code}`} p={p} rank={i + 1} f={f} partnered={partnered} them={them} primary={i === 0} />)}
          </ul>
        ) : (
          <p className="rounded-2xl border border-border p-5 text-base text-ink">No place matches every filter. <button type="button" onClick={() => setOn({})} className="font-medium text-brand underline underline-offset-4">Clear the filters</button></p>
        )}
        <p className="text-xs text-muted-foreground">Openings: roles at your level posted in the last 30 days. Costs: regional price parities against Boston. Programs: each read on its own page, December 2026. <a href="#" className="underline">Sources</a></p>
      </section>
    </PreviewShell>
  )
}

export const RelocationPlannerSolo = () => <Planner partner={null} />
export const RelocationPlannerPartner = () => <Planner partner="Jordan" />

export function RelocationPlannerNoHome() {
  return (
    <PreviewShell place="network" entry="circles" part="close">
      <PageHeader title="Relocation planner" intro="Tell us where you live now, and we rank the places where your search goes further." />
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()}>
        <label className="space-y-1 text-sm text-ink">
          <span className="block font-medium">Your city</span>
          <input name="city" placeholder="Boston, MA" className="h-11 w-64 rounded-xl border border-border px-3 text-base" />
        </label>
        <button type="submit" className="inline-flex h-11 items-center rounded-full bg-action px-7 text-base font-semibold text-action-foreground hover:brightness-95">Show places for me</button>
      </form>
    </PreviewShell>
  )
}
