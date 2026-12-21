'use client'

// An invited person's short setup (src/lib/workforce/invite-setup.ts), in the program builder's frame: step dots, one plain line of
// why, how it works, the step's own choices, then Next / Skip for now, ending on their own to-dos. Once it is through it folds
// into a short to-do card (or nothing, when nothing is left). A demo shows every step and saves nothing.

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import posthog from 'posthog-js'
import { Check } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import type { InviteSetupData } from '@/lib/workforce/invite-setup-data'
import { NOTIFY_CHOICES, type InviteStepKey, type NotifyChoice } from '@/lib/workforce/invite-setup'
import { Choice } from './program-builder/ProgramSteps'

type R = Promise<{ ok?: boolean; error?: string; message?: string; path?: string | null } | undefined>

export interface InviteSetupActions {
  start: (kind: string) => R
  mark: (kind: string, step: string, status: 'done' | 'skipped') => R
  notify: (kind: string, choice: string) => R
  partnerOrg: (name: string, website: string) => R
  partnerArea: (counties: string[]) => R
  partnerColleague: (email: string) => R
  partnerShare: (commitments: string[]) => R
  companyColleague: (email: string, roles: string[]) => R
  finish: (kind: string) => R
}

const KIND_LABEL = { staff: 'your seat', rapid_response: 'your rapid response seat', partner: 'your partnership', employer: 'your company' } as const

export function InviteSetup({ data, actions, slots }: { data: InviteSetupData; actions: InviteSetupActions | null; slots?: Partial<Record<InviteStepKey, ReactNode>> }) {
  const { kind } = data
  const [pending, run] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [doneLocal, setDoneLocal] = useState<Set<InviteStepKey>>(new Set())
  const [skippedLocal, setSkippedLocal] = useState<Set<InviteStepKey>>(new Set())
  const steps = data.steps.map((s) => ({ ...s, done: s.done || doneLocal.has(s.key), skipped: !s.done && (s.skipped || skippedLocal.has(s.key)) }))
  const through = steps.every((s) => s.done || s.skipped)
  const [view, setView] = useState<'steps' | 'todos'>(data.finished ? 'todos' : 'steps')
  const [shown, setShown] = useState<InviteStepKey>(() => (steps.find((s) => !s.done && !s.skipped) ?? steps[0]).key)
  const i = Math.max(0, steps.findIndex((s) => s.key === shown))
  const step = steps[i]
  const last = i === steps.length - 1

  // Local choices
  const [notify, setNotify] = useState<NotifyChoice | null>(data.state.notify)
  const [orgName, setOrgName] = useState(data.partner?.name ?? '')
  const [website, setWebsite] = useState('')
  const [area, setArea] = useState<string[]>(data.state.area)
  const [share, setShare] = useState<string[]>(data.partner?.commitments ?? [])
  const [email, setEmail] = useState('')
  const [invited, setInvited] = useState<string[]>([])

  const started = useRef(false)
  useEffect(() => {
    if (started.current || data.finished) return
    started.current = true
    posthog.capture('invite_setup_started', { kind, orgId: data.orgId })
    if (actions && !data.state.startedAt) void actions.start(kind)
  }, [actions, data.finished, data.orgId, data.state.startedAt, kind])
  useEffect(() => {
    if (step && view === 'steps') posthog.capture('invite_setup_step_viewed', { kind, step: step.key, orgId: data.orgId })
  }, [step, view, kind, data.orgId])

  if (!step) return null

  const advance = () => {
    const next = steps.slice(i + 1).find((s) => !s.done && !s.skipped) ?? steps[i + 1]
    if (next) setShown(next.key)
    else finish()
  }
  const finish = () => {
    posthog.capture('invite_setup_finished', { kind, orgId: data.orgId })
    setView('todos')
    if (actions) run(async () => { await actions.finish(kind) })
  }
  /** Runs a save; on success marks the step done here and moves on. */
  const save = (key: InviteStepKey, fn: (() => R) | null) => {
    setError(null)
    setMessage(null)
    run(async () => {
      const r = fn ? await fn() : { ok: true }
      if (r?.error) { setError(r.error); return }
      setDoneLocal((d) => new Set(d).add(key))
      posthog.capture('invite_setup_step_completed', { kind, step: key, orgId: data.orgId })
      if (r?.message) setMessage(r.message)
      advance()
    })
  }
  const skip = () => {
    setSkippedLocal((s) => new Set(s).add(step.key))
    posthog.capture('invite_setup_skipped', { kind, step: step.key, orgId: data.orgId })
    if (actions) void actions.mark(kind, step.key, 'skipped')
    advance()
  }
  const invite = (fn: () => R) => {
    setError(null)
    setMessage(null)
    run(async () => {
      const r = await fn()
      if (r?.error) { setError(r.error); return }
      setInvited((x) => [...x, email.trim().toLowerCase()])
      setMessage(r?.message ?? 'Invited.')
      setEmail('')
      posthog.capture('invite_setup_colleague_invited', { kind, orgId: data.orgId })
    })
  }

  // ── The finished view: their own to-dos ──
  if (view === 'todos') {
    const todos = data.todos.filter((t) => !t.step || !doneLocal.has(t.step))
    if (!todos.length) return null
    return (
      <section aria-labelledby="invite-todos-h" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/60 p-4">
        <h2 id="invite-todos-h" className="text-base font-semibold">Your to-dos</h2>
        <ul className="space-y-2">
          {todos.map((t) => (
            <li key={t.key} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{t.title}</p>
                <p className="text-xs text-muted-foreground">{t.why}</p>
              </div>
              {t.step ? (
                <Button type="button" size="sm" variant="outline" onClick={() => { setShown(t.step!); setView('steps'); posthog.capture('invite_setup_todo_clicked', { kind, todo: t.key, orgId: data.orgId }) }}>{t.cta}</Button>
              ) : t.href ? (
                <Link href={t.href} className={buttonVariants({ size: 'sm', variant: 'outline' })} onClick={() => posthog.capture('invite_setup_todo_clicked', { kind, todo: t.key, orgId: data.orgId })}>{t.cta}</Link>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    )
  }

  // ── Step bodies ──
  const body = (): { node: ReactNode; primary: { label: string; onClick: () => void; disabled?: boolean; why?: string } | null } => {
    switch (step.key) {
      case 'role':
        return {
          node: data.role ? (
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs font-medium text-muted-foreground">You see</dt><dd className="mt-1 text-sm">{data.role.sees}</dd></div>
              <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs font-medium text-muted-foreground">You can</dt><dd className="mt-1 text-sm">{data.role.does}</dd></div>
            </dl>
          ) : <p className="text-sm text-muted-foreground">Your seat at {data.orgName} opens the screens your role needs. Ask whoever invited you if something is missing.</p>,
          primary: { label: 'Got it', onClick: () => save('role', actions ? () => actions.mark(kind, 'role', 'done') : null) },
        }
      case 'notify':
        return {
          node: (
            <div className="space-y-2">
              <Choice label="What we tell you about" value={notify ?? ('' as NotifyChoice)} onChange={(v) => setNotify(v)} options={NOTIFY_CHOICES.map((c) => ({ value: c.key, label: c.label }))} />
              <p className="text-xs text-muted-foreground">{NOTIFY_CHOICES.find((c) => c.key === notify)?.note ?? 'Pick one. You can change it any time.'}</p>
            </div>
          ),
          primary: { label: 'Save', disabled: !notify, why: 'Pick one of the three first.', onClick: () => save('notify', actions && notify ? () => actions.notify(kind, notify) : null) },
        }
      case 'two_step':
        return {
          node: step.done
            ? <p className="flex items-center gap-2 text-sm text-emerald-700"><Check className="size-4" aria-hidden /> You signed in with two-step login. Nothing more to do.</p>
            : <p className="text-sm">Set up an authenticator app (Google Authenticator, 1Password, Authy) once. <Link href={data.hrefs.mfa} className="font-medium text-primary hover:underline">Set up two-step sign-in</Link></p>,
          primary: step.done ? { label: 'Next', onClick: advance } : null,
        }
      case 'alerts':
        return {
          node: (
            <div className="space-y-2">
              <p className="text-2xl font-semibold tabular-nums">{data.noticeCount == null ? '—' : data.noticeCount.toLocaleString('en-US')}</p>
              <p className="text-xs text-muted-foreground">{data.noticeCount == null ? 'Your organization has not set its region yet; notices show once it does.' : 'layoff notices filed in your region in the last 90 days'}</p>
              {data.notices.length > 0 && (
                <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                  {data.notices.map((n, k) => (
                    <li key={k} className="flex justify-between gap-3 p-2"><span>{n.employer}</span><span className="text-muted-foreground tabular-nums">{n.employees != null ? `${n.employees.toLocaleString('en-US')} workers` : ''}</span></li>
                  ))}
                </ul>
              )}
            </div>
          ),
          primary: { label: 'Got it', onClick: () => save('alerts', actions ? () => actions.mark(kind, 'alerts', 'done') : null) },
        }
      case 'start_rapid':
        return {
          node: <p className="text-sm">Open <Link href={data.hrefs.layoffs} className="font-medium text-primary hover:underline">Layoff seats</Link>, pick a layoff and press Plan the response, then invite the company’s people from its list. This step ticks itself once your first page is open.</p>,
          primary: step.done ? { label: last ? 'Finish' : 'Next', onClick: advance } : null,
        }
      case 'org':
        return {
          node: (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm"><span className="font-medium">Name</span><Input value={orgName} maxLength={160} onChange={(e) => setOrgName(e.target.value)} /></label>
              <label className="space-y-1 text-sm"><span className="font-medium">Website</span><Input value={website} placeholder="https://" maxLength={300} onChange={(e) => setWebsite(e.target.value)} /></label>
            </div>
          ),
          primary: { label: 'Save', disabled: !orgName.trim(), why: 'Add your organization’s name first.', onClick: () => save('org', actions ? () => actions.partnerOrg(orgName, website) : null) },
        }
      case 'area':
        return {
          node: data.counties.length ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Counties you serve">
              {data.counties.map((c) => {
                const on = area.includes(c.fips)
                return (
                  <button key={c.fips} type="button" aria-pressed={on} onClick={() => setArea(on ? area.filter((x) => x !== c.fips) : [...area, c.fips])}
                    className={cn('rounded-full border px-3 py-1 text-sm', on ? 'border-foreground bg-foreground text-background' : 'border-border')}>{c.name}</button>
                )
              })}
            </div>
          ) : <p className="text-sm text-muted-foreground">{data.orgName} has not set its region yet, so there are no counties to pick. Skip this for now.</p>,
          primary: data.counties.length ? { label: 'Save', disabled: !area.length, why: 'Pick at least one county.', onClick: () => save('area', actions ? () => actions.partnerArea(area) : null) } : null,
        }
      case 'people':
      case 'colleagues': {
        const send = step.key === 'people'
          ? () => actions!.partnerColleague(email)
          : () => actions!.companyColleague(email, data.company?.hasHiringLogin ? ['HIRING'] : ['OUTPLACEMENT'])
        return {
          node: (
            <div className="space-y-3">
              <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (actions && email.trim()) invite(send) }}>
                <label className="sr-only" htmlFor="invite-email">Work email</label>
                <Input id="invite-email" type="email" value={email} placeholder="colleague@yourorg.org" onChange={(e) => setEmail(e.target.value)} className="max-w-xs" />
                <Button type="submit" variant="outline" disabled={!actions || !email.trim() || pending} className={pending ? 'cursor-wait' : undefined}>{pending ? 'Sending…' : 'Send invite'}</Button>
              </form>
              {!actions && <p className="text-xs text-muted-foreground">A demo sends nothing.</p>}
              {invited.length > 0 && <p className="text-sm text-emerald-700">Invited: {invited.join(', ')}</p>}
            </div>
          ),
          primary: invited.length > 0 || step.done ? { label: last ? 'Finish' : 'Next', onClick: () => { setDoneLocal((d) => new Set(d).add(step.key)); advance() } } : null,
        }
      }
      case 'share':
        return {
          node: (
            <div className="flex flex-wrap gap-2" role="group" aria-label="How you will take part">
              {data.commitmentChoices.map((c) => {
                const on = share.includes(c.key)
                return (
                  <button key={c.key} type="button" aria-pressed={on} onClick={() => setShare(on ? share.filter((x) => x !== c.key) : [...share, c.key])}
                    className={cn('rounded-full border px-3 py-1 text-sm', on ? 'border-foreground bg-foreground text-background' : 'border-border')}>{c.label}</button>
                )
              })}
            </div>
          ),
          primary: { label: 'Save', disabled: !share.length, why: 'Pick at least one.', onClick: () => save('share', actions ? () => actions.partnerShare(share) : null) },
        }
      case 'company':
        return {
          node: slots?.company ?? <p className="text-sm">Open <Link href={data.hrefs.profile} className="font-medium text-primary hover:underline">your company profile</Link> and add what you do.</p>,
          primary: step.done ? { label: 'Next', onClick: advance } : null,
        }
      case 'first_job':
        return {
          node: <p className="text-sm">Open <Link href={data.hrefs.employerPage} className="font-medium text-primary hover:underline">Jobs you post</Link> to add a job, or connect your career site there so your openings come in on their own. This step ticks itself once your first job is in.</p>,
          primary: step.done ? { label: 'Next', onClick: advance } : null,
        }
      case 'relocators':
        return {
          node: <p className="text-sm">In <Link href={data.hrefs.profile} className="font-medium text-primary hover:underline">your company profile</Link>, tick “We consider people moving here” and save. This step ticks itself once it is on.</p>,
          primary: step.done ? { label: 'Next', onClick: advance } : null,
        }
      default:
        return { node: null, primary: null }
    }
  }
  const b = body()

  return (
    <section aria-labelledby="invite-setup-title" className="space-y-4 rounded-xl border border-border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Set up {KIND_LABEL[kind]} · Step {i + 1} of {steps.length}</p>
        <ol className="flex items-center gap-1.5" aria-label="Setup steps">
          {steps.map((s, n) => (
            <li key={s.key}>
              <button type="button" onClick={() => setShown(s.key)} aria-label={`Step ${n + 1}: ${s.title}${s.done ? ' (done)' : ''}`} aria-current={s.key === step.key ? 'step' : undefined}
                className={cn('flex size-6 items-center justify-center rounded-full border text-[11px] font-medium', s.key === step.key ? 'border-foreground bg-foreground text-background' : s.done ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-border text-muted-foreground')}>
                {s.done && s.key !== step.key ? <Check className="size-3.5" aria-hidden /> : n + 1}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="space-y-1">
        <h2 id="invite-setup-title" className="text-lg font-semibold">{step.title}</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">{step.why}</p>
        <p className="max-w-2xl text-xs text-muted-foreground"><span className="font-medium text-foreground">How it works:</span> {step.how}</p>
      </div>
      <div>{b.node}</div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && !error && <p role="status" className="text-sm text-emerald-700">{message}</p>}
      {!actions && <p className="text-xs text-muted-foreground">This is a demo: your choices change the screen but are not saved.</p>}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        {b.primary && (
          <Button type="button" variant="cta" onClick={b.primary.onClick} disabled={pending || b.primary.disabled} className={pending ? 'cursor-wait' : undefined}>
            {pending ? 'Saving…' : b.primary.label}
          </Button>
        )}
        {b.primary?.disabled && b.primary.why && <span className="text-xs text-muted-foreground">{b.primary.why}</span>}
        {!step.done && <Button type="button" variant="ghost" onClick={skip} disabled={pending}>Skip for now</Button>}
        <button type="button" className="ml-auto text-sm font-medium text-primary hover:underline" onClick={() => {
          if (through) finish()
          else { setView('todos'); posthog.capture('invite_setup_deferred', { kind, step: step.key, orgId: data.orgId }) }
        }}>{through ? 'See my to-dos' : 'Come back later'}</button>
      </div>
    </section>
  )
}
