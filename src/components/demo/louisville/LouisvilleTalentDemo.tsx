'use client'

import { RegionCoverageLine } from '@/components/regions/RegionCoverageLine'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { loadMarketAction } from '@/app/demo/louisville-talent/actions'
import {
  DEGREE_SOURCE, LOUISVILLE_CBSA, MAX_MARKETS, MIN_INTERNSHIP_COUNT, compareRows, compareSummary, jobHref, landingHref, landingJobs,
  marketsHref, metroCity, recruitMatches,
  type AiJob, type DemoSnapshot, type InternshipItem, type MarketTrack, type MetroFacts, type MetroOption, type MetroTracking,
} from '@/lib/demo/louisville-talent'

const DEMO = 'louisville-talent'

const n0 = (n: number) => Math.round(n).toLocaleString('en-US')
const pct = (x: number) => `${Math.round(x * 100)}%`
const usd = (n: number) => `$${n0(n)}`

type LoadState = 'loading' | 'failed'
const POLL_MS = 10_000
const POLL_TRIES = 12
const MORE_ROWS = new Set(['enroll'])
/** A market's "who to recruit" list shows only with this many matched employers; fewer reads as a gap, not a finding. */
const MIN_MATCHES = 3

export function LouisvilleTalentDemo({ snapshot, metros, initialMarkets, initialTracks, arrivedFrom, headline = null, coverage = null }: {
  snapshot: DemoSnapshot; metros: MetroOption[]; initialMarkets: string[]; initialTracks: MarketTrack[]; arrivedFrom: string | null
  /** A campaign's own headline, from the program builder; shown only for the market the link came from. */
  headline?: string | null
  /** The Louisville board's coverage as jobs and named employers (src/lib/regions/region-coverage.ts), never a percentage. */
  coverage?: { line: string; how: string } | null
}) {
  const [markets, setMarkets] = useState<string[]>(initialMarkets)
  const [market, setMarket] = useState<string>(arrivedFrom && initialMarkets.includes(arrivedFrom) ? arrivedFrom : initialMarkets[0])
  const [tracks, setTracks] = useState<Record<string, MarketTrack>>(() => Object.fromEntries(initialTracks.map((t) => [t.cbsa, t])))
  const [loads, setLoads] = useState<Record<string, LoadState>>({})
  const nameOf = useMemo(() => new Map(metros.map((m) => [m.cbsa, m.name])), [metros])
  const option = (cbsa: string): MetroOption => ({ cbsa, name: nameOf.get(cbsa) ?? cbsa })
  const cityOf = (cbsa: string) => metroCity(nameOf.get(cbsa) ?? cbsa)

  /** Loads a market that is not stored yet, asking again while another visitor's build of it runs. */
  const fetching = useRef(new Set<string>())
  async function fetchMarket(cbsa: string) {
    if (fetching.current.has(cbsa)) return
    fetching.current.add(cbsa)
    setLoads((l) => ({ ...l, [cbsa]: 'loading' }))
    try {
      for (let i = 0; i < POLL_TRIES; i++) {
        const r = await loadMarketAction(cbsa)
        if (r.status === 'ready') {
          setTracks((t) => ({ ...t, [cbsa]: r.track }))
          setLoads((l) => { const { [cbsa]: _done, ...rest } = l; return rest })
          return
        }
        if (r.status === 'unknown') break
        await new Promise((res) => setTimeout(res, POLL_MS))
      }
      setLoads((l) => ({ ...l, [cbsa]: 'failed' }))
    } catch {
      setLoads((l) => ({ ...l, [cbsa]: 'failed' }))
    } finally {
      fetching.current.delete(cbsa)
    }
  }
  // Markets in the link that are not stored yet are built now.
  useEffect(() => {
    const missing = initialMarkets.filter((c) => !initialTracks.some((t) => t.cbsa === c))
    const id = setTimeout(() => { for (const c of missing) void fetchMarket(c) }, 0)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The first market shown is a view too; an arrival from an ad link says which market sent it.
  useEffect(() => {
    posthog.capture('demo_market_viewed', { demo: DEMO, market, arrivedFrom, via: 'arrival', tracked: initialMarkets.length })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const syncUrl = (list: string[], current: string) => window.history.replaceState(null, '', marketsHref(list, current))
  const choose = (m: string) => {
    if (m === market) return
    setMarket(m)
    syncUrl(markets, m)
    posthog.capture('demo_market_viewed', { demo: DEMO, market: m, arrivedFrom, via: 'switch' })
  }
  const add = (m: string) => {
    if (markets.includes(m) || markets.length >= MAX_MARKETS) return
    const list = [...markets, m]
    setMarkets(list)
    setMarket(m)
    syncUrl(list, m)
    posthog.capture('demo_market_added', { demo: DEMO, market: m, name: nameOf.get(m), tracked: list.length, stored: !!tracks[m] })
    if (!tracks[m]) void fetchMarket(m)
  }
  const remove = (m: string) => {
    if (markets.length <= 1) return
    const list = markets.filter((x) => x !== m)
    const next = m === market ? list[0] : market
    setMarkets(list)
    setMarket(next)
    syncUrl(list, next)
    posthog.capture('demo_market_removed', { demo: DEMO, market: m, tracked: list.length })
  }

  const louT = snapshot.louisville.tracking, lou = snapshot.louisville.facts
  const current = tracks[market] ?? null
  const city = cityOf(market)
  const allRows = useMemo(() => (current ? compareRows(lou, current.facts, city) : []), [lou, current, city])
  // College enrollment and the industry mix sit behind "more": the first view is costs, pay, jobs and layoffs.
  const rows = allRows.filter((r) => !MORE_ROWS.has(r.key))
  const moreRows = allRows.filter((r) => MORE_ROWS.has(r.key))
  const built = new Date(snapshot.builtAt)

  return (
    <div className="space-y-16">
      <header className="space-y-4">
        <p className="text-sm font-medium text-muted-foreground">NextChapter · Prepared for One Louisville · Demo</p>
        <h1 className="font-serif text-4xl font-semibold tracking-tight text-navy">Recruit degree-holding professionals to Louisville</h1>
        <p className="max-w-3xl text-lg text-muted-foreground">
          Louisville set against the markets you choose to track, the professionals there who were just laid off, and the ad landing page that turns them into
          tracked applicants. Built from public data and NextChapter&apos;s live job board.
        </p>
        {coverage && <RegionCoverageLine line={coverage.line} how={coverage.how} regionSlug="louisville-ky" placement="demo" />}
        <MarketBar markets={markets} market={market} metros={metros} loads={loads} cityOf={cityOf} onChoose={choose} onAdd={add} onRemove={remove} />
        <Button variant="cta" nativeButton={false} render={<a href="#landing" />} onClick={() => posthog.capture('demo_landing_previewed', { demo: DEMO, market, via: 'header' })}>
          Preview the {city} ad landing page
        </Button>
      </header>

      {!current ? (
        <MarketPending city={city} state={loads[market]} onRetry={() => void fetchMarket(market)} />
      ) : (
        <>
          <Section id="compare" kicker="1 · Where Louisville wins" title={`Louisville against ${city}`} lead={compareSummary(rows, city)}>
            <CompareTable rows={rows} city={city} />
            <details className="mt-6" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) posthog.capture('demo_more_opened', { demo: DEMO, market, section: 'sectors' }) }}>
              <summary className="cursor-pointer text-sm font-medium text-brand">More: college students and jobs by industry, both places</summary>
              {moreRows.length > 0 && <div className="mt-4"><CompareTable rows={moreRows} city={city} /></div>}
              <div className="mt-4 grid gap-6 md:grid-cols-2">
                <SectorMix title="Louisville's private-sector jobs" f={lou} />
                <SectorMix title={`${city}'s private-sector jobs`} f={current.facts} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Professional sectors are information, finance and insurance, professional and technical services, and management of companies. Source: BLS QCEW, 2025.</p>
            </details>
          </Section>

          <Section id="tracking" kicker="2 · Market tracking" title={`This month in ${city}`} lead={`Refreshed twice a day from NextChapter's job board and state layoff notices. Louisville last built ${built.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.`}>
            <TrackedOverview markets={markets} market={market} tracks={tracks} loads={loads} cityOf={cityOf} lou={louT} onChoose={choose} />
            <div className="mt-8">
              <TopList title={`Most-posted degree job titles in ${city}`} items={current.tracking.topTitles.slice(0, 8)} source="NextChapter job board, live openings in degree occupations" />
            </div>
            <MoreAbout key={market} track={current} louisville={snapshot.louisville} city={city} onOpen={() => posthog.capture('demo_more_opened', { demo: DEMO, market, section: 'market' })} />
            <p className="mt-4 text-xs text-muted-foreground">
              A degree job is one whose occupation typically needs a bachelor&apos;s degree or more to enter ({DEGREE_SOURCE}). Openings are those on NextChapter&apos;s board with a city in the
              metro&apos;s counties, so read them as a comparison, not every job in the market. Layoffs are WARN notices placed by the county or city they name.
            </p>
          </Section>
        </>
      )}

      <Section id="ai-jobs" kicker="3 · Featured AI jobs" title="Louisville jobs that ask for AI skills" lead="The newest live openings in the Louisville region whose postings ask for an AI skill, with the skills they name.">
        <AiJobs jobs={snapshot.aiJobs} onClick={(j, rank) => posthog.capture('demo_ai_job_clicked', { demo: DEMO, jobId: j.id, rank, skills: j.skills })} />
      </Section>

      <Section id="internships" kicker="4 · Internships" title="Internships in the Louisville region" lead="Open internships and co-ops employers in the region have posted, for the students and graduates a talent campaign keeps.">
        <Internships items={snapshot.internships} onClick={(j, rank) => posthog.capture('demo_internship_clicked', { demo: DEMO, jobId: j.id, rank, source: j.source })} />
      </Section>

      <Section id="landing" kicker="5 · The ad connection" title={`What someone in ${city} sees when they click the ad`} lead="Each market gets its own landing page and tracking link, so every click, form and applicant is counted for the market that sent it.">
        <Landing key={market} snapshot={snapshot} market={option(market)} track={current} lou={lou}
          headline={market === arrivedFrom ? headline : null}
          onJobClick={(j) => posthog.capture('demo_job_clicked', { demo: DEMO, jobId: j.id, market, title: j.title, soc: j.soc })}
          onLead={(qualified, targetRole) => posthog.capture('demo_lead_submitted', { demo: DEMO, market, qualified, targetRole: targetRole.slice(0, 80) })}
        />
      </Section>

      <Section id="report" kicker="6 · Grant report" title="The figures the Talent Recruitment Grant asks for" lead="Job clicks, form fills, qualified leads, top markets and most engaged titles, counted from the landing pages' tracked events.">
        <GrantReport />
      </Section>

      <footer className="border-t pt-6 text-xs text-muted-foreground">
        Prepared by NextChapter for One Louisville. A demo: the landing page and form above save nothing. Public sources are named beside each figure.
      </footer>
    </div>
  )
}

// ── Picking markets ──────────────────────────────────────────────────────

function MarketBar({ markets, market, metros, loads, cityOf, onChoose, onAdd, onRemove }: {
  markets: string[]; market: string; metros: MetroOption[]; loads: Record<string, LoadState>; cityOf: (c: string) => string
  onChoose: (c: string) => void; onAdd: (c: string) => void; onRemove: (c: string) => void
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium" id="tracked-label">Markets you track:</span>
        <ul role="group" aria-labelledby="tracked-label" className="flex flex-wrap gap-2">
          {markets.map((m) => (
            <li key={m} className={cn('inline-flex items-center overflow-hidden rounded-md border', m === market && 'border-navy')}>
              <button type="button" aria-pressed={m === market} onClick={() => onChoose(m)}
                className={cn('px-3 py-1.5 text-sm font-medium focus-visible:outline-2', m === market ? 'bg-navy text-white' : 'bg-white hover:bg-slate-50')}>
                {cityOf(m)}{loads[m] === 'loading' ? ' · building…' : loads[m] === 'failed' ? ' · not loaded' : ''}
              </button>
              {markets.length > 1 && (
                <button type="button" aria-label={`Stop tracking ${cityOf(m)}`} onClick={() => onRemove(m)}
                  className={cn('px-2 py-1.5 text-sm focus-visible:outline-2', m === market ? 'bg-navy text-white/80 hover:text-white' : 'bg-white text-muted-foreground hover:bg-slate-50')}>
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
      <MetroSearch metros={metros} exclude={[...markets, LOUISVILLE_CBSA]} full={markets.length >= MAX_MARKETS} onPick={onAdd} />
    </div>
  )
}

/** A searchable list of the 387 metros (5+ options: a search, not buttons). */
function MetroSearch({ metros, exclude, full, onPick }: { metros: MetroOption[]; exclude: string[]; full: boolean; onPick: (c: string) => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (needle.length < 2) return []
    return metros.filter((m) => !exclude.includes(m.cbsa) && m.name.toLowerCase().includes(needle)).slice(0, 8)
  }, [q, metros, exclude])
  const pick = (c: string) => { onPick(c); setQ(''); setOpen(false); setActive(0) }
  if (full) return <p className="text-sm text-muted-foreground">You are tracking {MAX_MARKETS} markets, the most at once. Remove one (×) to add another.</p>
  return (
    <div className="relative max-w-md">
      <Label htmlFor="metro-search" className="text-sm">Add a market to track</Label>
      <Input id="metro-search" role="combobox" aria-expanded={open && hits.length > 0} aria-controls="metro-hits" aria-autocomplete="list" autoComplete="off"
        placeholder="Type a metro, like Denver or Atlanta" value={q} className="mt-1"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0) }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
          else if (e.key === 'Enter' && hits[active]) { e.preventDefault(); pick(hits[active].cbsa) }
          else if (e.key === 'Escape') setOpen(false)
        }} />
      {open && q.trim().length >= 2 && (
        <ul id="metro-hits" role="listbox" className="absolute z-10 mt-1 w-full overflow-hidden rounded-md border bg-white shadow-md">
          {hits.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">No metro area matches &ldquo;{q.trim()}&rdquo;. Try the main city&apos;s name.</li>
          ) : hits.map((m, i) => (
            <li key={m.cbsa} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); pick(m.cbsa) }}
              className={cn('cursor-pointer px-3 py-2 text-sm', i === active && 'bg-slate-100')}>
              {m.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function MarketPending({ city, state, onRetry }: { city: string; state: LoadState | undefined; onRetry: () => void }) {
  if (state === 'failed') {
    return (
      <div role="alert" className="rounded-lg border bg-white p-6">
        <p className="font-semibold">We could not build {city}&apos;s figures just now</p>
        <p className="mt-1 text-sm text-muted-foreground">The job board did not answer in time. Try again; once built, the figures are kept for 12 hours for everyone.</p>
        <Button variant="outline" className="mt-3" onClick={onRetry}>Build {city}&apos;s figures again</Button>
      </div>
    )
  }
  return (
    <div role="status" aria-live="polite" className="cursor-wait rounded-lg border bg-white p-6">
      <p className="font-semibold">Building {city}&apos;s figures</p>
      <p className="mt-1 text-sm text-muted-foreground">The first time a market is tracked we count its openings, layoffs and costs: under a minute. After that it opens at once for everyone.</p>
    </div>
  )
}

/** Every tracked market side by side, Louisville first; a row opens that market. */
function TrackedOverview({ markets, market, tracks, loads, cityOf, lou, onChoose }: {
  markets: string[]; market: string; tracks: Record<string, MarketTrack>; loads: Record<string, LoadState>; cityOf: (c: string) => string; lou: MetroTracking; onChoose: (c: string) => void
}) {
  const row = (t: MetroTracking | null, note?: string) => (
    <>
      <td className="py-2 pr-4 tabular-nums">{t ? n0(t.degree) : note}</td>
      <td className="py-2 tabular-nums">{t ? `${n0(t.layoffs.notices)} (${n0(t.layoffs.workers)} workers)` : ''}</td>
    </>
  )
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <caption className="sr-only">Tracked markets compared</caption>
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Market</th>
            <th className="py-2 pr-4 font-medium">Open degree jobs</th>
            <th className="py-2 font-medium">Layoff notices, 90 days</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b bg-emerald-50/50">
            <th scope="row" className="py-2 pr-4 text-left font-semibold">Louisville</th>
            {row(lou)}
          </tr>
          {markets.map((m) => (
            <tr key={m} className={cn('border-b last:border-0', m === market && 'bg-slate-50')}>
              <th scope="row" className="py-2 pr-4 text-left font-medium">
                <button type="button" className="text-brand underline-offset-2 hover:underline focus-visible:outline-2" aria-current={m === market} onClick={() => onChoose(m)}>{cityOf(m)}</button>
              </th>
              {row(tracks[m]?.tracking ?? null, loads[m] === 'failed' ? 'Not loaded' : 'Building…')}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-muted-foreground">Source: NextChapter job board (live openings in degree occupations); state WARN notices collected by NextChapter.</p>
    </div>
  )
}

/** Everything else about the market, collapsed: AI skills, pay, growth industries, costs, incentives, and who to recruit. */
function MoreAbout({ track, louisville, city, onOpen }: { track: MarketTrack; louisville: MarketTrack; city: string; onOpen: () => void }) {
  const m = track.more, lm = louisville.more, f = track.facts, lf = louisville.facts
  const matches = recruitMatches(track.tracking, louisville.tracking)
  const lists = [
    { title: 'AI skills its postings ask for most', items: m.topAiSkills.slice(0, 6), source: 'NextChapter job board, AI-skills taxonomy' },
    { title: 'Skills its degree jobs ask for most', items: track.tracking.topSkills.slice(0, 8), source: 'NextChapter job board' },
    { title: 'Employers posting the most degree jobs', items: track.tracking.topEmployers.slice(0, 8), source: 'NextChapter job board' },
  ].filter((l) => l.items.length > 0)
  return (
    <details className="mt-8 rounded-lg border bg-white p-4" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) onOpen() }}>
      <summary className="cursor-pointer font-semibold text-brand">More about {city}: AI skills, pay, growing industries, costs, incentives and who to recruit</summary>
      <div className="mt-6 space-y-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="New degree jobs, last 30 days" value={n0(track.tracking.degreeNew30d)} note={`first seen on our board in 30 days · Louisville ${n0(louisville.tracking.degreeNew30d)}. Source: NextChapter job board`} />
          <Stat label="Openings asking for AI skills" value={m.aiShare != null ? pct(m.aiShare) : 'n/a'} note={`${n0(m.aiPostings)} of ${n0(track.tracking.live)} live openings · Louisville ${lm.aiShare != null ? pct(lm.aiShare) : 'n/a'}. Source: NextChapter job board, AI skills read from each posting's text`} />
          <Stat label="Median posted pay, white-collar" value={f.payMed != null ? usd(f.payMed) : 'n/a'} note={`Louisville ${lf.payMed != null ? usd(lf.payMed) : 'n/a'}. Source: NextChapter job board (monthly scan)`} />
          <Stat label="Cost of living (U.S. = 100)" value={f.rpp != null ? f.rpp.toFixed(0) : 'n/a'} note={`Louisville ${lf.rpp != null ? lf.rpp.toFixed(0) : 'n/a'}. Source: BEA regional price parities 2024`} />
          <Stat label="Median home · rent a month" value={f.home != null ? usd(f.home) : 'n/a'} note={`${f.rent != null ? usd(f.rent) : 'n/a'} rent · Louisville ${lf.home != null ? usd(lf.home) : 'n/a'} and ${lf.rent != null ? usd(lf.rent) : 'n/a'}. Source: Census ACS 2020-2024`} />
        </div>
        {lists.length > 0 && (
          <div className="grid gap-8 md:grid-cols-3">
            {lists.map((l) => <TopList key={l.title} title={l.title} items={l.items} source={l.source} />)}
          </div>
        )}
        {(m.growing.length > 0 || m.incentives.length > 0) && (
          <div className="grid gap-8 md:grid-cols-2">
            {m.growing.length > 0 && (
              <div>
                <h3 className="mb-2 font-semibold">Fastest-growing industries, 2022 to 2025</h3>
                <ul className="space-y-1 text-sm">
                  {m.growing.map((g) => <li key={g.label}>{g.label}: <span className="font-medium">+{n0(g.change)} jobs</span> <span className="text-muted-foreground">({g.changePct.toFixed(0)}%)</span></li>)}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">Source: BLS Quarterly Census of Employment and Wages, private sector, the metro&apos;s counties.</p>
              </div>
            )}
            {m.incentives.length > 0 && (
              <div>
                <h3 className="mb-2 font-semibold">Relocation incentives in {city}</h3>
                <ul className="space-y-2 text-sm">
                  {m.incentives.map((i) => <li key={i.program + i.place}><a href={i.url} target="_blank" rel="noopener" className="font-medium text-brand underline-offset-2 hover:underline">{i.program}</a> ({i.place}): {i.pays}</li>)}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">Source: programs&apos; own pages, read by NextChapter in December 2026.</p>
              </div>
            )}
          </div>
        )}
        {matches.length >= MIN_MATCHES && (
          <div>
            <h3 className="mb-1 font-semibold">Where {city}&apos;s laid-off workers could go in Louisville</h3>
            <p className="mb-3 text-sm text-muted-foreground">Each employer below filed a layoff notice in the last 90 days, matched to Louisville&apos;s open degree jobs in the same occupations.</p>
            <Recruit list={matches} />
          </div>
        )}
      </div>
    </details>
  )
}

function CompareTable({ rows, city }: { rows: ReturnType<typeof compareRows>; city: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Measure</th>
            <th className="py-2 pr-4 font-medium">Louisville</th>
            <th className="py-2 pr-4 font-medium">{city}</th>
            <th className="py-2 font-medium">Why it matters</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b align-top last:border-0">
              <td className="py-3 pr-4 font-medium">{r.label}</td>
              <td className={cn('py-3 pr-4 tabular-nums', r.verdict === 'louisville' && 'font-semibold text-emerald-800')}>
                {r.louisville}
                {r.verdict === 'louisville' && <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-800">Louisville</span>}
              </td>
              <td className={cn('py-3 pr-4 tabular-nums', r.verdict === 'market' && 'font-semibold')}>
                {r.market}
                {r.verdict === 'market' && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">{city}</span>}
              </td>
              <td className="py-3 text-muted-foreground">
                {r.why} <span className="block text-xs">Source: {r.source}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Louisville's own lists ───────────────────────────────────────────────

function AiJobs({ jobs, onClick }: { jobs: AiJob[]; onClick: (j: AiJob, rank: number) => void }) {
  if (!jobs.length) return <p className="text-sm text-muted-foreground">No live regional posting asks for an AI skill today. They appear here as employers post them.</p>
  return (
    <div className="space-y-2">
      <ul className="grid gap-3 md:grid-cols-2">
        {jobs.map((j, i) => (
          <li key={j.id} className="rounded-lg border bg-white">
            <a href={`/jobs/${j.id}?from=louisville-demo&utm_campaign=one-louisville-demo`} target="_blank" rel="noopener" onClick={() => onClick(j, i + 1)} className="block p-3 hover:bg-slate-50 focus-visible:outline-2">
              <span className="font-medium text-brand underline-offset-2 hover:underline">{j.title}</span>
              <span className="block text-sm text-muted-foreground">{j.company}{j.city ? ` · ${j.city}` : ''}</span>
              {j.skills.length > 0 && <span className="mt-1 block text-xs text-slate-700">AI skills asked for: {j.skills.join(', ')}</span>}
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Source: NextChapter job board, live openings in the Louisville metro; AI skills read from each posting&apos;s full text (NextChapter AI-skills taxonomy).</p>
    </div>
  )
}

function Internships({ items, onClick }: { items: InternshipItem[]; onClick: (j: InternshipItem, rank: number) => void }) {
  if (!items.length) {
    return (
      <div className="rounded-lg border border-dashed bg-slate-50 p-5 text-sm">
        <p className="font-semibold">Internships arrive as employers post them</p>
        <p className="mt-1 text-muted-foreground">No regional internship is open on our board today. Most are posted for summer from January to April; they will show here as they go up.</p>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {items.length >= MIN_INTERNSHIP_COUNT && <p className="text-sm font-medium">{n0(items.length)} open internships in the region</p>}
      <ul className="divide-y rounded-lg border bg-white">
        {items.slice(0, 12).map((j, i) => (
          <li key={j.source + j.id}>
            <a href={j.url} target="_blank" rel="noopener" onClick={() => onClick(j, i + 1)} className="block p-3 hover:bg-slate-50 focus-visible:outline-2">
              <span className="font-medium text-brand underline-offset-2 hover:underline">{j.title}</span>
              <span className="block text-sm text-muted-foreground">{j.company}{j.city ? ` · ${j.city}` : ''}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Source: NextChapter job board and internship list; links open the employer&apos;s own posting.</p>
    </div>
  )
}

function Section({ id, kicker, title, lead, children }: { id: string; kicker: string; title: string; lead: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-16 space-y-4">
      <p className="text-sm font-semibold uppercase tracking-wide text-brand">{kicker}</p>
      <h2 className="font-serif text-2xl font-semibold text-navy">{title}</h2>
      <p className="max-w-3xl text-muted-foreground">{lead}</p>
      <div className="pt-2">{children}</div>
    </section>
  )
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-navy">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  )
}

function TopList({ title, items, source }: { title: string; items: { label: string; n: number }[]; source?: string }) {
  return (
    <div>
      <h3 className="mb-2 font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Titles appear here as employers in this market post degree jobs.</p>
      ) : (
        <ol className="space-y-1 text-sm">
          {items.map((i) => (
            <li key={i.label} className="flex justify-between gap-4">
              <span className="truncate">{i.label}</span>
              <span className="tabular-nums text-muted-foreground">{n0(i.n)}</span>
            </li>
          ))}
        </ol>
      )}
      {source && <p className="mt-1 text-xs text-muted-foreground">Source: {source}</p>}
    </div>
  )
}

function SectorMix({ title, f }: { title: string; f: MetroFacts }) {
  return (
    <div>
      <h3 className="mb-2 font-semibold">{title}</h3>
      {f.professionalShare != null && <p className="mb-2 text-sm text-muted-foreground">{pct(f.professionalShare)} in professional sectors</p>}
      <ul className="space-y-1.5 text-sm">
        {f.sectors.map((s) => (
          <li key={s.label} className="grid grid-cols-[10rem_1fr_3rem] items-center gap-2">
            <span className="truncate">{s.label}</span>
            <span className="h-2 rounded bg-slate-100"><span className="block h-2 rounded bg-brand" style={{ width: `${Math.min(100, s.share * 400)}%` }} /></span>
            <span className="text-right tabular-nums text-muted-foreground">{pct(s.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Recruit({ list }: { list: ReturnType<typeof recruitMatches> }) {
  return (
    <div className="space-y-4">
      <ul className="divide-y rounded-lg border bg-white">
        {list.map((r) => (
          <li key={r.employer} className="grid gap-2 p-4 md:grid-cols-[1fr_1.4fr]">
            <div>
              <p className="font-semibold">{r.employer}</p>
              <p className="text-sm text-muted-foreground">
                {r.workers > 0 ? `${n0(r.workers)} workers` : 'Workers not stated'}{r.date ? ` · notice ${new Date(r.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}
              </p>
            </div>
            <div className="text-sm">
              <p className="mb-1 text-xs text-muted-foreground">{r.how === 'postings' ? 'Occupations this employer posts degree jobs in' : "Matched by the employer's industry (it posts no jobs we can read)"}</p>
              <ul className="space-y-0.5">
                {r.matches.map((m) => <li key={m.soc}>{m.label}: <span className="font-medium">{n0(m.louisvilleOpen)} open in Louisville</span></li>)}
              </ul>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        How it is matched: each employer&apos;s own degree job postings give the occupations its people work in (O*NET-SOC codes); those are counted against Louisville&apos;s live degree
        openings in the same occupation. Employers with no postings are matched by their industry&apos;s usual degree occupation groups. A layoff notice does not list job titles,
        so this is where the employer&apos;s people most likely fit, not a list of who was cut.
      </p>
    </div>
  )
}

function Landing({ snapshot, market, track, lou, headline, onJobClick, onLead }: {
  snapshot: DemoSnapshot; market: MetroOption; track: MarketTrack | null; lou: MetroFacts; headline: string | null
  onJobClick: (j: { id: string; title: string; soc: string }) => void
  onLead: (qualified: boolean, targetRole: string) => void
}) {
  const city = metroCity(market.name)
  const mkt = track?.facts ?? null
  const jobs = landingJobs(snapshot, track?.tracking ?? null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const href = landingHref(market)
  const saved = mkt && lou.home != null && mkt.home != null && mkt.home > lou.home ? mkt.home - lou.home : null
  const rentSaved = mkt && lou.rent != null && mkt.rent != null && mkt.rent > lou.rent ? (mkt.rent - lou.rent) * 12 : null

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const email = String(data.get('email') ?? '').trim()
    const role = String(data.get('role') ?? '').trim()
    if (!/^\S+@\S+\.\S+$/.test(email)) { setError('Enter an email address like name@example.com so we can send the matching jobs.'); return }
    setError(null)
    setBusy(true)
    // A demo: nothing is stored or sent. A lead is qualified when it names a target role and a current city.
    setTimeout(() => {
      onLead(!!role && !!String(data.get('city') ?? '').trim(), role)
      setBusy(false)
      setSent(true)
    }, 400)
  }

  return (
    <div className="overflow-hidden rounded-xl border shadow-sm">
      <div className="flex items-center gap-2 border-b bg-slate-50 px-4 py-2 text-xs text-muted-foreground">
        <span aria-hidden className="flex gap-1"><i className="size-2.5 rounded-full bg-slate-300" /><i className="size-2.5 rounded-full bg-slate-300" /><i className="size-2.5 rounded-full bg-slate-300" /></span>
        <span className="truncate font-mono">launchyournextchapter.com{href}</span>
      </div>
      <div className="grid gap-8 bg-white p-6 md:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <h3 className="font-serif text-3xl font-semibold text-navy">{headline ?? <>Moving from {city}? Louisville jobs for people like you</>}</h3>
          <ul className="space-y-1 text-sm">
            {saved && <li>The typical Louisville home costs <strong>${n0(saved)} less</strong> than in {city}.</li>}
            {rentSaved && <li>Typical rent runs <strong>${n0(rentSaved)} a year less</strong>.</li>}
            {mkt && lou.rpp != null && mkt.rpp != null && lou.rpp < mkt.rpp && <li>Everyday prices are <strong>{Math.round((1 - lou.rpp / mkt.rpp) * 100)}% lower</strong>.</li>}
          </ul>
          <ul className="divide-y rounded-lg border">
            {jobs.map((j) => (
              <li key={j.id}>
                <a href={jobHref(j.id, market)} target="_blank" rel="noopener" onClick={() => onJobClick(j)} className="block p-3 hover:bg-slate-50 focus-visible:outline-2">
                  <span className="font-medium text-brand underline-offset-2 hover:underline">{j.title}</span>
                  <span className="block text-sm text-muted-foreground">{j.company}{j.city ? ` · ${j.city}` : ''}{j.pay ? ` · ${j.pay}` : ''}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Real, open Louisville degree jobs, picked for the occupations {city}&apos;s laid-off employers hire in. Each link carries the market&apos;s utm_source.</p>
        </div>
        <div>
          {sent ? (
            <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm">
              <p className="font-semibold">Thanks. In the live version, matching Louisville jobs go to this person each week.</p>
              <p className="mt-2 text-muted-foreground">Demo only: nothing was saved or sent. In a live campaign this form fill is counted in the grant report below.</p>
              <Button variant="outline" className="mt-3" onClick={() => setSent(false)}>Fill the form again</Button>
            </div>
          ) : (
            <form onSubmit={submit} className={cn('space-y-3 rounded-lg border p-4', busy && 'cursor-wait')} aria-busy={busy}>
              <SpinnerCursor active={busy} />
              <p className="font-semibold">Get Louisville jobs that fit you</p>
              <Field id="lead-name" name="name" label="Name" autoComplete="name" />
              <Field id="lead-email" name="email" label="Email" type="email" autoComplete="email" />
              <Field id="lead-city" name="city" label="Current city" defaultValue={city} />
              <Field id="lead-role" name="role" label="Target role" placeholder="Financial analyst" />
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
              <Button type="submit" variant="cta" className="w-full" disabled={busy}>{busy ? 'Sending…' : 'Send me Louisville jobs'}</Button>
              <p className="text-xs text-muted-foreground">Demo form: nothing you type here is saved.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

function Field({ id, label, ...props }: { id: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
    </div>
  )
}

/** Sample month for the grant panel. Every figure here is made up for the demo and labeled so. */
const SAMPLE = {
  clicks: 1840, fills: 212, qualified: 96,
  markets: [{ label: 'Chicago', n: 41 }, { label: 'Dallas', n: 33 }, { label: 'Nashville', n: 22 }],
  titles: [{ label: 'Financial analyst', n: 188 }, { label: 'Software engineer', n: 162 }, { label: 'Registered nurse', n: 131 }, { label: 'Project manager', n: 117 }],
}

function GrantReport() {
  return (
    <div className="max-w-2xl space-y-3">
      <div className="rounded-lg border border-dashed bg-slate-50 p-5">
        <p className="text-sm font-semibold">Sample month <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">Sample figures</span></p>
        <p className="mb-4 text-xs text-muted-foreground">Made-up numbers showing how a month of a live campaign would be reported. Not results.</p>
        <Figures clicks={SAMPLE.clicks} fills={SAMPLE.fills} qualified={SAMPLE.qualified} markets={SAMPLE.markets} titles={SAMPLE.titles} marketUnit="qualified leads" />
      </div>
      <p className="text-xs text-muted-foreground">
        A qualified lead is a form fill that names a target role and a current city. In a live campaign each figure is counted from the landing pages&apos; events by market (utm_source)
        and reported monthly.
      </p>
    </div>
  )
}

function Figures({ clicks, fills, qualified, markets, titles, marketUnit = 'actions' }: { clicks: number; fills: number; qualified: number; markets: { label: string; n: number }[]; titles: { label: string; n: number }[]; marketUnit?: string }) {
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-3">
        {[['Job clicks', clicks], ['Form fills', fills], ['Qualified leads', qualified]].map(([l, v]) => (
          <div key={l as string}><dt className="text-xs text-muted-foreground">{l}</dt><dd className="text-2xl font-semibold tabular-nums text-navy">{n0(v as number)}</dd></div>
        ))}
      </dl>
      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <p className="mb-1 font-medium">Top markets</p>
          {markets.length ? <ol className="space-y-0.5">{markets.map((m) => <li key={m.label}>{m.label} <span className="text-muted-foreground">· {n0(m.n)} {marketUnit}</span></li>)}</ol> : <p className="text-muted-foreground">None yet</p>}
        </div>
        <div>
          <p className="mb-1 font-medium">Most engaged job titles</p>
          {titles.length ? <ol className="space-y-0.5">{titles.map((t) => <li key={t.label} className="truncate">{t.label} <span className="text-muted-foreground">· {n0(t.n)}</span></li>)}</ol> : <p className="text-muted-foreground">None yet</p>}
        </div>
      </div>
    </div>
  )
}
