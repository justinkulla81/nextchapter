'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { Chip } from '@/components/candidate/ui'
import { InvitePartnerForm } from '@/app/dashboard/supporters/PartnerForms'
import { setSearchExpansion } from '@/app/dashboard/market/actions'
import { placeHelpAction } from '@/app/dashboard/move-plan/actions'
import { FromAway } from '@/components/relocate/FromAway'
import type { LocalHelp } from '@/lib/relocate/from-away'
import { compareHref } from '@/lib/workforce/metro-compare'
import { FIRST_VIEW, STANDOUT_SAMPLE, rankPlaces, type PlannerFilter, type PlannerPlace, type PlannerToggles } from '@/lib/relocate/planner'
import type { RelocationPlannerData } from '@/lib/relocate/planner-server'

// Places for you, the first tab of the relocation planner: covered metro areas ranked for this member (and their partner,
// when the partner shares their work), with one switch per place that adds its jobs to their search. Approved mockups:
// /dev-preview/network/circles/relocation-planner and /dev-preview/jobs/market/relocation-standout (the cities in your
// search, where you'd stand out, applying from out of town).

const n = (x: number) => x.toLocaleString('en-US')
const MORE = 10
const MAX_CITIES = 12

const FILTERS: { key: PlannerFilter; label: (both: boolean) => string }[] = [
  { key: 'both', label: (both) => (both ? 'Best for both of you' : 'Best for you') },
  { key: 'standout', label: () => 'Where you’d stand out' },
  { key: 'pays', label: () => 'Pays you to move' },
  { key: 'cost', label: () => 'Costs less' },
]

function costFact(p: PlannerPlace, home: string | null): string | null {
  if (!home) return null
  const pick = [
    { label: 'Rent', d: p.rentPct },
    { label: 'Home prices', d: p.homePct },
  ].filter((x): x is { label: string; d: number } => x.d !== null)
  if (pick.length === 0) return null
  const lowest = pick.sort((a, b) => a.d - b.d)[0]
  if (lowest.d === 0) return `${lowest.label} about the same as in ${home}.`
  return `${lowest.label} about ${Math.abs(lowest.d)}% ${lowest.d < 0 ? 'lower' : 'higher'} than in ${home}.`
}

const buysWords = (b: number) => (b === 0 ? 'about the same' : `about ${Math.abs(b)}% ${b > 0 ? 'more' : 'less'}`)

function verdict(p: PlannerPlace, f: PlannerFilter, d: RelocationPlannerData, both: boolean): { head: string; why: string } {
  const role = d.roleLabel ? d.roleLabel.toLowerCase() : 'your'
  const buys = p.buys !== null && d.homeName ? `your pay buys ${buysWords(p.buys)} than in ${d.homeName}` : null
  if (f === 'pays' && p.program) return { head: `${p.program.offer}.`, why: `${p.program.program}. ${p.program.who}.` }
  if (f === 'cost' && p.buys !== null) return { head: `Your pay buys ${buysWords(p.buys)}.`, why: `The same salary against prices, rent and home costs in ${d.homeName}. ${n(p.you)} open ${role} roles there.` }
  if (f === 'standout') {
    const crowd = p.perOpening ? `, and about ${n(p.perOpening)} people work in your occupation there for each opening` : ''
    return { head: 'You’d stand out.', why: `${p.strong} of the ${p.sampled} newest ${role} openings fit you strongly${crowd}.` }
  }
  const strong = p.sampled >= 5 && p.strong > 0 ? `${p.strong} of the ${p.sampled} newest fit you strongly` : null
  if (both && p.them !== null && d.partner) {
    return { head: 'Good for both of you.', why: `${n(p.you)} openings for you and ${n(p.them)} for ${d.partner.name}${buys ? `, and ${buys}` : ''}.` }
  }
  const parts = [strong, buys].filter(Boolean)
  return { head: `${n(p.you)} openings for you.`, why: parts.length ? `${parts.join(', and ')}.`.replace(/^./, (c) => c.toUpperCase()) : `Open ${role} roles at your level and one below.` }
}

function AddToSearch({ p, rank, filter, primary, partnered, on, setOn, full }: { p: PlannerPlace; rank: number; filter: PlannerFilter; primary: boolean; partnered: boolean; on: boolean; setOn: (on: boolean) => void; full: boolean }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const city = p.name.split(',')[0]
  const click = () =>
    start(async () => {
      setError(null)
      const next = !on
      if (next && full) return setError(`You can add up to ${MAX_CITIES} cities. Take one out of your search above to add ${city}.`)
      const r = await setSearchExpansion('city', p.searchValue, next)
      if (r.error) return setError(r.error)
      setOn(next)
      posthog.capture(next ? 'relocation_place_added' : 'relocation_place_removed', { metroCode: p.cbsa, place: p.name, rank, filter, partnered })
    })
  return (
    <div className="space-y-1">
      <div className={cn('flex flex-wrap items-center gap-3', pending && 'cursor-wait')}>
        <button
          type="button"
          onClick={click}
          disabled={pending}
          aria-pressed={on}
          className={cn(
            'inline-flex h-10 items-center rounded-full px-5 text-sm font-semibold disabled:cursor-wait',
            on ? 'border border-ink text-ink' : primary ? 'bg-action text-action-foreground hover:brightness-95' : 'border border-border text-ink hover:bg-muted',
          )}
        >
          {pending ? (on ? 'Taking it out…' : 'Adding…') : on ? `✓ ${city} in your search` : `Add ${city} to my search`}
        </button>
        <Link
          href={compareHref([p.cbsa], 'job')}
          onClick={() => posthog.capture('relocation_place_compared', { metroCode: p.cbsa, rank, filter })}
          className="text-sm font-medium text-brand underline underline-offset-4"
        >
          Compare
        </Link>
      </div>
      {on && !pending && !error && <p className="text-sm text-success" role="status">In your search. Jobs within about 40 miles of {city} show up in Find a job and your daily email.</p>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  )
}

function AwayDetails({ p, d, moveBy, setMoveBy }: { p: PlannerPlace; d: RelocationPlannerData; moveBy: string | null; setMoveBy: (v: string | null) => void }) {
  const [help, setHelp] = useState<LocalHelp[] | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open || help) return
    let live = true
    placeHelpAction(p.cbsa)
      .then((r) => live && setHelp(r.help ?? []))
      .catch(() => live && setHelp([]))
    return () => {
      live = false
    }
  }, [open, help, p.cbsa])
  const city = p.name.split(',')[0]
  return (
    <details
      className="text-sm"
      onToggle={(e) => {
        const isOpen = (e.currentTarget as HTMLDetailsElement).open
        setOpen(isOpen)
        if (isOpen) posthog.capture('relocation_from_away_opened', { metroCode: p.cbsa, source: 'planner' })
      }}
    >
      <summary className="cursor-pointer font-medium text-brand underline underline-offset-4">Applying from out of town</summary>
      {open && (
        <div className="mt-3">
          <FromAway
            help={{ city, st: p.st, homeName: d.homeName, moveBy, help: [], contact: null, job: null }}
            localHelp={help}
            source="planner"
            onMoveByChange={setMoveBy}
          />
        </div>
      )}
    </details>
  )
}

type RowProps = { p: PlannerPlace; rank: number; f: PlannerFilter; d: RelocationPlannerData; both: boolean; primary: boolean; on: boolean; setOn: (on: boolean) => void; full: boolean; moveBy: string | null; setMoveBy: (v: string | null) => void }

function PlaceRow({ p, rank, f, d, both, primary, on, setOn, full, moveBy, setMoveBy }: RowProps) {
  const v = verdict(p, f, d, both)
  const fact = f === 'standout' && p.employer ? `${p.employer} is hiring people with your background there.` : costFact(p, d.homeName)
  const partner = both ? d.partner : null
  return (
    <li className="space-y-3 p-5">
      <div className="space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-display text-xl font-semibold text-ink">
          <span className="text-base font-normal text-muted-foreground">{rank}.</span> {p.name}
          {p.program && f !== 'pays' && <Chip tone="good">Recruits newcomers</Chip>}
        </p>
        <p className="text-base text-ink"><span className="font-semibold">{v.head}</span> <span className="text-muted-foreground">{v.why}</span></p>
        {fact && <p className="text-sm text-muted-foreground">{fact}</p>}
      </div>
      <AddToSearch p={p} rank={rank} filter={f} primary={primary} partnered={!!partner} on={on} setOn={setOn} full={full} />
      <details className="text-sm" onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && posthog.capture('relocation_place_opened', { metroCode: p.cbsa, rank, filter: f })}>
        <summary className="cursor-pointer font-medium text-brand underline underline-offset-4">{partner ? `How it fits you and ${partner.name}` : 'Why this place'}</summary>
        <dl className={cn('mt-3 grid gap-3', partner ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
          <div className="rounded-xl bg-muted/60 p-3">
            <dt className="text-xs text-muted-foreground">For you{d.roleLabel ? ` · ${d.roleLabel}` : ''}</dt>
            <dd className="text-base font-semibold text-ink">{n(p.you)} openings</dd>
            {p.sampled >= 5 && <dd className="text-xs text-muted-foreground">{p.strong} of the {p.sampled} newest fit you strongly</dd>}
          </div>
          {partner && p.them !== null && (
            <div className="rounded-xl bg-muted/60 p-3">
              <dt className="text-xs text-muted-foreground">For {partner.name}{partner.roleLabel ? ` · ${partner.roleLabel}` : ''}</dt>
              <dd className="text-base font-semibold text-ink">{n(p.them)} openings</dd>
            </div>
          )}
          <div className="rounded-xl bg-muted/60 p-3">
            <dt className="text-xs text-muted-foreground">What your pay buys</dt>
            <dd className="text-base font-semibold text-ink">{p.buys !== null && d.homeName ? `${buysWords(p.buys).replace(/^a/, 'A')}` : 'Not known'}</dd>
            <dd className="text-xs text-muted-foreground">{d.homeName ? `Than the same pay in ${d.homeName}` : 'Add your city to see this'}</dd>
          </div>
        </dl>
        {p.program && f !== 'pays' && (
          <p className="mt-3 text-ink">
            <span className="font-semibold">{p.program.program}:</span> {p.program.offer}. {p.program.who}.{' '}
            <Link href={`/rankings/cities-that-pay-you-to-move/${p.program.slug}`} className="font-medium text-brand underline underline-offset-4">See the program</Link>
          </p>
        )}
      </details>
      <AwayDetails p={p} d={d} moveBy={moveBy} setMoveBy={setMoveBy} />
    </li>
  )
}

function SearchStrip({ home, cities, remove }: { home: string | null; cities: { name: string; state: string }[]; remove: (c: { name: string; state: string }) => Promise<string | null> }) {
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (cities.length === 0) return null
  return (
    <div className={cn('space-y-1', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
        <span className="font-semibold">In your search:</span>
        {home && <Chip tone="ink">{home} (home)</Chip>}
        {cities.map((c) => (
          <span key={c.name} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1">
            {c.name}
            <button
              type="button"
              disabled={pending}
              aria-label={`Take ${c.name} out of your search`}
              onClick={() =>
                start(async () => {
                  setError(null)
                  setBusy(c.name)
                  const e = await remove(c)
                  setBusy(null)
                  if (e) setError(e)
                })
              }
              className="text-muted-foreground hover:text-ink disabled:cursor-wait"
            >
              {busy === c.name ? '…' : '✕'}
            </button>
          </span>
        ))}
        <span className="text-muted-foreground">{cities.length} of {MAX_CITIES} cities. Their jobs show up in Find a job and your daily email.</span>
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  )
}

export function RelocationPlanner({ data }: { data: RelocationPlannerData }) {
  const both = !!data.partner?.sharesWork && !!data.partner.roleLabel
  const [f, setF] = useState<PlannerFilter>('both')
  const [toggles, setToggles] = useState<PlannerToggles>({})
  const [shown, setShown] = useState(FIRST_VIEW)
  const [inviting, setInviting] = useState(false)
  const [cities, setCities] = useState(data.cities)
  const [moveBy, setMoveBy] = useState(data.moveBy)
  const inSearch = useMemo(() => new Set(cities.map((c) => c.name)), [cities])
  const full = cities.length >= MAX_CITIES
  const setPlaceOn = (p: PlannerPlace) => (on: boolean) =>
    setCities((cs) => (on ? (cs.some((c) => c.name === p.name) ? cs : [...cs, { name: p.name, state: p.st }]) : cs.filter((c) => c.name !== p.name)))
  const removeCity = async (c: { name: string; state: string }): Promise<string | null> => {
    const r = await setSearchExpansion('city', `${c.name}|${c.state}`, false)
    if (r.error) return r.error
    setCities((cs) => cs.filter((x) => x.name !== c.name))
    posthog.capture('relocation_place_removed', { place: c.name, source: 'search_strip' })
    return null
  }
  const filters = FILTERS.filter((x) => x.key !== 'standout' || data.places.some((p) => p.strong > 0))
  const ranked = useMemo(() => rankPlaces(data.places, f, both, toggles), [data.places, f, both, toggles])
  const anyJobs = data.places.some((p) => p.you > 0)
  const onCount = Object.values(toggles).filter(Boolean).length

  const choose = (next: PlannerFilter) => {
    setF(next)
    setShown(FIRST_VIEW)
    posthog.capture('relocation_filter_changed', { filter: next, partnered: both })
  }
  const flip = (key: keyof PlannerToggles, on: boolean) => {
    setToggles((t) => ({ ...t, [key]: on }))
    setShown(FIRST_VIEW)
    posthog.capture('relocation_toggle_changed', { toggle: key, on })
  }

  return (
    <div className="space-y-6">
      {data.partner?.joined ? (
        <p className="text-base text-ink">
          Planning with <span className="font-semibold">{data.partner.name}</span>.{' '}
          {both
            ? 'Each place shows how it fits you both; your own searches stay your own.'
            : data.partner.sharesWork
              ? `We rank by your work for now: ${data.partner.name} has not told us the role they are looking for.`
              : `We rank by your work: jobs and pay are not shared between you.`}{' '}
          <Link href="/dashboard/supporters" className="text-sm font-medium text-brand underline underline-offset-4">What you share</Link>
        </p>
      ) : data.partner ? (
        <p className="text-base text-ink">You invited <span className="font-semibold">{data.partner.name}</span>. Once they join, each place shows how their work fits there too.</p>
      ) : (
        <div className="space-y-3 rounded-2xl bg-muted/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base text-ink"><span className="font-semibold">Moving with someone?</span> Invite them, and each place shows how their work fits there too.</p>
            <button
              type="button"
              onClick={() => {
                if (!inviting) posthog.capture('partner_invite_opened', { source: 'relocation' })
                setInviting((x) => !x)
              }}
              aria-expanded={inviting}
              className="inline-flex h-10 items-center rounded-full border border-border bg-white px-5 text-sm font-medium text-ink hover:bg-muted"
            >
              {inviting ? 'Close' : 'Invite your partner'}
            </button>
          </div>
          {inviting && <InvitePartnerForm />}
        </div>
      )}

      {!data.roleLabel ? (
        <p className="rounded-2xl border border-border p-5 text-base text-ink">
          We rank places by the jobs open for your role, and we do not know your role yet.{' '}
          <Link href="/dashboard/search-strategy" className="font-medium text-brand underline underline-offset-4">Tell us the role you want</Link>
        </p>
      ) : !anyJobs ? (
        <p className="rounded-2xl border border-border p-5 text-base text-ink">
          We could not count open {data.roleLabel.toLowerCase()} roles by place just now. They are counted each night, so check back tomorrow.
        </p>
      ) : (
        <section aria-labelledby="places-for-you" className="space-y-3">
          <h2 id="places-for-you" className="sr-only">Places for you</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Rank places by">
            {filters.map((x) => (
              <button
                key={x.key}
                type="button"
                aria-pressed={f === x.key}
                onClick={() => choose(x.key)}
                className={cn('inline-flex h-9 items-center rounded-full px-4 text-sm font-medium', f === x.key ? 'bg-ink text-white' : 'border border-border text-ink hover:bg-muted')}
              >
                {x.label(both)}
              </button>
            ))}
          </div>
          <SearchStrip home={data.homeName} cities={cities} remove={removeCity} />
          <details className="text-sm">
            <summary className="cursor-pointer font-medium text-brand underline underline-offset-4">More filters{onCount ? ` (${onCount} on)` : ''}</summary>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
              <label className="inline-flex items-center gap-2 text-ink">
                <input type="checkbox" checked={!!toggles.near} onChange={(e) => flip('near', e.target.checked)} className="size-4 accent-[var(--color-ink)]" />
                In or next to your state
              </label>
              {data.homeName && (
                <label className="inline-flex items-center gap-2 text-ink">
                  <input type="checkbox" checked={!!toggles.rentLower} onChange={(e) => flip('rentLower', e.target.checked)} className="size-4 accent-[var(--color-ink)]" />
                  Rent lower than in {data.homeName}
                </label>
              )}
            </div>
          </details>
          {f === 'standout' && (
            <p className="text-sm text-muted-foreground">Where your résumé fits the most openings, and fewer people with your background compete for each one.</p>
          )}
          {f === 'pays' && (
            <p className="text-sm text-muted-foreground">Only programs you can use while looking for work. Most cash offers are for remote workers who keep their job, so they are left out.</p>
          )}
          {f === 'cost' && !data.homeName && (
            <p className="text-sm text-muted-foreground">
              We need your city to compare costs. <Link href="/dashboard/search-strategy" className="font-medium text-brand underline underline-offset-4">Add your city</Link>
            </p>
          )}
          {ranked.length > 0 ? (
            <>
              <ul aria-label="Places for you" className="divide-y divide-border rounded-2xl border border-border bg-white">
                {ranked.slice(0, shown).map((p, i) => (
                  <PlaceRow
                    key={`${f}-${p.cbsa}`}
                    p={p}
                    rank={i + 1}
                    f={f}
                    d={data}
                    both={both}
                    primary={i === 0}
                    on={inSearch.has(p.name)}
                    setOn={setPlaceOn(p)}
                    full={full}
                    moveBy={moveBy}
                    setMoveBy={setMoveBy}
                  />
                ))}
              </ul>
              {ranked.length > shown && (
                <button
                  type="button"
                  onClick={() => {
                    setShown((s) => s + MORE)
                    posthog.capture('relocation_more_places_shown', { filter: f, shown: shown + MORE })
                  }}
                  className="text-sm font-medium text-brand underline underline-offset-4"
                >
                  Show {Math.min(MORE, ranked.length - shown)} more places
                </button>
              )}
            </>
          ) : (
            <p className="rounded-2xl border border-border p-5 text-base text-ink">
              {f === 'pays' ? 'None of the places with openings for you has a program you can use while looking for work right now.' : 'No place matches every filter.'}{' '}
              {onCount > 0 && (
                <button type="button" onClick={() => setToggles({})} className="font-medium text-brand underline underline-offset-4">Clear the filters</button>
              )}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Openings: roles at your level and one below open on our job board, counted each night. Strong fit: your résumé against the {STANDOUT_SAMPLE} newest openings for your role in each place.{data.places.some((p) => p.perOpening) ? ' People in your occupation: BLS employment in the area.' : ''} Costs: BEA regional price parities and Census rent and home values{data.homeName ? `, against ${data.homeName}` : ''}. Programs: each read on its own page.{' '}
            <Link href="/rankings/cities-that-pay-you-to-move" className="underline">Every program</Link>
          </p>
        </section>
      )}
    </div>
  )
}
