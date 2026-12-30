'use client'

// The seven steps of the program builder. Each panel is her choices on the left and a live preview on the right that
// changes as she chooses. State lives in ProgramBuilder; these only render and report changes.

import { useMemo, useState } from 'react'
import posthog from 'posthog-js'
import { renderSVG } from 'uqr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { BuilderData, MetroOption } from '@/lib/workforce/program-builder-data'
import { DEFAULT_TRACKS, RULE_CHOICES, TRACKS, type Campaign, type ProgramState, type Rules, type TrackKey } from '@/lib/workforce/program-builder'
import { MAX_TRACKED_MARKETS } from '@/lib/workforce/setup-sequence'
import { IMAGE_EXTS } from '@/lib/uploads/browser-limit'
import { FileInput } from '@/components/ui/file-input'

export type Markets = { cbsa: string; tracks: TrackKey[] }[]
export type OrgDraft = { name: string; programName: string; tagline: string; orgType: string; accentColor: string; logo: File | null; logoPreview: string | null }

/** A metro's name with its state once (some names carry it already). */
const withState = (m: { name: string; st: string }) => (m.name.includes(', ') ? m.name : `${m.name}, ${m.st}`)
const n0 = (n: number) => n.toLocaleString('en-US')
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

export function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-lg border px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring ${value === o.value ? 'border-foreground bg-foreground text-background' : 'border-border bg-background hover:bg-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring ${on ? 'bg-emerald-600' : 'bg-slate-300'}`}
    >
      <span className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  )
}

function Panel({ choices, preview }: { choices: React.ReactNode; preview: React.ReactNode }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div className="min-w-0 space-y-6">{choices}</div>
      <aside aria-label="Live preview" className="min-w-0 space-y-3 self-start rounded-xl bg-slate-50 p-4 lg:sticky lg:top-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">What this does</p>
        {preview}
      </aside>
    </div>
  )
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

function Big({ n, label }: { n: string; label: string }) {
  return (
    <div>
      <p className="text-3xl font-semibold tabular-nums">{n}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  )
}

// ── 1. Organization ─────────────────────────────────────────────────────

const ORG_TYPES = [
  { value: 'ECONOMIC_DEVELOPMENT', label: 'Economic development' },
  { value: 'CHAMBER', label: 'Chamber of commerce' },
  { value: 'WORKFORCE_BOARD', label: 'Workforce board' },
]

export function OrgStep({ draft, setDraft, data }: { draft: OrgDraft; setDraft: (d: OrgDraft) => void; data: BuilderData }) {
  return (
    <Panel
      choices={
        <>
          <Field label="Organization name"><Input value={draft.name} maxLength={160} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="Program name" hint="What job seekers see, if it is not your organization’s name. Optional.">
            <Input value={draft.programName} maxLength={120} placeholder={`${draft.name || 'Your'} Talent`} onChange={(e) => setDraft({ ...draft, programName: e.target.value })} />
          </Field>
          <Field label="What you do, in one line">
            <Input value={draft.tagline} maxLength={160} placeholder="We bring good jobs and good people to our region." onChange={(e) => setDraft({ ...draft, tagline: e.target.value })} />
          </Field>
          <div className="space-y-2">
            <p className="text-sm font-medium">Kind of organization</p>
            <Choice label="Kind of organization" value={draft.orgType} options={ORG_TYPES} onChange={(v) => setDraft({ ...draft, orgType: v })} />
          </div>
          <Field label="Your color" hint="Buttons and headings on your pages.">
            <input type="color" aria-label="Your color" value={draft.accentColor || '#1f3a5f'} onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })} className="h-10 w-20 cursor-pointer rounded border border-border bg-background" />
          </Field>
          <Field label="Logo" hint="PNG, JPG or WebP, up to 3 MB.">
            <FileInput
              bare
              kind="image" exts={IMAGE_EXTS}
              maxBytes={3 * 1024 * 1024}
              accept="image/png,image/jpeg,image/webp"
              disabled={data.demo}
              className="block text-sm"
              onFile={(f) => setDraft({ ...draft, logo: f, logoPreview: f ? URL.createObjectURL(f) : draft.logoPreview })}
            />
          </Field>
        </>
      }
      preview={
        <div className="space-y-3 rounded-lg border border-border bg-white p-4">
          <div className="flex items-center gap-3">
            {draft.logoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={draft.logoPreview} alt="" className="size-12 rounded object-contain" />
            ) : (
              <span aria-hidden className="grid size-12 place-items-center rounded bg-slate-200 text-lg font-semibold">{(draft.name || '?').slice(0, 1)}</span>
            )}
            <div>
              <p className="font-semibold">{draft.programName || draft.name || 'Your organization'}</p>
              <p className="text-xs text-muted-foreground">{ORG_TYPES.find((o) => o.value === draft.orgType)?.label ?? ''}</p>
            </div>
          </div>
          <p className="text-sm">{draft.tagline || 'Your one line shows here.'}</p>
          <span className="inline-block rounded-md px-3 py-1.5 text-xs font-medium text-white" style={{ background: draft.accentColor || '#1f3a5f' }}>See jobs</span>
          <p className="text-xs text-muted-foreground">The top of every page job seekers, employers and partners open from you.</p>
        </div>
      }
    />
  )
}

// ── 3. Region ───────────────────────────────────────────────────────────

export function RegionStep({ data, region, setRegion }: { data: BuilderData; region: ProgramState['region']; setRegion: (r: ProgramState['region']) => void }) {
  const [q, setQ] = useState('')
  const chosen = data.counties.filter((c) => region.counties.includes(c.fips))
  const jobs = chosen.reduce((t, c) => t + c.jobs, 0)
  const entry = chosen.reduce((t, c) => t + c.entry, 0)
  const colleges = chosen.reduce((t, c) => t + c.colleges, 0)
  const layoffs = chosen.reduce((t, c) => t + c.layoffs90d, 0)
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const countyNames = new Set(chosen.map((c) => c.name.replace(/\s+County$/, '')))
  const employers = data.employers.filter((e) => !e.counties.length || e.counties.some((c) => countyNames.has(c)))
  const shown = employers.filter((e) => !q || e.name.toLowerCase().includes(q.toLowerCase())).slice(0, 12)
  const missing = employers.filter((e) => e.status === 'missing').length
  return (
    <Panel
      choices={
        <>
          {data.counties.length === 0 ? (
            <p className="text-sm text-muted-foreground">Set your city first (Admin › Region), and your metro’s counties show here.</p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-medium">Counties you serve</p>
              <div className="flex flex-wrap gap-2">
                {data.counties.map((c) => {
                  const on = region.counties.includes(c.fips)
                  return (
                    <button key={c.fips} type="button" aria-pressed={on} onClick={() => setRegion({ ...region, counties: toggle(region.counties, c.fips) })}
                      className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-foreground bg-foreground text-background' : 'border-border bg-background hover:bg-muted'}`}>
                      {c.name.replace(/\s+County$/, '')}, {c.state} <span className="tabular-nums opacity-70">{n0(c.jobs)}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <div className="space-y-2">
            <p className="text-sm font-medium">Kinds of jobs you care about</p>
            <div className="flex flex-wrap gap-2">
              {data.jobKinds.map((k) => {
                const on = region.jobKinds.includes(k.code)
                return (
                  <button key={k.code} type="button" aria-pressed={on} onClick={() => setRegion({ ...region, jobKinds: toggle(region.jobKinds, k.code) })}
                    className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-foreground bg-foreground text-background' : 'border-border bg-background hover:bg-muted'}`}>
                    {k.label}{k.n != null && <span className="tabular-nums opacity-70"> {n0(k.n)}</span>}
                  </button>
                )
              })}
            </div>
          </div>
          {data.employers.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Your largest employers: are their jobs in?</p>
              <Input aria-label="Find an employer" placeholder="Find an employer" value={q} onChange={(e) => setQ(e.target.value)} />
              <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                {shown.map((e) => {
                  const flagged = region.flaggedEmployers.includes(e.name)
                  return (
                    <li key={e.name} className="flex items-center gap-3 px-3 py-2">
                      <span className="min-w-0 flex-1 truncate">{e.name}</span>
                      <span className={`text-xs ${e.status === 'in' ? 'text-emerald-700' : e.status === 'missing' ? 'text-amber-700' : 'text-muted-foreground'}`}>
                        {e.status === 'in' ? `In · ${n0(e.jobs)} jobs` : e.status === 'missing' ? 'Missing' : 'No openings'}
                      </span>
                      {e.status !== 'in' && (
                        <button type="button" aria-pressed={flagged} className="text-xs font-medium text-primary hover:underline" onClick={() => {
                          setRegion({ ...region, flaggedEmployers: toggle(region.flaggedEmployers, e.name) })
                          if (!flagged) posthog.capture('program_employer_flagged', { employer: e.name, orgId: data.orgId })
                        }}>{flagged ? 'Flagged' : 'Flag it'}</button>
                      )}
                    </li>
                  )
                })}
              </ul>
              {data.employersSource && <p className="text-xs text-muted-foreground">{data.employersSource}.</p>}
            </div>
          )}
        </>
      }
      preview={
        <>
          <Big n={n0(jobs)} label={`jobs open in ${chosen.length} count${chosen.length === 1 ? 'y' : 'ies'}, counted from our job board`} />
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-muted-foreground">Entry and early career</dt><dd className="font-semibold tabular-nums">{n0(entry)}</dd></div>
            <div><dt className="text-muted-foreground">Colleges</dt><dd className="font-semibold tabular-nums">{n0(colleges)}</dd></div>
            <div><dt className="text-muted-foreground">In layoff notices, 90 days</dt><dd className="font-semibold tabular-nums">{n0(layoffs)}</dd></div>
            <div><dt className="text-muted-foreground">Employers missing</dt><dd className="font-semibold tabular-nums">{n0(missing)}</dd></div>
          </dl>
          {region.flaggedEmployers.length > 0 && <p className="text-sm">{region.flaggedEmployers.length} flagged. Each becomes a to-do with a note ready to send.</p>}
          {region.jobKinds.length > 0 && <p className="text-xs text-muted-foreground">Jobs of these kinds rank first for your job seekers: {data.jobKinds.filter((k) => region.jobKinds.includes(k.code)).map((k) => k.label.toLowerCase()).join(', ')}.</p>}
          <p className="text-xs text-muted-foreground">Layoff alerts follow these counties.</p>
        </>
      }
    />
  )
}

// ── 4. Markets ──────────────────────────────────────────────────────────

export function TrackNumbers({ track, m, data }: { track: TrackKey; m: MetroOption | undefined; data: BuilderData }) {
  const d = m ? data.marketDetail[m.cbsa] : undefined
  const home = data.home
  if (!m) return null
  const line = (() => {
    switch (track) {
      case 'layoffs':
        if (d?.layoffs) return `${n0(d.layoffs.notices)} notices, ${n0(d.layoffs.workers)} workers in 12 months${d.matches[0] ? `. ${d.matches[0].employer} fits ${d.matches[0].fits[0]}` : ''}.`
        return m.laidOff12m != null ? `About ${n0(m.laidOff12m)} white-collar workers laid off in 12 months.` : 'New layoff notices will show here as they are filed.'
      case 'jobs':
        if (d?.topEmployers.length) return `${m.openings != null ? `${n0(m.openings)} white-collar openings. ` : ''}Hiring most: ${d.topEmployers.slice(0, 3).map((e) => e.label).join(', ')}.`
        return m.openings != null ? `${n0(m.openings)} white-collar openings${m.aiExposure != null ? `, ${Math.round(m.aiExposure * 100)}% in AI-exposed roles` : ''}.` : 'Openings and top roles will show here.'
      case 'pay': {
        const homeM = data.metros.find((x) => x.cbsa === home?.cbsa)
        if (m.payAdj != null) return `Pay after living costs: ${usd(m.payAdj)}${homeM?.payAdj != null ? ` there vs ${usd(homeM.payAdj)} in ${home?.city}` : ''}.`
        return 'Pay after housing and prices will show here.'
      }
      case 'incentives':
        return data.incentives.length ? `${data.incentives.length} program${data.incentives.length === 1 ? '' : 's'} pay people to move to ${home?.state ?? 'your state'}: ${data.incentives[0].program}.` : 'Programs that pay people to move to your region will show here.'
      case 'retraining':
        return m.colleges != null ? `${n0(m.colleges)} colleges there${m.ccPer100k != null ? `, ${m.ccPer100k.toFixed(1)} community colleges per 100,000 people` : ''}.` : 'Colleges and training will show here.'
    }
  })()
  return <p className="text-xs text-muted-foreground">{line}</p>
}

export function MarketCard({ m, tracks, data, onTracks, onRemove }: { m: MetroOption | undefined; tracks: TrackKey[]; data: BuilderData; onTracks: (t: TrackKey[]) => void; onRemove?: () => void }) {
  if (!m) return null
  return (
    <div className="space-y-3 rounded-lg border border-border bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-semibold">{withState(m)}</p>
        {onRemove && <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={onRemove}>Remove</button>}
      </div>
      <ul className="space-y-2">
        {TRACKS.map((t) => {
          const on = tracks.includes(t.key)
          return (
            <li key={t.key} className="flex items-start gap-3">
              <Switch on={on} label={`${t.label} in ${m.name}`} onChange={(v) => {
                onTracks(v ? [...tracks, t.key] : tracks.filter((x) => x !== t.key))
                posthog.capture('market_track_toggled', { cbsa: m.cbsa, track: t.key, on: v, orgId: data.orgId })
              }} />
              <div className="min-w-0">
                <p className="text-sm font-medium">{t.label}</p>
                {on ? <TrackNumbers track={t.key} m={m} data={data} /> : <p className="text-xs text-muted-foreground">{t.line}</p>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function MarketsStep({ data, markets, setMarkets }: { data: BuilderData; markets: Markets; setMarkets: (m: Markets) => void }) {
  const [q, setQ] = useState('')
  const byCbsa = useMemo(() => new Map(data.metros.map((m) => [m.cbsa, m])), [data.metros])
  const results = q.trim().length >= 2 ? data.metros.filter((m) => m.name.toLowerCase().includes(q.toLowerCase().trim()) && !markets.some((x) => x.cbsa === m.cbsa)).slice(0, 6) : []
  const suggested = data.suggestedMarkets.filter((c) => !markets.some((x) => x.cbsa === c))
  const full = markets.length >= MAX_TRACKED_MARKETS
  const add = (cbsa: string, via: string) => { if (full) return; setMarkets([...markets, { cbsa, tracks: [...DEFAULT_TRACKS] }]); setQ(''); posthog.capture('program_market_added', { cbsa, via, orgId: data.orgId }) }
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Input aria-label="Find a city to recruit from" placeholder="Find a city: Dallas, Chicago, Atlanta…" value={q} disabled={full} onChange={(e) => setQ(e.target.value)} />
        {full && <p className="text-xs text-muted-foreground">You follow {MAX_TRACKED_MARKETS} markets, the most at once. Remove one to add another.</p>}
        {results.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {results.map((m) => (
              <li key={m.cbsa}><button type="button" className="flex w-full justify-between px-3 py-2 text-left hover:bg-muted" onClick={() => add(m.cbsa, 'search')}><span>{withState(m)}</span><span className="text-muted-foreground">Add</span></button></li>
            ))}
          </ul>
        )}
        {suggested.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Suggested:</span>
            {suggested.map((c) => <button key={c} type="button" className="rounded-full border border-dashed border-border px-3 py-1 hover:bg-muted" onClick={() => add(c, 'suggested')}>+ {byCbsa.get(c)?.name ?? c}</button>)}
          </div>
        )}
      </div>
      {markets.length === 0 ? (
        <p className="rounded-lg bg-slate-50 p-4 text-sm text-muted-foreground">No markets yet. Add a city above; its first numbers show as you switch each track on.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {markets.map((mk) => (
            <li key={mk.cbsa}>
              <MarketCard m={byCbsa.get(mk.cbsa)} tracks={mk.tracks} data={data}
                onTracks={(t) => setMarkets(markets.map((x) => (x.cbsa === mk.cbsa ? { ...x, tracks: t } : x)))}
                onRemove={() => setMarkets(markets.filter((x) => x.cbsa !== mk.cbsa))} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── 5. Campaign ─────────────────────────────────────────────────────────

export function Qr({ text }: { text: string }) {
  const svg = useMemo(() => renderSVG(text, { border: 1 }), [text])
  return <div aria-label="QR code for the campaign link" role="img" className="size-36 bg-white [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
}

export function CampaignStep({ data, markets, campaigns, setCampaigns, links, onStart }: {
  data: BuilderData; markets: Markets; campaigns: Campaign[]; setCampaigns: (c: Campaign[]) => void
  links: (c: Campaign) => string | null
  /** Makes the campaign (and its tracked link); returns an error to show, or null. */
  onStart: (cbsa: string, headline: string) => Promise<string | null>
}) {
  const [starting, setStarting] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const byCbsa = new Map(data.metros.map((m) => [m.cbsa, m]))
  const city = data.home?.city ?? 'your region'
  const open = markets.filter((m) => !campaigns.some((c) => c.cbsa === m.cbsa))
  return (
    <div className="space-y-6">
      {markets.length === 0 && <p className="rounded-lg bg-slate-50 p-4 text-sm text-muted-foreground">Add a market first (step 4). A campaign is a page for the people in one market.</p>}
      {open.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {open.map((m) => (
            <Button key={m.cbsa} type="button" variant="outline" disabled={starting !== null} aria-busy={starting === m.cbsa}
              className={starting === m.cbsa ? 'cursor-wait' : undefined} onClick={async () => {
                const name = byCbsa.get(m.cbsa)?.name ?? 'there'
                setStarting(m.cbsa)
                setStartError(null)
                const err = await onStart(m.cbsa, `Moving from ${name}? Your next job is in ${city}.`)
                setStarting(null)
                setStartError(err)
                if (!err) posthog.capture('program_campaign_started', { cbsa: m.cbsa, orgId: data.orgId })
              }}>{starting === m.cbsa ? 'Making your link…' : `Start a campaign for ${byCbsa.get(m.cbsa)?.name ?? m.cbsa}`}</Button>
          ))}
        </div>
      )}
      {startError && <p role="alert" className="text-sm text-red-700">{startError}</p>}
      <ul className="space-y-6">
        {campaigns.map((c) => {
          const link = links(c)
          const visits = data.campaigns[c.id]?.visits ?? 0
          return (
            <li key={c.id} className="grid gap-6 rounded-xl border border-border p-4 lg:grid-cols-[1.2fr_1fr]">
              <div className="space-y-4">
                <p className="font-semibold">{byCbsa.get(c.cbsa)?.name ?? c.cbsa}</p>
                <Field label="Headline" hint="The first line people in this market read.">
                  <Input value={c.headline} maxLength={120} onChange={(e) => setCampaigns(campaigns.map((x) => (x.id === c.id ? { ...x, headline: e.target.value } : x)))}
                    onBlur={() => posthog.capture('program_campaign_headline_changed', { campaignId: c.id, orgId: data.orgId })} />
                </Field>
                {link ? (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Your tracked link</p>
                    <p className="break-all rounded bg-slate-50 p-2 font-mono text-xs">{link}</p>
                    <div className="flex flex-wrap items-center gap-4">
                      <Qr text={link} />
                      <div className="space-y-1 text-sm">
                        <p className="font-medium">Open it on your phone</p>
                        <p className="text-muted-foreground">Scan the code. Your visit shows here within a minute or two of reloading.</p>
                        <p className="text-2xl font-semibold tabular-nums">{n0(visits)}</p>
                        <p className="text-xs text-muted-foreground">visit{visits === 1 ? '' : 's'} so far{data.demo ? ' (a demo saves no campaign, so its own visits stay at 0)' : ''}</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">The page for this market comes with the campaign builder. Your campaign and headline are kept, and the link appears here when it is ready.</p>
                )}
              </div>
              <div className="mx-auto w-full max-w-64 rounded-[1.75rem] border-4 border-slate-800 bg-white p-3 shadow-sm" aria-label="Phone preview">
                <p className="font-serif text-lg font-semibold leading-snug">{c.headline}</p>
                <ul className="mt-3 space-y-2">
                  {(data.landingJobs.length ? data.landingJobs : [{ title: 'Your live jobs show here', company: data.org.name, city }]).map((j, i) => (
                    <li key={i} className="rounded border border-border p-2 text-xs"><span className="font-medium">{j.title}</span><span className="block text-muted-foreground">{j.company}{j.city ? ` · ${j.city}` : ''}</span></li>
                  ))}
                </ul>
                <p className="mt-3 rounded bg-slate-900 px-2 py-1.5 text-center text-xs text-white">Send me jobs like these</p>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ── 6. Rules ────────────────────────────────────────────────────────────

export function RulesStep({ rules, setRules }: { rules: Rules; setRules: (r: Rules) => void }) {
  const keys = Object.keys(RULE_CHOICES) as (keyof Rules)[]
  return (
    <Panel
      choices={keys.map((k) => (
        <div key={k} className="space-y-2">
          <p className="text-sm font-medium">{RULE_CHOICES[k].question}</p>
          <Choice label={RULE_CHOICES[k].question} value={rules[k]} options={RULE_CHOICES[k].options as { value: Rules[typeof k]; label: string }[]} onChange={(v) => setRules({ ...rules, [k]: v })} />
        </div>
      ))}
      preview={
        <ul className="space-y-2 text-sm">
          {keys.map((k) => <li key={k}>{(RULE_CHOICES[k].options as { value: string; means: string }[]).find((o) => o.value === rules[k])?.means}</li>)}
        </ul>
      }
    />
  )
}

