'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import {
  DEGREE_SOURCE, MARKETS, compareRows, compareSummary, jobHref, landingHref, landingJobs, recruitMatches,
  type DemoSnapshot, type MarketKey, type MetroFacts, type MetroTracking,
} from '@/lib/demo/louisville-talent'

const DEMO = 'louisville-talent'

/** What this visitor did on the page, counted here so the grant panel can show it live. Held in memory: nothing is stored. */
interface Tally { previews: Record<string, number>; clicks: { jobId: string; title: string; market: string }[]; leads: { market: string; qualified: boolean }[] }
const EMPTY: Tally = { previews: {}, clicks: [], leads: [] }

const n0 = (n: number) => Math.round(n).toLocaleString('en-US')
const pct = (x: number) => `${Math.round(x * 100)}%`
const cityOf = (k: MarketKey) => MARKETS.find((m) => m.key === k)!.city

export function LouisvilleTalentDemo({ snapshot, initialMarket, arrivedFrom }: { snapshot: DemoSnapshot; initialMarket: MarketKey; arrivedFrom: MarketKey | null }) {
  const [market, setMarket] = useState<MarketKey>(initialMarket)
  const [tally, setTally] = useState<Tally>(EMPTY)
  const bump = (f: (t: Tally) => Tally) => setTally(f)

  // The first market shown is a view too; an arrival from an ad link says which market sent it.
  useEffect(() => {
    posthog.capture('demo_market_viewed', { demo: DEMO, market: initialMarket, arrivedFrom, via: 'arrival' })
  }, [initialMarket, arrivedFrom])
  const choose = (m: MarketKey) => {
    if (m === market) return
    setMarket(m)
    posthog.capture('demo_market_viewed', { demo: DEMO, market: m, arrivedFrom, via: 'switch' })
  }

  const fact = (k: string) => snapshot.facts.find((f) => f.key === k) as MetroFacts
  const track = (k: string) => snapshot.tracking.find((t) => t.key === k) as MetroTracking
  const lou = fact('louisville'), mkt = fact(market)
  const louT = track('louisville'), mktT = track(market)
  const rows = useMemo(() => compareRows(lou, mkt), [lou, mkt])
  const city = cityOf(market)
  const built = new Date(snapshot.builtAt)

  return (
    <div className="space-y-16">
      <header className="space-y-4">
        <p className="text-sm font-medium text-muted-foreground">NextChapter · Prepared for One Louisville · Demo</p>
        <h1 className="font-serif text-4xl font-semibold tracking-tight text-navy">Recruit degree-holding professionals to Louisville</h1>
        <p className="max-w-3xl text-lg text-muted-foreground">
          Louisville set against three markets people could move from, the professionals there who were just laid off, and the ad landing page that turns them into
          tracked applicants. Built from public data and NextChapter&apos;s live job board.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium">Market to recruit from:</span>
          <div role="group" aria-label="Market to recruit from" className="inline-flex gap-2">
            {MARKETS.map((m) => (
              <Button key={m.key} variant="outline" aria-pressed={m.key === market} className={cn(m.key === market && 'border-navy bg-navy text-white hover:bg-navy hover:text-white')} onClick={() => choose(m.key)}>
                {m.city}
              </Button>
            ))}
          </div>
          <Button variant="cta" nativeButton={false} render={<a href="#landing" />} onClick={() => { posthog.capture('demo_landing_previewed', { demo: DEMO, market, via: 'header' }); bump((t) => ({ ...t, previews: { ...t.previews, [market]: (t.previews[market] ?? 0) + 1 } })) }}>
            Preview the {city} ad landing page
          </Button>
        </div>
      </header>

      <Section id="compare" kicker="1 · Where Louisville wins" title={`Louisville against ${city}`} lead={compareSummary(rows, city)}>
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
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <SectorMix title="Louisville's private-sector jobs" f={lou} />
          <SectorMix title={`${city}'s private-sector jobs`} f={mkt} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Professional sectors are information, finance and insurance, professional and technical services, and management of companies. Source: BLS QCEW, 2025.</p>
      </Section>

      <Section id="tracking" kicker="2 · Monthly tracking" title={`This month in ${city}`} lead={`Refreshed twice a day from NextChapter's job board and state layoff notices. Last built ${built.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.`}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label={`Open degree jobs in ${city}`} value={n0(mktT.degree)} note={`of ${n0(mktT.live)} live openings placed in the metro`} />
          <Stat label="New degree jobs, last 30 days" value={n0(mktT.degreeNew30d)} note="first seen on our board in the last 30 days" />
          <Stat label="Layoff notices, last 90 days" value={n0(mktT.layoffs.notices)} note={`${n0(mktT.layoffs.workers)} workers, state WARN filings`} />
          <Stat label="Open degree jobs in Louisville" value={n0(louT.degree)} note={`${n0(louT.degreeNew30d)} new in 30 days`} />
        </div>
        <div className="mt-8 grid gap-8 md:grid-cols-3">
          <TopList title="Most-posted degree job titles" items={mktT.topTitles.slice(0, 8)} />
          <TopList title="Skills those jobs ask for most" items={mktT.topSkills.slice(0, 8)} />
          <TopList title="Employers posting the most degree jobs" items={mktT.topEmployers.slice(0, 8)} />
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          A degree job is one whose occupation typically needs a bachelor&apos;s degree or more to enter ({DEGREE_SOURCE}). Openings are those on NextChapter&apos;s board with a city in the
          metro&apos;s counties, so read them as a comparison, not every job in the market. Layoffs are WARN notices placed by the county or city they name.
        </p>
      </Section>

      <Section id="recruit" kicker="3 · Who to recruit" title={`Laid-off professionals in ${city} whose work Louisville is hiring for`} lead="Each employer below filed a layoff notice in the last 90 days, matched to Louisville's open degree jobs in the same occupations.">
        <Recruit market={mktT} lou={louT} city={city} />
      </Section>

      <Section id="landing" kicker="4 · The ad connection" title={`What someone in ${city} sees when they click the ad`} lead="Each market gets its own landing page and tracking link, so every click, form and applicant is counted for the market that sent it.">
        <Landing key={market} snapshot={snapshot} market={market} lou={lou} mkt={mkt}
          onJobClick={(j) => { posthog.capture('demo_job_clicked', { demo: DEMO, jobId: j.id, market, title: j.title, soc: j.soc }); bump((t) => ({ ...t, clicks: [...t.clicks, { jobId: j.id, title: j.title, market }] })) }}
          onLead={(qualified, targetRole) => { posthog.capture('demo_lead_submitted', { demo: DEMO, market, qualified, targetRole: targetRole.slice(0, 80) }); bump((t) => ({ ...t, leads: [...t.leads, { market, qualified }] })) }}
        />
      </Section>

      <Section id="report" kicker="5 · Grant report" title="The figures the Talent Recruitment Grant asks for" lead="Job clicks, form fills, qualified leads, top markets and most engaged titles, counted from the landing pages' tracked events.">
        <GrantReport tally={tally} />
      </Section>

      <footer className="border-t pt-6 text-xs text-muted-foreground">
        Prepared by NextChapter for One Louisville. A demo: the landing page and form above save nothing. Public sources are named beside each figure.
      </footer>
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

function TopList({ title, items }: { title: string; items: { label: string; n: number }[] }) {
  return (
    <div>
      <h3 className="mb-2 font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">None on the board yet for this market.</p>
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

function Recruit({ market, lou, city }: { market: MetroTracking; lou: MetroTracking; city: string }) {
  const list = recruitMatches(market, lou)
  if (!list.length) return <p className="text-sm text-muted-foreground">No layoff notice in {city} in the last 90 days matches Louisville&apos;s open degree jobs.</p>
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

function Landing({ snapshot, market, lou, mkt, onJobClick, onLead }: {
  snapshot: DemoSnapshot; market: MarketKey; lou: MetroFacts; mkt: MetroFacts
  onJobClick: (j: { id: string; title: string; soc: string }) => void
  onLead: (qualified: boolean, targetRole: string) => void
}) {
  const city = cityOf(market)
  const jobs = landingJobs(snapshot, market)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const href = landingHref(market)
  const saved = lou.home != null && mkt.home != null && mkt.home > lou.home ? mkt.home - lou.home : null
  const rentSaved = lou.rent != null && mkt.rent != null && mkt.rent > lou.rent ? (mkt.rent - lou.rent) * 12 : null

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
          <h3 className="font-serif text-3xl font-semibold text-navy">Moving from {city}? Louisville jobs for people like you</h3>
          <ul className="space-y-1 text-sm">
            {saved && <li>The typical Louisville home costs <strong>${n0(saved)} less</strong> than in {city}.</li>}
            {rentSaved && <li>Typical rent runs <strong>${n0(rentSaved)} a year less</strong>.</li>}
            {lou.rpp != null && mkt.rpp != null && lou.rpp < mkt.rpp && <li>Everyday prices are <strong>{Math.round((1 - lou.rpp / mkt.rpp) * 100)}% lower</strong>.</li>}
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
          <p className="text-xs text-muted-foreground">Real, open Louisville degree jobs, picked for the occupations {city}&apos;s laid-off employers hire in. Each link carries utm_source={market}.</p>
        </div>
        <div>
          {sent ? (
            <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm">
              <p className="font-semibold">Thanks. In the live version, matching Louisville jobs go to this person each week.</p>
              <p className="mt-2 text-muted-foreground">Demo only: nothing was saved or sent. The form fill is counted in the grant report below.</p>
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

function GrantReport({ tally }: { tally: Tally }) {
  const markets = MARKETS.map((m) => ({ label: m.city, n: (tally.previews[m.key] ?? 0) + tally.clicks.filter((c) => c.market === m.key).length + tally.leads.filter((l) => l.market === m.key).length }))
    .filter((m) => m.n > 0).sort((a, b) => b.n - a.n)
  const titles = Object.entries(tally.clicks.reduce<Record<string, number>>((a, c) => ({ ...a, [c.title]: (a[c.title] ?? 0) + 1 }), {}))
    .map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n).slice(0, 4)
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="rounded-lg border bg-white p-5">
        <p className="text-sm font-semibold">Live: this demo session</p>
        <p className="mb-4 text-xs text-muted-foreground">Counted from what you did on this page (kept in this tab only). Click a job or send the form above and watch these move.</p>
        <Figures clicks={tally.clicks.length} fills={tally.leads.length} qualified={tally.leads.filter((l) => l.qualified).length} markets={markets} titles={titles} />
      </div>
      <div className="rounded-lg border border-dashed bg-slate-50 p-5">
        <p className="text-sm font-semibold">Sample month <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">Sample figures</span></p>
        <p className="mb-4 text-xs text-muted-foreground">Made-up numbers showing how a month of a live campaign would be reported. Not results.</p>
        <Figures clicks={SAMPLE.clicks} fills={SAMPLE.fills} qualified={SAMPLE.qualified} markets={SAMPLE.markets} titles={SAMPLE.titles} marketUnit="qualified leads" />
      </div>
      <p className="text-xs text-muted-foreground md:col-span-2">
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
