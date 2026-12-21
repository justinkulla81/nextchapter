// Chris's own pages in a workforce demo's participant view, and the coach's and the workforce board's views of the same search
// (owner, 2026-12-07). Text about Chris and the people around him is sample (src/lib/workforce/demo-chris.ts); the jobs are real
// postings near the demo's city. Each page follows the candidate page contract: one headline, one primary action, three sections.
import Link from 'next/link'
import { ArrowRight, Check, Circle, FileCheck2, FileClock, Sparkles } from 'lucide-react'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { readLocal } from '@/lib/workforce/local'
import { wioaOn } from '@/lib/higher-ed/programs'
import { jobPath } from '@/lib/leads/member-job-link'
import { AGENT, CHRIS, COACH, COACH_CLIENTS, COMMUNITIES, LAID_OFF_DAYS_AGO, NETWORK, STRATEGY, WEEK, WIOA_DOCS, WIOA_QUESTIONS, WIOA_QUEUE, chrisJobs, dayLabel, type ChrisJob } from '@/lib/workforce/demo-chris'
import { PageHeader } from '@/components/candidate/PageHeader'
import { Chip, Meter } from '@/components/candidate/ui'
import { EmptyState } from '@/components/ui/empty-state'
import { DemoPreviewAction } from './DemoPreviewAction'

type Props = { ctx: WorkspaceContext; base: string; searchParams?: object }

const usd = (n: number) => `$${Math.round(n / 1000)}k`
const pay = (j: Pick<ChrisJob, 'min' | 'max'>) => (j.min && j.max ? `${usd(j.min)} to ${usd(j.max)}` : j.min ? `from ${usd(j.min)}` : null)

export const isChris = (ctx: WorkspaceContext) => !!ctx.institution.isDemo && !!ctx.memberId?.endsWith('_member_featured')

function NotInDemo() {
  return <EmptyState icon={Sparkles} title="This page is part of the demo" description="It shows a sample participant’s own search. Open the demo’s participant view to see it." />
}

function Card({ children, tone = 'plain', className = '' }: { children: React.ReactNode; tone?: 'plain' | 'warm' | 'blue'; className?: string }) {
  const t = { plain: 'bg-card', warm: 'bg-orange/10', blue: 'bg-sky-50' }[tone]
  return <div className={`rounded-2xl border border-border p-5 ${t} ${className}`}>{children}</div>
}

function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">{children}</p>
}

// ---------------------------------------------------------------- Home
export async function ChrisHome({ ctx, base }: Props) {
  const brand = ctx.institution.programBrandName ?? ctx.institution.name
  const done = WEEK.sprint.filter((s) => s.done).length
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">Welcome back, Chris</h2>
        <p className="text-sm text-muted-foreground">
          Week {WEEK.week} of your search. {ctx.institution.name} is covering it. Your search stays yours; {ctx.institution.name} sees only what you choose to share.
        </p>
      </header>
      <Card>
        <Kicker>Your next step</Kicker>
        <h3 className="mt-2 font-display text-2xl font-semibold text-ink">Have a coffee chat with a UofL alum in customer success</h3>
        <p className="mt-2 text-sm">
          <span className="font-semibold">Why:</span> it is the one step in your plan that tests the customer success lane before you spend time applying to it. Rowan Sterling
          (UofL ’12) leads customer success at Lanterra Software and accepts alumni calls.
        </p>
        <div className="mt-4">
          <DemoPreviewAction label="Draft the message" slug={ctx.institution.slug} page="home" primary />
        </div>
      </Card>
      <section aria-labelledby="week-h" className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 id="week-h" className="text-base font-semibold">
            This week
          </h3>
          <Link href={`${base}/week`} className="text-sm font-medium text-primary hover:underline">
            Open your week
          </Link>
        </div>
        <Card>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <p className="text-sm">
              <span className="font-display text-3xl font-semibold text-ink">{WEEK.points}</span> of {WEEK.goal} points · {done} of {WEEK.sprint.length} actions done · {WEEK.streak}-day streak
            </p>
            <Chip tone="good">On pace</Chip>
          </div>
          <div className="mt-3">
            <Meter pct={Math.round((WEEK.points / WEEK.goal) * 100)} label="Points this week" tone="good" />
          </div>
        </Card>
      </section>
      <section aria-labelledby="comm-h" className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 id="comm-h" className="text-base font-semibold">
            Help from your {COMMUNITIES.length} communities
          </h3>
          <Link href={`${base}/benefits`} className="text-sm font-medium text-primary hover:underline">
            See all {COMMUNITIES.reduce((a, c) => a + c.items.length, 0)}
          </Link>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COMMUNITIES.map((c) => (
            <li key={c.name} className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">{c.kind}</p>
              <p className="font-semibold text-ink">{c.name === 'One Louisville Talent Hub' ? brand : c.name}</p>
              <p className="mt-1 text-sm text-muted-foreground">{c.items.map((i) => i.what).join(' · ')}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- Search strategy (right after the résumé upload)
export async function ChrisStrategy({ ctx, base }: Props) {
  if (!isChris(ctx)) return <NotInDemo />
  const local = readLocal((await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } }))?.enabledFeatures)
  const jobs = local ? await chrisJobs(local.anchorCity, local.anchorState).catch(() => [] as ChrisJob[]) : []
  const l1 = jobs.filter((j) => j.lane === 1).length
  const l2 = jobs.filter((j) => j.lane === 2).length
  return (
    <div className="space-y-8">
      <PageHeader
        title="Your search strategy"
        intro="From your résumé and today’s local job market: where you stand, the two lanes worth your time, and what to do this week."
        action={<DemoPreviewAction label="Start this week’s plan" slug={ctx.institution.slug} page="strategy" primary />}
      />
      <section aria-labelledby="grade-h" className="grid gap-4 lg:grid-cols-[14rem_1fr]">
        <Card tone="blue" className="text-center">
          <Kicker>Market Reality Grade</Kicker>
          <p className="mt-2 font-display text-6xl font-semibold text-ink">{STRATEGY.grade}</p>
          <p className="mt-1 text-xs text-muted-foreground">for IT support manager roles in {local?.anchorCity ?? 'your city'}</p>
        </Card>
        <Card>
          <h2 id="grade-h" className="text-base font-semibold">
            How a hiring manager reads your résumé
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{STRATEGY.gradeWhy}</p>
          <ul className="mt-3 space-y-2">
            {STRATEGY.read.map((r) => (
              <li key={r.text} className="flex gap-2 text-sm">
                {r.tone === 'good' ? <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <Circle className="mt-0.5 size-4 shrink-0 text-orange" aria-hidden />}
                {r.text}
              </li>
            ))}
          </ul>
        </Card>
      </section>
      <section aria-labelledby="lanes-h" className="space-y-3">
        <h2 id="lanes-h" className="text-base font-semibold">
          Two lanes, and how to split your time
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {STRATEGY.lanes.map((l, i) => (
            <Card key={l.name} tone={i === 0 ? 'plain' : 'warm'}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold text-ink">{l.name}</h3>
                <Chip tone={i === 0 ? 'ink' : 'warm'}>{l.effort}% of your time</Chip>
              </div>
              <p className="mt-2 text-sm">{l.why}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {i === 0 ? l1 : l2} open {i === 0 ? 'roles' : 'roles'} near {local?.anchorCity ?? 'you'} fit this lane today.{' '}
                <Link href={`${base}/jobsforyou`} className="font-medium text-primary hover:underline">
                  See them
                </Link>
              </p>
              <ul className="mt-3 space-y-1 text-sm">
                {l.moves.map((m) => (
                  <li key={m} className="flex gap-2">
                    <ArrowRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    {m}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </section>
      <section aria-labelledby="tw-h" className="space-y-3">
        <h2 id="tw-h" className="text-base font-semibold">
          This week
        </h2>
        <ol className="divide-y divide-border rounded-2xl border border-border bg-card">
          {STRATEGY.thisWeek.map((t, i) => (
            <li key={t} className="flex gap-3 px-5 py-3 text-sm">
              <span className="font-semibold text-muted-foreground">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">Your skills to show: {CHRIS.skills.join(', ')}. Your numbers: {CHRIS.wins.join('; ')}.</p>
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- Your week (the plan, and the motivation)
export async function ChrisWeek({ ctx }: Props) {
  if (!isChris(ctx)) return <NotInDemo />
  const done = WEEK.sprint.filter((s) => s.done)
  const max = Math.max(...WEEK.effort.map((e) => e.n))
  return (
    <div className="space-y-8">
      <PageHeader
        title={`Week ${WEEK.week}: your plan`}
        intro="Specific actions, each worth points, built from your strategy. When a search stalls, the plan changes."
        action={<DemoPreviewAction label="Add an action" slug={ctx.institution.slug} page="week" primary />}
      />
      <section aria-labelledby="mood-h" className="grid gap-4 md:grid-cols-3">
        <Card>
          <Kicker>Points this week</Kicker>
          <p className="mt-2 font-display text-4xl font-semibold text-ink">
            {WEEK.points}
            <span className="text-base text-muted-foreground"> / {WEEK.goal}</span>
          </p>
          <div className="mt-3">
            <Meter pct={Math.round((WEEK.points / WEEK.goal) * 100)} label="Points this week" tone="good" />
          </div>
        </Card>
        <Card>
          <Kicker>Streak</Kicker>
          <p className="mt-2 font-display text-4xl font-semibold text-ink">{WEEK.streak} days</p>
          <p className="mt-1 text-sm text-muted-foreground">Something done every day since your layoff.</p>
        </Card>
        <Card tone="blue">
          <h2 id="mood-h" className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            How are you today?
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            {['Stuck', 'Getting there', 'Moving', 'Fired up'].map((m) => (
              <span key={m} className={`rounded-lg border px-2 py-1.5 text-center ${m === WEEK.mood ? 'border-ink bg-ink text-white' : 'border-border bg-white'}`}>
                {m}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Up from “Stuck” on day 1. Your coach sees this only if you share it.</p>
        </Card>
      </section>
      <section aria-labelledby="sprint-h" className="space-y-3">
        <h2 id="sprint-h" className="text-base font-semibold">
          This week’s actions · {done.length} of {WEEK.sprint.length} done
        </h2>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {WEEK.sprint.map((s) => (
            <li key={s.what} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
              <span className="flex items-center gap-3">
                {s.done ? <Check className="size-4 text-success" aria-label="Done" /> : <Circle className="size-4 text-muted-foreground" aria-label="To do" />}
                <span className={s.done ? 'text-muted-foreground line-through' : ''}>{s.what}</span>
              </span>
              <span className="text-xs text-muted-foreground">{s.pts} pts</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="effort-h" className="space-y-3">
        <h2 id="effort-h" className="text-base font-semibold">
          Effort and results so far
        </h2>
        <Card>
          <ul className="space-y-3">
            {WEEK.effort.map((e) => (
              <li key={e.label} className="grid grid-cols-[9rem_1fr_2rem] items-center gap-3 text-sm">
                <span>{e.label}</span>
                <span className="h-3 rounded-full bg-muted">
                  <span className="block h-3 rounded-full bg-ink" style={{ width: `${Math.round((e.n / max) * 100)}%` }} />
                </span>
                <span className="text-right font-semibold">{e.n}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            The work you put in becomes your Dossier: proof of effort an employer can see, if you choose to share it.
          </p>
        </Card>
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- Jobs for you (real postings)
export async function ChrisJobs({ ctx, base }: Props) {
  if (!isChris(ctx)) return <NotInDemo />
  const local = readLocal((await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } }))?.enabledFeatures)
  const jobs = local ? await chrisJobs(local.anchorCity, local.anchorState).catch(() => [] as ChrisJob[]) : []
  return (
    <div className="space-y-8">
      <PageHeader
        title="Jobs for you"
        intro={`Real openings near ${local?.anchorCity ?? 'you'}, ranked for your level, your two lanes and your skills. Each says why it fits and what is missing.`}
        action={
          <Link href={`${base}/agent`} className="inline-flex h-10 items-center rounded-full bg-action px-5 text-sm font-semibold text-action-foreground hover:brightness-95">
            See your agent’s suggestions
          </Link>
        }
      />
      {jobs.length === 0 ? (
        <EmptyState icon={Sparkles} title="No matching jobs today" description="Postings refresh through the day; this list fills as employers post." />
      ) : (
        <ul className="space-y-3">
          {jobs.map((j) => (
            <li key={j.id} className="rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <a href={jobPath(j.id, false, 'demo')} target="_blank" rel="noreferrer" className="font-semibold text-ink hover:underline">
                    {j.title}
                  </a>
                  <p className="text-sm text-muted-foreground">
                    {j.company}
                    {pay(j) ? ` · ${pay(j)}` : ''}
                  </p>
                </div>
                <Chip tone={j.lane === 1 ? 'ink' : 'warm'}>{j.lane === 1 ? 'Lane 1: IT service' : 'Lane 2: customer success'}</Chip>
              </div>
              <p className={`mt-2 text-sm ${j.fit.startsWith('Stretch') ? 'text-muted-foreground' : 'text-success'}`}>{j.fit}.</p>
              {j.gap && <p className="text-sm text-muted-foreground">Gap to close: {j.gap}.</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">Postings come from employers’ own career sites. The person in this demo is sample; the jobs are real.</p>
    </div>
  )
}

// ---------------------------------------------------------------- Search agent
export async function ChrisAgent({ ctx }: Props) {
  if (!isChris(ctx)) return <NotInDemo />
  const tone: Record<string, 'ink' | 'warm' | 'good' | 'muted'> = { Refine: 'ink', Pivot: 'warm', Learn: 'good', Fractional: 'muted', Outreach: 'muted' }
  return (
    <div className="space-y-8">
      <PageHeader
        title="Your search agent"
        intro="It reads your applications, replies and plan every week and suggests what to change. You decide; nothing is sent without you."
        action={<DemoPreviewAction label="Review the drafts" slug={ctx.institution.slug} page="agent" primary />}
      />
      <Card tone="blue">
        <p className="text-sm">
          <span className="font-semibold">What it looked at this week:</span> 6 applications, 2 replies, 9 outreach messages, your calendar (2 conversations) and the skills your
          target jobs ask for.
        </p>
      </Card>
      <ul className="space-y-3">
        {AGENT.map((a) => (
          <li key={a.title} className="rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <Chip tone={tone[a.kind]}>{a.kind}</Chip>
                <h3 className="pt-1 font-semibold text-ink">{a.title}</h3>
                <p className="max-w-2xl text-sm text-muted-foreground">{a.detail}</p>
              </div>
              <DemoPreviewAction label={a.action} slug={ctx.institution.slug} page={`agent:${a.kind}`} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------- Network › People
export async function ChrisPeople({ ctx }: Props) {
  if (!isChris(ctx)) return <NotInDemo />
  return (
    <div className="space-y-8">
      <PageHeader
        title="Your network"
        intro="Your contacts, organized: who can open a door at the companies on your list, who you owe a follow-up, and where to meet people this week."
        action={<DemoPreviewAction label="Draft the next message" slug={ctx.institution.slug} page="people" primary />}
      />
      <section className="grid gap-3 sm:grid-cols-3">
        {NETWORK.stats.map((s) => (
          <Card key={s.label}>
            <p className="font-display text-3xl font-semibold text-ink">{s.n}</p>
            <p className="text-sm text-muted-foreground">{s.label}</p>
          </Card>
        ))}
      </section>
      <section aria-labelledby="intros-h" className="space-y-3">
        <h2 id="intros-h" className="text-base font-semibold">
          Warm paths into your target companies
        </h2>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {NETWORK.intros.map((p) => (
            <li key={p.who} className="grid gap-1 px-5 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <p className="font-semibold text-ink">
                  {p.who} <span className="ml-1 text-xs font-normal text-muted-foreground">via {p.path}</span>
                </p>
                <p className="text-sm text-muted-foreground">{p.how}</p>
                <p className="text-sm">{p.ask}</p>
              </div>
              <DemoPreviewAction label="Draft it" slug={ctx.institution.slug} page="people:intro" />
            </li>
          ))}
        </ul>
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <Card tone="warm">
          <h2 className="text-base font-semibold">Follow-ups due</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {NETWORK.followUps.map((f) => (
              <li key={f.what}>
                <span className="font-semibold">{f.who}:</span> {f.what} <span className="text-xs text-muted-foreground">· {dayLabel(f.due)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="text-base font-semibold">Where to meet people</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {NETWORK.events.map((e) => (
              <li key={e.what}>
                {e.what} <span className="text-xs text-muted-foreground">· {e.who} · {dayLabel(e.when)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- Finances and benefits, from every community
export async function ChrisBenefits({ ctx, base }: Props) {
  if (!isChris(ctx)) return <NotInDemo />
  const total = COMMUNITIES.reduce((a, c) => a + c.items.length, 0)
  return (
    <div className="space-y-8">
      <PageHeader
        title="Help from all your communities"
        intro={`${total} things you can use right now, from your past employer, your workforce program and board, your university and your state, in one place.`}
        action={
          <Link href={`${base}/wioa`} className="inline-flex h-10 items-center rounded-full bg-action px-5 text-sm font-semibold text-action-foreground hover:brightness-95">
            Check training funds
          </Link>
        }
      />
      <Card tone="blue">
        <p className="text-sm">
          <span className="font-semibold">Your money runway:</span> severance covers 12 weeks; unemployment insurance starts after it; health coverage is paid through
          month 3. That leaves time for a 6-week certificate if you want one.
        </p>
      </Card>
      <ul className="grid gap-4 md:grid-cols-2">
        {COMMUNITIES.map((c) => (
          <li key={c.name} className="rounded-2xl border border-border bg-card p-5">
            <p className="text-xs text-muted-foreground">{c.kind}</p>
            <h2 className="font-semibold text-ink">{c.name === 'One Louisville Talent Hub' ? (ctx.institution.programBrandName ?? ctx.institution.name) : c.name}</h2>
            <ul className="mt-3 space-y-2">
              {c.items.map((i) => (
                <li key={i.what} className="text-sm">
                  <span className="font-medium">{i.what}</span>
                  <span className="block text-muted-foreground">{i.detail}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Sample: each organization lists its own help; the amounts here are illustrative.</p>
    </div>
  )
}

// ---------------------------------------------------------------- WIOA training funds (the job seeker's side)
export async function ChrisWioa({ ctx }: Props) {
  if (!isChris(ctx)) return <NotInDemo />
  const ready = WIOA_DOCS.filter((d) => d.ready).length
  return (
    <div className="space-y-8">
      <PageHeader
        title="Training funds (WIOA)"
        intro="Federal WIOA funds can pay for approved training after a layoff. Your answers fill in most of KentuckianaWorks’ intake, so your first meeting starts with the training, not the paperwork."
        action={<DemoPreviewAction label="Send my intake to KentuckianaWorks" slug={ctx.institution.slug} page="wioa" primary />}
      />
      <Card tone="blue">
        <p className="text-sm">
          <span className="font-semibold">Likely eligible as a dislocated worker:</span> you were laid off, the job is not coming back, and you live in Kentucky. A KentuckianaWorks
          career coach confirms eligibility at your appointment.
        </p>
      </Card>
      <section aria-labelledby="q-h" className="space-y-3">
        <h2 id="q-h" className="text-base font-semibold">
          1. Your answers ({WIOA_QUESTIONS.length}, most filled in for you)
        </h2>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {WIOA_QUESTIONS.map((q) => (
            <li key={q.q} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[1fr_1fr_8rem]">
              <span className="text-muted-foreground">{q.q}</span>
              <span className="font-medium">
                {q.a}
                {q.days !== undefined ? `, ${dayLabel(q.days)}` : ''}
              </span>
              <span className="text-xs text-muted-foreground sm:text-right">{q.from}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="d-h" className="space-y-3">
        <h2 id="d-h" className="text-base font-semibold">
          2. Documents · {ready} of {WIOA_DOCS.length} ready
        </h2>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {WIOA_DOCS.map((d) => (
            <li key={d.doc} className="flex items-start gap-3 px-5 py-3 text-sm">
              {d.ready ? <FileCheck2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Ready" /> : <FileClock className="mt-0.5 size-4 shrink-0 text-orange" aria-label="To bring" />}
              <span>
                <span className="font-medium">{d.doc}</span>
                <span className="block text-muted-foreground">{d.how}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="s-h" className="space-y-3">
        <h2 id="s-h" className="text-base font-semibold">
          3. What happens when you send it
        </h2>
        <Card>
          <ol className="space-y-2 text-sm">
            <li>1. KentuckianaWorks receives your answers, your documents and, if you agree, your search plan and skills gaps.</li>
            <li>2. A career coach calls within two business days to book your appointment.</li>
            <li>3. Eligibility and enrollment happen with the coach, in the state’s system. Your NextChapter plan updates when training is approved.</li>
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">You choose what to share. NextChapter never asks for or keeps your Social Security number.</p>
        </Card>
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- Learn: the plan for the customer success lane
export function ChrisLearnPlan() {
  const map: Record<string, { course: string; who: string; detail: string; funded: string }> = {
    Onboarding: { course: 'Customer onboarding playbooks', who: 'NextChapter AI-retraining course', detail: '3 weeks · online', funded: 'Free through One Louisville' },
    Excel: { course: 'Excel for operations leaders', who: 'Kentucky Career Center workshop', detail: '2 sessions · in person', funded: 'Free' },
    CRM: { course: 'Salesforce administrator certificate', who: 'Local college partner', detail: '6 weeks · evenings', funded: 'WIOA-eligible' },
    'Project management': { course: 'Project management (CAPM prep)', who: 'University continuing education', detail: '8 weeks · online', funded: 'WIOA-eligible' },
    Salesforce: { course: 'Salesforce basics', who: 'Trailhead, with One Louisville study group', detail: '12 hours · self-paced', funded: 'Free' },
  }
  return (
    <section aria-labelledby="cplan-h" className="space-y-3">
      <div>
        <h2 id="cplan-h" className="text-base font-semibold">
          Your plan for the customer success lane
        </h2>
        <p className="text-sm text-muted-foreground">Each gap below, matched to a course one of your communities offers, in the order that helps most.</p>
      </div>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {CHRIS.gaps.map((g, i) => {
          const c = map[g.skill]
          return (
            <li key={g.skill} className="grid gap-2 px-5 py-4 sm:grid-cols-[11rem_1fr_9rem] sm:items-center">
              <div>
                <p className="font-medium">{g.skill}</p>
                <p className="text-xs text-muted-foreground">in {g.share}% of target jobs</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-ink">{c.course}</p>
                <p className="text-xs text-muted-foreground">
                  {c.who} · {c.detail}
                </p>
              </div>
              <div className="sm:text-right">
                <Chip tone={c.funded.startsWith('WIOA') ? 'warm' : 'good'}>{c.funded}</Chip>
                {i < 2 && <p className="mt-1 text-xs text-muted-foreground">{i === 0 ? 'In progress · 20%' : 'Next'}</p>}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-muted-foreground">Sample course names; each organization lists its own.</p>
    </section>
  )
}

// ---------------------------------------------------------------- Coaching, the job seeker's side
export function ChrisCoachPanel({ slug }: { slug: string }) {
  return (
    <section aria-labelledby="mycoach-h" className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Kicker>Your coach</Kicker>
            <h2 id="mycoach-h" className="mt-1 font-display text-2xl font-semibold text-ink">
              {COACH.name}
            </h2>
            <p className="text-sm text-muted-foreground">One Louisville coach · {COACH.focus}</p>
            <p className="mt-2 text-sm">
              Next session <span className="font-semibold">{dayLabel(COACH.nextSession)}</span>, 30 minutes, video. Last session {dayLabel(COACH.lastSession)}.
            </p>
          </div>
          <DemoPreviewAction label="Message Grace" slug={slug} page="coaching" primary />
        </div>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card tone="warm">
          <h3 className="text-base font-semibold">Who owes what from your last session</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {COACH.followUps.map((f) => (
              <li key={f.what} className="flex gap-2">
                {f.done ? <Check className="mt-0.5 size-4 shrink-0 text-success" aria-label="Done" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Open" />}
                <span>
                  <span className="font-semibold">{f.who}:</span> {f.what}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card tone="blue">
          <h3 className="text-base font-semibold">What Grace sees before you meet</h3>
          <p className="mt-2 text-sm">
            Because you shared your search: your strategy, this week’s plan and points, your 6 applications and 2 replies, your skills gaps and how you’re feeling. You don’t
            spend the first ten minutes catching her up.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">Change what she sees any time in Account and privacy.</p>
        </Card>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- The coach's view of Chris (Talent Hub › People › Coach view)
export async function CoachView({ ctx }: Props) {
  if (!ctx.institution.isDemo) return <NotInDemo />
  const last = await prisma.institutionMember
    .findFirst({ where: { institutionId: ctx.institution.id, id: { endsWith: '_member_featured' } }, select: { lastName: true } })
    .then((m) => m?.lastName ?? '')
  const name = `Chris${last ? ` ${last}` : ''}`
  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">Coach view: {COACH.name}’s clients</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          What a coach sees for the people who share their search with them: the whole search, what the person is missing, and every resource the region can offer them. People
          who don’t share show only their name.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {COACH_CLIENTS.map((c, i) => (
          <li key={c.name} className={`rounded-lg border p-3 text-sm ${i === 0 ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}>
            <p className="font-semibold">{i === 0 ? name : c.name}</p>
            <p className="text-xs text-muted-foreground">{c.situation}</p>
            <p className={`mt-1 text-xs ${c.shared ? '' : 'text-muted-foreground'}`}>{c.signal}</p>
          </li>
        ))}
      </ul>
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">{name}</h3>
            <p className="text-sm text-muted-foreground">
              {CHRIS.title}, {CHRIS.employer} ({CHRIS.years} years) · laid off {dayLabel(-LAID_OFF_DAYS_AGO)} · {CHRIS.school} alum · next session {dayLabel(COACH.nextSession)}
            </p>
          </div>
          <DemoPreviewAction label="Open session notes" slug={ctx.institution.slug} page="coach" primary />
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            { k: 'Applications', v: '6', s: '2 replies' },
            { k: 'Outreach', v: '9', s: '2 conversations' },
            { k: 'Plan this week', v: `${WEEK.points}/${WEEK.goal}`, s: `${WEEK.streak}-day streak` },
            { k: 'Mood', v: WEEK.mood, s: 'up from Stuck' },
          ].map((t) => (
            <div key={t.k} className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">{t.k}</p>
              <p className="text-xl font-semibold">{t.v}</p>
              <p className="text-xs text-muted-foreground">{t.s}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-2">
            <h4 className="text-sm font-semibold">His strategy</h4>
            <ul className="space-y-1 text-sm">
              {STRATEGY.lanes.map((l) => (
                <li key={l.name}>
                  {l.name} · {l.effort}%
                </li>
              ))}
            </ul>
            <h4 className="pt-2 text-sm font-semibold">Gaps for customer success</h4>
            <p className="text-sm">{CHRIS.gaps.map((g) => `${g.skill} (${g.share}%)`).join(', ')}</p>
          </div>
          <div className="space-y-2 rounded-lg bg-orange/10 p-3">
            <h4 className="text-sm font-semibold">Talk about this session</h4>
            <ul className="space-y-1.5 text-sm">
              {COACH.prep.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
          <div className="space-y-2 rounded-lg bg-sky-50 p-3">
            <h4 className="text-sm font-semibold">What you can offer him</h4>
            <ul className="space-y-1.5 text-sm">
              <li>WIOA funds for the Salesforce certificate (KentuckianaWorks; intake started)</li>
              <li>4 UofL alumni in customer success at companies on his list</li>
              <li>Summit Ridge Health Partners, a member company hiring for IT operations</li>
              <li>One Louisville’s free AI at Work course</li>
            </ul>
          </div>
        </div>
        <div>
          <h4 className="text-sm font-semibold">Follow-ups from the last session</h4>
          <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            {COACH.followUps.map((f) => (
              <li key={f.what} className="flex gap-2">
                {f.done ? <Check className="mt-0.5 size-4 shrink-0 text-success" aria-label="Done" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Open" />}
                <span>
                  <span className="font-semibold">{f.who}:</span> {f.what}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <p className="text-xs text-muted-foreground">Sample people. A coach sees this only for people who chose to share their search with them; session notes stay between the two of them.</p>
    </div>
  )
}

// ---------------------------------------------------------------- WIOA intake, the board's side (Talent Hub › People › WIOA intake)
export async function WioaIntakeQueue({ ctx }: Props) {
  if (!ctx.institution.isDemo) {
    return <EmptyState icon={Sparkles} title="WIOA intake is in design" description="Shown in demos while we scope it with workforce boards." />
  }
  if (!wioaOn((await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } }))?.enabledFeatures)) {
    return <EmptyState icon={Sparkles} title="WIOA intake belongs to the workforce board" description="Turn on WIOA for this organization to see the intake queue." />
  }
  const counts = { received: 24, booked: 15, enrolled: 9 }
  const chris = WIOA_QUEUE[0]
  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">WIOA intake</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          People who asked for training funds, with their intake answers and documents ready before the first meeting. Intake, not case management: eligibility, enrollment and
          case notes stay in the state’s system. No Social Security numbers are kept here.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { k: 'Intakes received, last 30 days', v: counts.received },
          { k: 'Appointments booked', v: counts.booked },
          { k: 'Enrolled in training', v: counts.enrolled },
        ].map((t) => (
          <div key={t.k} className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{t.k}</p>
            <p className="text-2xl font-semibold">{t.v}</p>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-sm">
          <caption className="sr-only">WIOA intake queue</caption>
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              {['Person', 'Came from', 'Layoff', 'Likely category', 'Documents', 'Training wanted', 'Status'].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {WIOA_QUEUE.map((r, i) => (
              <tr key={r.name} className={i === 0 ? 'bg-primary/5' : ''}>
                <td className="px-3 py-2 font-medium">{r.name}</td>
                <td className="px-3 py-2">{r.from}</td>
                <td className="px-3 py-2">{r.layoff}</td>
                <td className="px-3 py-2">{r.category}</td>
                <td className="px-3 py-2">{r.docs}</td>
                <td className="px-3 py-2">{r.training}</td>
                <td className="px-3 py-2">{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">{chris.name}: intake packet</h3>
            <p className="text-sm text-muted-foreground">
              Sent {dayLabel(0)} from {chris.from}. He agreed to share his search plan and skills gaps with your career coach.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <DemoPreviewAction label="Book the appointment" slug={ctx.institution.slug} page="wioa-intake" primary />
            <DemoPreviewAction label="Download for the state system" slug={ctx.institution.slug} page="wioa-intake:export" />
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div>
            <h4 className="text-sm font-semibold">Intake answers</h4>
            <ul className="mt-2 space-y-1 text-sm">
              {WIOA_QUESTIONS.map((q) => (
                <li key={q.q}>
                  <span className="text-muted-foreground">{q.q}</span> {q.a}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold">Documents</h4>
            <ul className="mt-2 space-y-1 text-sm">
              {WIOA_DOCS.map((d) => (
                <li key={d.doc} className="flex gap-2">
                  {d.ready ? <Check className="mt-0.5 size-4 shrink-0 text-success" aria-label="Received" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="At appointment" />}
                  {d.doc}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg bg-sky-50 p-3">
            <h4 className="text-sm font-semibold">His search, shared with consent</h4>
            <ul className="mt-2 space-y-1 text-sm">
              <li>
                Target: {CHRIS.title} roles, and a move into {CHRIS.target.toLowerCase()}
              </li>
              <li>Gaps: {CHRIS.gaps.slice(0, 3).map((g) => g.skill).join(', ')}</li>
              <li>6 applications, 2 replies in week 1</li>
              <li>Coach at One Louisville: {COACH.name}</li>
            </ul>
          </div>
        </div>
      </section>
      <p className="text-xs text-muted-foreground">Sample people. Proposed with KentuckianaWorks after the Dec 7 session; scoped with the board before it is built for real.</p>
    </div>
  )
}
