'use client'

// Admin › Overview for a workforce organization: the program builder (owner brief, 2026-12-21). One step on screen at a time, in
// the registry's order (src/lib/workforce/setup-sequence.ts: organization, people, region, markets, campaign, rules, partners).
// Every step: one plain line for what and why, her choices with a live preview, Save and continue / Skip for now / Come back
// later. Finishing a step switches modules on in the strip at the top, each with its first number. After "Start my program" the
// screen is her program: the standing to-do list, the modules, her markets with their switches, and any step can be reopened.
// A demo changes its preview in the browser and saves nothing.
//
// Each step's body is registered by id in STEP_BODIES.

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import posthog from 'posthog-js'
import { Check } from 'lucide-react'
import { campaignUrl } from '@/lib/campaigns/campaign-links'
import { Button, buttonVariants } from '@/components/ui/button'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { cn } from '@/lib/utils'
import { nextSetupStep, type SetupStep, type SetupStepKey } from '@/lib/workforce/setup-sequence'
import { MODULES, PARTNER_STEP_KEYS, activeModules, campaignHref, newId, newlyActive, progressLine, type Campaign, type DraftKind, type ModuleKey, type ProgramState, type Rules } from '@/lib/workforce/program-builder'
import type { BuilderData } from '@/lib/workforce/program-builder-data'
import { BulkInviteForm } from './BulkInviteForm'
import { IndustryPicker } from './IndustryControls'
import { StaffMfaSetting } from './StaffMfaSetting'
import { CampaignStep, MarketCard, MarketsStep, OrgStep, RegionStep, RulesStep, type Markets, type OrgDraft } from './program-builder/ProgramSteps'
import { SetupTodos, type SetupTodosActions } from './program-builder/SetupTodos'

type Result = { ok?: boolean; error?: string; message?: string; failed?: { label: string; reason: string }[]; links?: { org: string; url: string }[] } | undefined

export interface SetupSequenceProps {
  data: BuilderData
  staffRoles: boolean
  hrefs: { region: string; plan: string; mfa: string; home: string }
  mfa: { required: boolean; selfVerified: boolean }
  /** Bound server actions; null on a demo (nothing saves). */
  actions: {
    skip: (step: string) => Promise<Result>
    saveOrg: (f: FormData) => Promise<Result>
    saveRegion: (r: ProgramState['region']) => Promise<Result>
    saveMarkets: (m: Markets, opts?: { completeStep?: boolean }) => Promise<Result>
    /** The Industries step (src/lib/workforce/industries.ts): up to six sectors and the layoff size that makes a to-do. */
    saveIndustries?: (codes: string[], layoffMin: number) => Promise<Result>
    saveCampaigns: (c: Campaign[]) => Promise<Result>
    startCampaign: (cbsa: string, headline: string) => Promise<Result & { campaign?: Campaign }>
    saveRules: (r: Rules) => Promise<Result>
    start: () => Promise<Result>
    keepDraft: (kind: string, text: string, option: string, rows: number) => Promise<Result>
    mfa: (on: boolean) => Promise<Result>
    todos: SetupTodosActions
  } | null
  /** ?step= asked for a step: open the builder on it even after the program started. */
  requested: boolean
}

export function SetupSequence(p: SetupSequenceProps) {
  const { data } = p
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const steps = useMemo(() => (data.variant === 'partner' ? data.steps.filter((s) => PARTNER_STEP_KEYS.includes(s.key)) : data.steps), [data.steps, data.variant])
  const [doneLocal, setDoneLocal] = useState<Set<SetupStepKey>>(new Set())
  const live: SetupStep[] = steps.map((s) => (doneLocal.has(s.key) ? { ...s, done: true } : s))
  const [view, setView] = useState<'builder' | 'home'>(data.state.startedAt && !p.requested ? 'home' : 'builder')
  const [shown, setShown] = useState<SetupStepKey>(data.initial && steps.some((s) => s.key === data.initial) ? data.initial : steps[0].key)
  const [flash, setFlash] = useState<ModuleKey[]>([])

  // Her choices, kept here so moving between steps never loses them.
  const [org, setOrg] = useState<OrgDraft>({ name: data.org.name, programName: data.org.programName, tagline: data.org.tagline, orgType: data.org.orgType, accentColor: data.org.accentColor ?? '', logo: null, logoPreview: data.org.logoUrl })
  const [region, setRegion] = useState<ProgramState['region']>(data.state.region.counties.length ? data.state.region : { ...data.state.region, counties: data.counties.map((c) => c.fips) })
  const [markets, setMarkets] = useState<Markets>(data.markets.length ? data.markets : [])
  const [campaigns, setCampaigns] = useState<Campaign[]>(data.state.campaigns)
  const [rules, setRules] = useState<Rules>(data.state.rules)

  const i = Math.max(0, live.findIndex((s) => s.key === shown))
  const step = live[i]
  const last = i === live.length - 1
  const viewed = useRef<string | null>(null)
  useEffect(() => {
    const k = view === 'home' ? 'home' : shown
    if (viewed.current === k) return
    viewed.current = k
    if (view === 'builder') posthog.capture('wizard_step_viewed', { step: shown, orgId: data.orgId, demo: data.demo })
  }, [shown, view, data.orgId, data.demo])

  const go = (key: SetupStepKey, how: string) => {
    setShown(key)
    setError(null)
    setView('builder')
    posthog.capture('setup_step_opened', { slug: data.slug, step: key, how })
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const afterDone = (key: SetupStepKey) => {
    const after = live.map((s) => (s.key === key ? { ...s, done: true } : s))
    const fresh = newlyActive(live, after)
    setDoneLocal(new Set([...doneLocal, key]))
    for (const m of fresh) posthog.capture('module_activated', { module: m, orgId: data.orgId, step: key, demo: data.demo })
    if (fresh.length) setFlash(fresh)
    posthog.capture('wizard_step_completed', { step: key, orgId: data.orgId, demo: data.demo })
    if (last) return
    const next = nextSetupStep(after, key) ?? live[i + 1]?.key
    if (next) go(next, 'next')
  }

  const save = () => {
    const key = step.key
    const run = async (): Promise<Result> => {
      if (!p.actions) return { ok: true }
      switch (key) {
        case 'org': {
          const f = new FormData()
          f.set('name', org.name)
          f.set('programName', org.programName)
          f.set('tagline', org.tagline)
          f.set('orgType', org.orgType)
          if (org.accentColor) f.set('accentColor', org.accentColor)
          if (org.logo) f.set('logo', org.logo)
          return p.actions.saveOrg(f)
        }
        case 'region': return p.actions.saveRegion(region)
        case 'markets': return p.actions.saveMarkets(markets, { completeStep: true })
        case 'campaign': return p.actions.saveCampaigns(campaigns)
        case 'rules': return p.actions.saveRules(rules)
        default: return { ok: true }
      }
    }
    start(async () => {
      const r = await run()
      if (r?.error) { setError(r.error); return }
      afterDone(key)
      if (p.actions) router.refresh()
    })
  }
  const skip = () =>
    start(async () => {
      if (p.actions) await p.actions.skip(step.key)
      posthog.capture('wizard_step_skipped', { step: step.key, orgId: data.orgId, demo: data.demo })
      const next = nextSetupStep(live, step.key) ?? live[i + 1]?.key
      if (next && !last) go(next, 'skip')
      if (p.actions) router.refresh()
    })
  const startProgram = () =>
    start(async () => {
      if (p.actions) {
        const r = await p.actions.start()
        if (r?.error) { setError(r.error); return }
      }
      posthog.capture('wizard_started_program', { orgId: data.orgId, done: live.filter((s) => s.done).length, demo: data.demo })
      setView('home')
      if (p.actions) router.refresh()
    })

  const links = (c: Campaign) => (c.link ? campaignUrl(data.slug, c.link) : data.campaigns[c.id]?.link ?? campaignHref(data.campaignPages, data.slug, c))
  /** Starts a campaign: a real campaign link when live, a preview-only one on a demo. */
  const startCampaign = async (cbsa: string, headline: string): Promise<string | null> => {
    if (!p.actions) {
      setCampaigns([...campaigns, { id: newId('pb'), cbsa, headline, createdAt: new Date().toISOString() }])
      return null
    }
    const r = await p.actions.startCampaign(cbsa, headline)
    if (r?.campaign) setCampaigns([...campaigns, r.campaign])
    return r?.error ?? null
  }
  const hasSave = ['org', 'region', 'markets', 'campaign', 'rules'].includes(step.key)
  const progress = progressLine(live)
  const ctx: BodyCtx = { p, org, setOrg, region, setRegion, markets, setMarkets, campaigns, setCampaigns, rules, setRules, links, startCampaign, markDone: (k) => afterDone(k) }

  return (
    <div className={cn('space-y-5', pending && 'cursor-wait')} aria-busy={pending}>
      <SpinnerCursor active={pending} />
      {data.demo && <p className="rounded-lg bg-sky-50 px-4 py-2 text-sm text-sky-900" role="note">This is a demo: your choices change the preview but are not saved.</p>}
      <ModuleStrip data={data} steps={live} flash={flash} />
      {view === 'home' ? (
        <ProgramHome p={p} steps={live} markets={markets} setMarkets={setMarkets} progress={progress} onOpenStep={(k) => go(k as SetupStepKey, 'todo')} />
      ) : (
        <section aria-labelledby="setup-title" className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Set up {data.org.programName || data.org.name} · Step {i + 1} of {live.length}
            </p>
            <ol className="flex items-center gap-1.5" aria-label="Setup steps">
              {live.map((s, n) => (
                <li key={s.key}>
                  <button
                    type="button"
                    onClick={() => go(s.key, 'dot')}
                    aria-label={`Step ${n + 1}: ${s.title}${s.done ? ' (done)' : ''}`}
                    aria-current={s.key === step.key ? 'step' : undefined}
                    className={cn('flex size-6 items-center justify-center rounded-full border text-[11px] font-medium', s.key === step.key ? 'border-foreground bg-foreground text-background' : s.done ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-border text-muted-foreground')}
                  >
                    {s.done && s.key !== step.key ? <Check className="size-3.5" aria-hidden /> : n + 1}
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <div className="space-y-1">
            <h2 id="setup-title" className="text-lg font-semibold">{step.title}</h2>
            <p className="max-w-2xl text-sm text-muted-foreground">{step.why}</p>
            <p className="max-w-2xl text-xs text-muted-foreground"><span className="font-medium text-foreground">How it works:</span> {step.how}</p>
          </div>
          {step.done && step.payoff && (
            <p className="flex items-center gap-2 text-sm font-medium text-emerald-700" role="status"><Check className="size-4" aria-hidden /> {step.payoff}</p>
          )}
          <div>{STEP_BODIES[step.key](ctx)}</div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            {hasSave && <Button type="button" variant="cta" onClick={save} disabled={pending}>{pending ? 'Saving…' : last ? 'Save' : 'Save and continue'}</Button>}
            {!hasSave && !last && <Button type="button" variant={step.done ? 'cta' : 'outline'} onClick={() => go(live[i + 1].key, 'next')}>Next: {live[i + 1].title}</Button>}
            {last && <Button type="button" variant={hasSave ? 'outline' : 'cta'} onClick={startProgram} disabled={pending}>Start my program</Button>}
            {!step.done && <Button type="button" variant="ghost" onClick={skip} disabled={pending}>Skip for now</Button>}
            {data.state.startedAt ? (
              <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={() => setView('home')}>Back to my program</button>
            ) : (
              <a href={p.hrefs.home} className="text-sm text-muted-foreground hover:underline">Come back later</a>
            )}
            {!last && <button type="button" className="ml-auto text-sm font-medium text-primary hover:underline" onClick={startProgram}>Start my program now</button>}
          </div>
        </section>
      )}
    </div>
  )
}

// ── The module strip: parts of the program that light up ───────────────

function ModuleStrip({ data, steps, flash }: { data: BuilderData; steps: SetupStep[]; flash: ModuleKey[] }) {
  const on = new Set(activeModules(steps))
  const fig = new Map(data.modules.map((m) => [m.key, m.figure]))
  return (
    <section aria-label="Your program’s parts" className="space-y-2">
      {flash.length > 0 && (
        <p role="status" className="text-sm font-medium text-emerald-700">
          Switched on: {flash.map((k) => MODULES.find((m) => m.key === k)!.label).join(', ')}.
        </p>
      )}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
        {MODULES.map((m) => {
          const lit = on.has(m.key)
          const f = fig.get(m.key)
          return (
            <li key={m.key} className={cn('rounded-lg border p-2.5 transition-colors duration-500', lit ? 'border-emerald-600 bg-emerald-50' : 'border-border bg-muted/40', flash.includes(m.key) && 'ring-2 ring-emerald-500')}>
              <p className="flex items-center gap-1.5 text-xs font-semibold">
                <span aria-hidden className={cn('size-2 rounded-full', lit ? 'bg-emerald-600' : 'bg-slate-300')} />
                {m.label}
                <span className="sr-only">{lit ? ': on' : ': off'}</span>
              </p>
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{lit && f ? f : lit ? m.willShow : `Off. ${m.willShow}`}</p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ── Her program, after "Start my program" ───────────────────────────────

function ProgramHome({ p, steps, markets, setMarkets, progress, onOpenStep }: { p: SetupSequenceProps; steps: SetupStep[]; markets: Markets; setMarkets: (m: Markets) => void; progress: ReturnType<typeof progressLine>; onOpenStep: (k: string) => void }) {
  const { data } = p
  const byCbsa = new Map(data.metros.map((m) => [m.cbsa, m]))
  const update = (next: Markets) => {
    setMarkets(next)
    if (p.actions) void p.actions.saveMarkets(next)
  }
  return (
    <div className="space-y-6">
      <SetupTodos orgId={data.orgId} todos={data.todos} events={data.events} dismissed={data.dismissedTodos} progress={progress} actions={p.actions?.todos ?? null} demo={data.demo} onOpenStep={onOpenStep} />
      <section id="program-markets" aria-labelledby="program-markets-h" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="program-markets-h" className="text-base font-semibold">Your markets</h2>
          <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => onOpenStep('markets')}>Add or remove markets</button>
        </div>
        {markets.length === 0 ? (
          <p className="rounded-lg bg-slate-50 p-4 text-sm text-muted-foreground">No markets yet. Add the cities you recruit from and their numbers show here.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {markets.map((mk) => {
              const camp = data.state.campaigns.find((c) => c.cbsa === mk.cbsa)
              return (
                <li key={mk.cbsa} className="space-y-2">
                  <MarketCard m={byCbsa.get(mk.cbsa)} tracks={mk.tracks} data={data} onTracks={(t) => update(markets.map((x) => (x.cbsa === mk.cbsa ? { ...x, tracks: t } : x)))} />
                  <p className="px-1 text-xs text-muted-foreground">
                    {camp ? <>Campaign: “{camp.headline}” · {(data.campaigns[camp.id]?.visits ?? 0).toLocaleString()} visits</> : <button type="button" className="font-medium text-primary hover:underline" onClick={() => onOpenStep('campaign')}>Start a campaign for this market</button>}
                  </p>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      <section aria-labelledby="program-steps-h" className="space-y-2">
        <h2 id="program-steps-h" className="text-base font-semibold">Change any part</h2>
        <div className="flex flex-wrap gap-2">
          {steps.map((s) => (
            <button key={s.key} type="button" onClick={() => onOpenStep(s.key)} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              {s.done && <Check className="size-3.5 text-emerald-700" aria-hidden />} {s.title}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

// ── Step bodies, by id ──────────────────────────────────────────────────

interface BodyCtx {
  p: SetupSequenceProps
  org: OrgDraft; setOrg: (o: OrgDraft) => void
  region: ProgramState['region']; setRegion: (r: ProgramState['region']) => void
  markets: Markets; setMarkets: (m: Markets) => void
  campaigns: Campaign[]; setCampaigns: (c: Campaign[]) => void
  rules: Rules; setRules: (r: Rules) => void
  links: (c: Campaign) => string | null
  startCampaign: (cbsa: string, headline: string) => Promise<string | null>
  markDone: (k: SetupStepKey) => void
}

const keepFor = (c: BodyCtx, kind: DraftKind) => async (text: string, option: string, rows: number): Promise<Result> =>
  c.p.actions ? c.p.actions.keepDraft(kind, text, option, rows) : { ok: true, message: 'This is a demo: the list is kept on this screen only.' }

function ListStep({ c, kind, title }: { c: BodyCtx; kind: DraftKind; title?: string }) {
  const d = c.p.data.drafts[kind]
  return (
    <div className="space-y-2">
      {title && <h3 className="text-sm font-semibold">{title}</h3>}
      {d && <p className="text-xs text-muted-foreground">{d.rows.toLocaleString()} kept for later. Change the list below, or send it from your to-do list.</p>}
      <BulkInviteForm kind={kind} slug={c.p.data.slug} mode="keep" initialText={d?.text ?? ''} initialOption={d?.option} run={keepFor(c, kind)}
        onKept={() => c.markDone(kind === 'staff' ? 'people' : 'partners')} />
    </div>
  )
}

const STEP_BODIES: Record<SetupStepKey, (c: BodyCtx) => ReactNode> = {
  org: (c) => <OrgStep draft={c.org} setDraft={c.setOrg} data={c.p.data} />,
  people: (c) =>
    c.p.staffRoles ? <ListStep c={c} kind="staff" /> : (
      <a href={c.p.hrefs.plan} className={buttonVariants({ variant: 'outline' })} onClick={() => posthog.capture('setup_step_action_clicked', { slug: c.p.data.slug, step: 'people', locked: true })}>See what the paid plan adds</a>
    ),
  region: (c) =>
    c.p.data.home ? <RegionStep data={c.p.data} region={c.region} setRegion={c.setRegion} /> : (
      <a href={c.p.hrefs.region} className={buttonVariants({ variant: 'cta' })} onClick={() => posthog.capture('setup_step_action_clicked', { slug: c.p.data.slug, step: 'region' })}>Set your city first</a>
    ),
  markets: (c) => <MarketsStep data={c.p.data} markets={c.markets} setMarkets={c.setMarkets} />,
  industries: (c) => {
    const ind = c.p.data.industries
    if (!ind) return <p className="text-sm text-muted-foreground">Set your region first: the suggestions come from its industries.</p>
    const save = async (codes: string[], layoffMin: number): Promise<Result> => {
      if (!c.p.actions?.saveIndustries) return { ok: true, message: 'This is a demo: your industries are kept on this screen only.' }
      const r = await c.p.actions.saveIndustries(codes, layoffMin)
      if (r?.ok) c.markDone('industries')
      return r
    }
    return <IndustryPicker suggested={ind.suggested} others={ind.others} tracked={ind.tracked} layoffMin={ind.layoffMin} save={save} />
  },
  campaign: (c) => <CampaignStep data={c.p.data} markets={c.markets} campaigns={c.campaigns} setCampaigns={c.setCampaigns} links={c.links} onStart={c.startCampaign} />,
  rules: (c) => (
    <div className="space-y-6">
      <RulesStep rules={c.rules} setRules={c.setRules} />
      {c.p.actions ? (
        <StaffMfaSetting required={c.p.mfa.required} selfVerified={c.p.mfa.selfVerified} mfaHref={c.p.hrefs.mfa} save={c.p.actions.mfa} />
      ) : (
        <p className="text-sm text-muted-foreground">Two-step sign-in for your team is set in Admin › Staff › Security.</p>
      )}
    </div>
  ),
  partners: (c) => (
    <div className="space-y-8">
      <ListStep c={c} kind="partners" title="Partner organizations: counties, colleges, your workforce board, neighboring chambers" />
      <ListStep c={c} kind="companies" title="Member companies" />
    </div>
  ),
}
