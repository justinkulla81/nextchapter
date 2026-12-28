// Talent Hub › Market › Industry layoffs (One Louisville, 2026-12-21): the industries the organization tracks, layoffs in them
// nationwide, the region's open jobs those workers fit, and for each layoff a kit the organization runs itself: a public landing
// page, a one-click campaign link, ad targeting text, a note to the area's workforce board and a social post. We contact no one.
// Reads stored figures only (src/lib/workforce/industries-data.ts) plus the workforce boards the to-dos name.

import Link from 'next/link'
import { Factory, MapPin } from 'lucide-react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { EmptyState } from '@/components/ui/empty-state'
import { readCampaignLinks } from '@/lib/workforce/edo-reports'
import { campaignUrl } from '@/lib/campaigns/campaign-links'
import { getStateBoards } from '@/lib/seo/workforce-pages'
import { stateSlug as stateSlugOf } from '@/lib/seo/states'
import { createIndustryCampaignLink, markIndustryTodoDone, saveTrackedIndustries } from '@/app/i/[slug]/(portal)/industry-actions'
import { loadIndustryLayoffs, orgRegion, regionIndustries, regionRecruit } from '@/lib/workforce/industries-data'
import {
  SITE, STAFFING_SOURCE, industryChoices, boardNoteText, eventLine, industryTodos, landingPath, landingSlug, matchOccupations, placeText, readLayoffMin,
  readTodosDone, readTrackedIndustries, sectorLabel, socialPostText, suggestIndustries, targetingText, trendText,
  type IndustryEvent, type IndustryLayoffsFigure, type IndustrySuggestion, type RegionIndustries,
} from '@/lib/workforce/industries'
import type { SectorCode } from '@/lib/warn/industry-sector'
import { CopyBlock, CreateKitLinkButton, IndustryPicker, LayoffKit, MarkDoneButton } from './IndustryControls'
import { NextStepCard } from '@/components/workforce/NextStepCard'
import { layoffNextSteps } from '@/lib/workforce/ai-retraining-data'
import { orgBoardHref, type NextStep } from '@/lib/workforce/ai-retraining'

type Props = { ctx: WorkspaceContext; searchParams: { event?: string }; base: string }
type Result = { ok?: boolean; error?: string; message?: string; url?: string } | undefined

const n0 = (n: number) => Math.round(n).toLocaleString('en-US')
const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`
const dayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const day = (iso: string) => dayFmt.format(new Date(`${iso}T12:00:00Z`))

export interface BoardRef { name: string; website: string | null; pageUrl: string | null }

/** Everything the page shows, worked out on the server (or given by the dev preview). */
export interface IndustryTrackerData {
  slug: string
  orgName: string
  region: { short: string; name: string }
  readOnly: boolean
  regionFig: RegionIndustries | null
  suggestions: IndustrySuggestion[]
  tracked: SectorCode[]
  layoffMin: number
  layoffs: IndustryLayoffsFigure | null
  openBySoc: Record<string, number>
  todos: IndustryEvent[]
  focus: string | null
  /** Campaign links already made, by target path. */
  links: Record<string, string>
  boards: Record<string, BoardRef>
  /** Each tracked industry's next step for its laid-off workers: similar local roles with open jobs and a short retraining seat. */
  nextSteps: Record<string, NextStep>
  home: { city: string; state: string } | null
  boardHref: string | null
  now: Date
}

export interface IndustryTrackerActions {
  save: (codes: string[], min: number) => Promise<Result>
  createLink: (a: { sector: string; city: string; state: string; cbsa: string | null; eventId: string | null }) => Promise<Result>
  markDone: (eventId: string) => Promise<Result>
}

export async function HubIndustries({ ctx, searchParams }: Props) {
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { name: true, programBrandName: true, orgType: true, profile: true, enabledFeatures: true } })
  const region = await orgRegion(inst)
  if (!region) {
    return <EmptyState icon={MapPin} title="Set your region to track industries" description="We work out your region’s biggest industries and count its open jobs from your region. Set your city on Reports › Kept in region, and this page fills in." />
  }
  const tracked = readTrackedIndustries(inst.enabledFeatures)
  const layoffMin = readLayoffMin(inst.enabledFeatures)
  const now = new Date()
  const [regionFig, layoffs, recruit] = await Promise.all([regionIndustries(region.cbsa), loadIndustryLayoffs(), tracked.length ? regionRecruit(region.cbsa) : Promise.resolve(null)])
  const todos = industryTodos(layoffs, tracked, layoffMin, readTodosDone(inst.enabledFeatures), now)
  const shown = [...todos, ...tracked.flatMap((c) => layoffs?.sectors[c]?.largest ?? [])]
  const links: Record<string, string> = {}
  for (const l of readCampaignLinks(inst.enabledFeatures)) if (l.target) links[l.target] = campaignUrl(ctx.institution.slug, l.key)
  const data: IndustryTrackerData = {
    slug: ctx.institution.slug,
    orgName: inst.programBrandName ?? inst.name,
    region: { short: region.short, name: region.name },
    readOnly: ctx.readOnly,
    regionFig,
    suggestions: suggestIndustries(regionFig),
    tracked,
    layoffMin,
    layoffs,
    openBySoc: recruit?.openBySoc ?? {},
    todos,
    focus: typeof searchParams.event === 'string' ? searchParams.event : null,
    links,
    boards: await boardsFor(shown),
    nextSteps: await layoffNextSteps([...tracked, ...todos.map((t) => t.sector)], ctx.institution.id, recruit).catch((): Record<string, NextStep> => ({})),
    home: region.home ? { city: region.home.city, state: region.home.state } : null,
    boardHref: orgBoardHref(ctx.institution.slug),
    now,
  }
  const slug = ctx.institution.slug
  return (
    <IndustryTrackerView
      data={data}
      actions={{
        save: saveTrackedIndustries.bind(null, slug),
        createLink: createIndustryCampaignLink.bind(null, slug),
        markDone: markIndustryTodoDone.bind(null, slug),
      }}
    />
  )
}

/** The workforce boards the shown layoffs name, with their public page (where a board claims its free page). */
async function boardsFor(events: IndustryEvent[]): Promise<Record<string, BoardRef>> {
  const ids = [...new Set(events.map((e) => e.boardId).filter((b): b is string => !!b))].slice(0, 80)
  if (!ids.length) return {}
  const rows = await prisma.workforceBoard.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, knownAs: true, state: true, website: true } }).catch(() => [])
  const out: Record<string, BoardRef> = {}
  for (const r of rows) {
    const hit = (await getStateBoards(r.state).catch(() => [])).find((b) => b.id === r.id)
    out[r.id] = { name: r.knownAs ?? r.name, website: r.website, pageUrl: hit ? `${SITE}/workforce-boards/${stateSlugOf(r.state)}/${hit.slug}` : null }
  }
  return out
}

function Section({ id, title, intro, tone, children }: { id: string; title: string; intro?: string; tone?: 'act' | 'ref'; children: React.ReactNode }) {
  const cls = tone === 'act'
    ? 'space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900 dark:bg-amber-950/30'
    : tone === 'ref' ? 'space-y-3 rounded-lg border border-border bg-muted/30 p-4' : 'space-y-3'
  return (
    <section aria-labelledby={`${id}-h`} id={id} className={cls}>
      <div>
        <h2 id={`${id}-h`} className="text-base font-semibold">{title}</h2>
        {intro && <p className="max-w-3xl text-sm text-muted-foreground">{intro}</p>}
      </div>
      {children}
    </section>
  )
}

/** The page itself, from loaded data (also rendered by the dev preview). */
export function IndustryTrackerView({ data, actions }: { data: IndustryTrackerData; actions: IndustryTrackerActions }) {
  const { region, tracked } = data
  const { suggested, others } = industryChoices(data.regionFig)
  const picker = (label: string) => <IndustryPicker suggested={suggested} others={others} tracked={tracked} layoffMin={data.layoffMin} save={actions.save} saveLabel={label} />

  if (!tracked.length) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-xl font-semibold">Recruit the people your region’s industries are losing elsewhere</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Pick up to six industries. We watch layoffs in them across the country, count the open {region.short} jobs those workers fit, and give you a ready kit for each layoff: a landing page, a campaign link, ad targeting, a note to that area’s workforce board and a social post.
          </p>
        </div>
        {data.readOnly ? <p className="text-sm text-muted-foreground">An administrator picks the industries. Your seat is read-only.</p> : picker('Start tracking these industries')}
        <RegionTable fig={data.regionFig} />
      </div>
    )
  }

  const totals = tracked.map((c) => data.layoffs?.sectors[c]?.workers30 ?? 0).reduce((a, b) => a + b, 0)
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">
          {data.todos.length ? `${data.todos.length} new ${data.todos.length === 1 ? 'layoff' : 'layoffs'} in your industries to act on` : 'No new layoffs to act on in your industries'}
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {n0(totals)} workers were laid off nationwide in the last 30 days in {tracked.map((c) => sectorLabel(c)?.toLowerCase()).join(', ')}. A layoff of {n0(data.layoffMin)} or more becomes a to-do, with its kit ready. We contact no one: you run each kit yourself.
        </p>
      </div>

      <Section id="todos" title="To do" intro={`Layoffs of ${n0(data.layoffMin)} or more workers in the last 14 days, largest first.`} tone="act">
        {data.todos.length ? (
          <ul className="space-y-3">
            {data.todos.map((e) => <li key={e.id}><EventKit e={e} data={data} actions={actions} todo /></li>)}
          </ul>
        ) : (
          <p className="text-sm">None right now. The largest layoffs of the last 90 days are below, each with its kit.</p>
        )}
      </Section>

      <Section id="industries" title="Your industries, nationwide" intro="Layoffs filed or reported in the last 90 days, where they are, and the largest, each with its kit.">
        <div className="space-y-6">
          {tracked.map((c) => <IndustryBlock key={c} code={c} data={data} actions={actions} />)}
        </div>
        {data.layoffs && (
          <p className="text-xs text-muted-foreground">
            Industry comes from the NAICS code on the filing, else the employer’s industry on our records. {n0(data.layoffs.unmapped90)} of {n0(data.layoffs.mapped90 + data.layoffs.unmapped90)} notices of the last 90 days give neither and are not counted in any industry. Matched occupations: {STAFFING_SOURCE}.
          </p>
        )}
      </Section>

      <Section id="region" title={`${region.short}’s industries`} tone="ref">
        <RegionTable fig={data.regionFig} />
        {!data.readOnly && (
          <details>
            <summary className="cursor-pointer text-sm font-medium">Change the industries you track</summary>
            <div className="mt-3">{picker('Save industries')}</div>
          </details>
        )}
      </Section>
    </div>
  )
}

function IndustryBlock({ code, data, actions }: { code: SectorCode; data: IndustryTrackerData; actions: IndustryTrackerActions }) {
  const s = data.layoffs?.sectors[code]
  const m = matchOccupations(code, data.openBySoc)
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{sectorLabel(code)}</h3>
      {!s || !s.notices90 ? (
        <p className="text-sm text-muted-foreground">No layoffs filed or reported in this industry in the last 90 days.</p>
      ) : (
        <>
          <p className="text-sm">
            {n0(s.workers30)} workers in {n0(s.notices30)} {s.notices30 === 1 ? 'layoff' : 'layoffs'} in 30 days; {n0(s.workers90)} in 90 days, {trendText(s)}.
            {m.open > 0 && <> {n0(m.open)} open {data.region.short} jobs fit this industry’s main occupations.</>}
          </p>
          <WeekBars weeks={s.weeks} label={`${sectorLabel(code)}: workers laid off by week, last 13 weeks`} />
          {s.byCity.length > 0 && (
            <p className="text-sm"><span className="text-muted-foreground">Where, by city:</span> {s.byCity.slice(0, 6).map((p) => `${placeText(p)} (${n0(p.workers)})`).join(' · ')}</p>
          )}
          {s.byState.length > 0 && (
            <p className="text-sm"><span className="text-muted-foreground">By state:</span> {s.byState.slice(0, 6).map((p) => `${p.state} (${n0(p.workers)})`).join(' · ')}</p>
          )}
          <ul className="space-y-2">
            {/* A layoff already in To do keeps its kit there, once. */}
            {s.largest.filter((e) => !data.todos.some((t) => t.id === e.id)).slice(0, 5).map((e) => <li key={e.id}><EventKit e={e} data={data} actions={actions} /></li>)}
          </ul>
        </>
      )}
    </div>
  )
}

/** Workers laid off by week: thirteen bars, oldest left, scaled to the largest week. */
function WeekBars({ weeks, label }: { weeks: number[]; label: string }) {
  const max = Math.max(...weeks, 1)
  return (
    <div role="img" aria-label={`${label}: ${weeks.map(n0).join(', ')}`} className="flex h-10 items-end gap-1">
      {weeks.map((w, i) => <div key={i} className="w-3 rounded-sm bg-sky-600/70" style={{ height: `${Math.max(2, Math.round((w / max) * 40))}px` }} title={`${n0(w)} workers`} />)}
    </div>
  )
}

function EventKit({ e, data, actions, todo }: { e: IndustryEvent; data: IndustryTrackerData; actions: IndustryTrackerActions; todo?: boolean }) {
  const m = matchOccupations(e.sector, data.openBySoc)
  const page = e.city && e.state ? landingSlug(e.sector, e.city, e.state) : null
  const path = page ? landingPath(data.slug, page) : null
  const landingUrl = path ? `${SITE}${path}` : null
  const linkUrl = path ? data.links[path] ?? null : null
  const shareUrl = linkUrl ?? landingUrl ?? `${SITE}/jobs`
  const board = e.boardId ? data.boards[e.boardId] ?? null : null
  const ev = { eventId: e.id, industry: e.sector, city: e.city }
  return (
    <LayoffKit
      eventId={e.id}
      industry={e.sector}
      city={e.city}
      open={data.focus === e.id && (!!todo || !data.todos.some((t) => t.id === e.id))}
      summary={<><span className="font-medium">{e.employer}</span> · {n0(e.workers)} workers · {placeText(e)} · {day(e.date)}{m.open ? <> · <span className="font-medium">{n0(m.open)} {data.region.short} jobs fit</span></> : null}</>}
    >
      <p className="text-sm">{eventLine(e, m, data.region.short)}</p>
      {data.nextSteps[e.sector] && <NextStepCard step={data.nextSteps[e.sector]} region={data.region.short} home={data.home} boardHref={data.boardHref} audience="staff" />}
      {path ? (
        <div className="space-y-2">
          <p className="text-sm">
            <span className="font-medium">Landing page:</span>{' '}
            <Link prefetch={false} href={path} target="_blank" className="text-primary underline-offset-2 hover:underline">{landingUrl}</Link>
            <span className="block text-xs text-muted-foreground">Public, with the matching jobs, pay after housing next to {e.city}, and one sign-up ask. It never names the employer.</span>
          </p>
          {!data.readOnly && <CreateKitLinkButton existingUrl={linkUrl} create={actions.createLink.bind(null, { sector: e.sector, city: e.city!, state: e.state!, cbsa: e.cbsa, eventId: e.id })} />}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">This layoff names no city we can place, so it has no landing page of its own. Use a city above, or your jobs page.</p>
      )}
      <CopyBlock title="Ad targeting for your ad team" text={targetingText({ e, m, region: data.region.short, url: shareUrl })} event="industry_targeting_copied" properties={ev} />
      <div className="space-y-1">
        <CopyBlock
          title={board ? `Note to ${board.name}` : 'Note to the area’s workforce board'}
          text={boardNoteText({ e, m, orgName: data.orgName, region: data.region.short, boardName: board?.name ?? null, url: shareUrl, boardPageUrl: board?.pageUrl ?? null })}
          event="industry_board_note_copied"
          properties={{ ...ev, boardId: e.boardId }}
        />
        <p className="text-xs text-muted-foreground">
          You send it yourself.{' '}
          {board?.website ? <>Their site: <a href={board.website} target="_blank" rel="noreferrer" className="underline">{board.website}</a>.</> : e.state ? <>Find the board on <Link prefetch={false} href={`/workforce-boards/${stateSlugOf(e.state)}`} target="_blank" className="underline">{SITE}/workforce-boards/{stateSlugOf(e.state)}</Link>.</> : null}
        </p>
      </div>
      <CopyBlock title="Social post" text={socialPostText({ e, m, region: data.region.short, url: shareUrl })} event="industry_post_copied" properties={ev} />
      {todo && !data.readOnly && <MarkDoneButton run={actions.markDone.bind(null, e.id)} />}
    </LayoffKit>
  )
}

function RegionTable({ fig }: { fig: RegionIndustries | null }) {
  if (!fig?.sectors.length) return <EmptyState icon={Factory} title="Your region’s industry figures are being built" description="They come from the Bureau of Labor Statistics and refresh monthly. Come back shortly." />
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Private-sector jobs by industry in the region, against the US</caption>
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Industry</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Jobs</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Share of region</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Against the US share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {fig.sectors.slice(0, 12).map((s) => (
              <tr key={s.code}>
                <td className="px-3 py-2">{s.label}</td>
                <td className="px-3 py-2 text-right tabular-nums">{n0(s.jobs)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{pct(s.share)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{s.lq.toFixed(1)}×</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{fig.source}, {fig.period}, the {fig.counties} counties of {fig.name}. “Against the US share” is the location quotient: 2.0× means the region holds twice the country’s share of jobs in that industry. County figures BLS withholds are left out. One quarter&apos;s jobs over the metro&apos;s counties, so it differs from the annual averages over your own counties in the market tracker&apos;s jobs-and-pay history.</p>
    </div>
  )
}
