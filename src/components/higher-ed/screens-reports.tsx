// Workforce Hub › Reports (owner, 2026-12-21): one place for an economic development organization's reports. A list of
// reports on the left, one report at a time on the right, each opening with one headline number and why it moved, then at
// most two sections. Every report downloads as CSV and prints on one page. Counts of people under 10 never show
// (src/lib/privacy/reporting.ts); no person is named. A college keeps its own board report (AdminBoard).

import { BoardWageHistory } from '@/components/seo/BoardWageHistory'
import { AiWorkforceSection } from '@/components/workforce/AiWorkforceSection'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { orgBasePath, orgKindOf } from '@/lib/higher-ed/workspaces'
import { prisma } from '@/lib/prisma'
import { cn } from '@/lib/utils'
import { REPORT_MIN_CELL } from '@/lib/privacy/reporting'
import { FIRST_CHECKINS_LINE } from '@/lib/regions/portal-thresholds'
import { PLAN_CONTACT_EMAIL } from '@/lib/plans/entitlements'
import { getMetroStats } from '@/lib/workforce/peer-compare-data'
import { isRegionalProgramOrg } from '@/lib/regions/program-org-types'
import { completeItemForReport, completeMode, completeOpen, type CompleteMode, type PlanItem } from '@/lib/regions/plan-items'
import { CompleteAskLine, CompletePreview, CompleteTag } from '@/components/plans/CompleteParts'
import {
  REPORTS, fmtDay, isReportKey, monthKey, readCampaignLinks, readCampaignSpend, periodsFor, ORIGINS,
  NOTICED_NOTE, BOARD_VISITORS_NOTE, type ActivityReport, type GapLine, type OriginSplit, type BoardSummary, type CampaignReport, type EmployerReport, type GrantReport, type Headline, type MarketTracker, type MoveSection, type MoversReport, type ReportKey,
} from '@/lib/workforce/edo-reports'
import { STAGE_LABELS, monthLabel, moveSettingsFrom, type MoverStage } from '@/lib/workforce/move-verification'
import { loadMovers, type MoverListItem } from '@/lib/workforce/move-verification-data'
import { isMoverStaff } from '@/lib/workforce/move-staff'
import { AskEmployerButton, MoverSettingsForm } from '@/components/workforce/MoverControls'
import { loadEdoReport, loadGapLine } from '@/lib/workforce/edo-reports-data'
import type { AttractionReport } from '@/lib/workforce/edo-attraction'
import { AdminBoard } from './screens-lifecycle'
import { PrintButton } from './PrintButton'
import { homeMetro } from '@/lib/places/home-metro'
import { eventPath } from '@/lib/campaigns/campaign-links'
import { PartnerBenefitsPanel, RECRUITING_TITLE, RecruitingLayoffsPanel } from '@/components/partners/PartnerBenefitsPanel'
import { SuggestedSectionView } from '@/components/relocate/SuggestedPromptPreview'
import { regionForOrg } from '@/lib/regions/region-org'
import { AddCampaignLinkForm, AnnualReportLink, CampaignLinkActions, CampaignSpendForm, ReportCsvLink, ReportLink } from './ReportForms'
import { checkinsEnough, gapEnough, gate, gateOpen, splitsEnough, type Gate } from '@/lib/regions/portal-thresholds'
import { EnoughDataNote, FirstCheckinsLine } from '@/components/workforce/EnoughData'
import { CountyTableView, GrantProgramView } from '@/components/workforce/GrantProgramView'
import { GrantPeriodLinks, LeadImportForm } from '@/components/workforce/GrantProgramForms'
import type { GrantProgramReport } from '@/lib/workforce/grant-program'

type Props = { ctx: WorkspaceContext; searchParams: { r?: string; period?: string; gp?: string }; base: string }

const usd = (n: number | null) => (n === null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }))
const pct = (x: number | null, d = 0) => (x === null ? '—' : `${(x * 100).toFixed(d)}%`)
const num = (x: number | null, d = 1) => (x === null ? '—' : x.toFixed(d))

export async function WfReports(props: Props) {
  const { ctx, searchParams, base } = props
  if (orgKindOf(ctx.institution.orgType) !== 'workforce') return <AdminBoard ctx={ctx} base={base} />
  // Chambers and economic development organizations: two panels of their own, not CSV reports. "Recruiting where the layoffs are"
  // (Essentials: the layoff-page box and its clicks) and the monthly jobs report with its comparison pages (Complete).
  const isEdo = isRegionalProgramOrg(ctx.institution.orgType)
  const recruitingView = searchParams.r === 'recruiting' && isEdo
  const jobsReportView = searchParams.r === 'partner' && isEdo
  const panelView: 'recruiting' | 'partner' | null = recruitingView ? 'recruiting' : jobsReportView ? 'partner' : null
  const partnerView = !!panelView
  const key: ReportKey = isReportKey(searchParams.r) ? searchParams.r : isEdo ? 'activity' : 'board'
  const previous = searchParams.period === 'previous'
  // The state grant report's own period (grant-config.ts), for an organization with a grant.
  const gp = typeof searchParams.gp === 'string' && /^[a-z0-9-]{1,20}$/.test(searchParams.gp) ? searchParams.gp : null
  const slug = ctx.institution.slug
  const here = `${base}/board`
  const meta = REPORTS.find((r) => r.key === key)!
  // Essentials reporting and Advanced reporting (src/lib/regions/plan-items.ts): which reports are Complete, and whether they open.
  const instRow = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const mode = completeMode({ plan: ctx.institution.plan, isDemo: ctx.institution.isDemo, orgType: ctx.institution.orgType, enabledFeatures: instRow?.enabledFeatures })
  const levelOf = (r: string): PlanItem | null => (mode === 'na' ? null : completeItemForReport(r))
  const shownItem = levelOf(panelView ?? key)
  const previewOnly = !!shownItem && !completeOpen(mode)
  const loaded = partnerView || previewOnly ? null : await loadEdoReport(ctx.institution.id, key, previous, gp).catch((e) => {
    console.error('[reports]', key, e)
    return null
  })
  // The gap line on each Essentials report: what people say about moving here against confirmed moves (a Complete report).
  const gap = mode !== 'na' && !shownItem && !partnerView && key !== 'movers'
    ? await loadGapLine(ctx.institution.id, loaded?.report.period ?? periodsFor(key, new Date(), previous).current, completeOpen(mode)).catch(() => null)
    : null
  // What shows before there is enough data (src/lib/regions/portal-thresholds.ts): a demo shows everything, with a quiet note.
  const isDemo = ctx.institution.isDemo
  const gapGate = gap ? gate(gapEnough(gap.saying), isDemo) : 'hide'
  const r0 = loaded?.report
  const grantProgram: GrantProgramReport | null = key === 'grant' && r0 ? (r0 as GrantReport).program ?? null : null
  // A demo's grant periods are still ahead, so the older grant lines and headline read 0 next to the program's sample figures
  // ("Signed up 0" above 1,054 sign-ups, 2026-12-24). With sample figures, the program section stands alone.
  const sampleProgram = !!grantProgram?.sample
  const splitGate: Gate = !r0 ? 'hide'
    : key === 'activity' ? gate(splitsEnough((r0 as ActivityReport).rows.map((x) => x.split)), isDemo)
    : key === 'board' ? gate(!!(r0 as BoardSummary).split && splitsEnough([(r0 as BoardSummary).split!]), isDemo)
    : key === 'grant' ? gate(splitsEnough(((r0 as GrantReport).split ?? []).map((x) => x.split)), isDemo)
    : 'show'
  const campaignGate: Gate = key === 'campaign' && r0 ? gate((r0 as CampaignReport).enough !== false, isDemo) : 'show'
  const moversGate: Gate = key === 'movers' && r0 ? gate(checkinsEnough((r0 as MoversReport).moves.askedCount), isDemo) : 'show'
  // The headline leads unless its figure is not ready: Monthly activity leads with the board's full figures instead.
  const headlineShown = !(key === 'activity' && splitGate === 'hide') && campaignGate !== 'hide' && moversGate !== 'hide'
  const hub = `${orgBasePath(slug, ctx.institution.orgType)}/hub`
  const planHref = `${orgBasePath(slug, ctx.institution.orgType)}/settings/package`
  const qs = (r: ReportKey, prev = false) => `${here}?r=${r}${prev ? '&period=previous' : ''}`
  const costItem = levelOf('campaign-cost')
  const costShown = !costItem || completeOpen(mode)
  const link = (r: { key: ReportKey; label: string; cadence: string }) => (
    <li key={r.key}>
      <ReportLink href={qs(r.key)} active={!partnerView && r.key === key} report={r.key} institutionId={ctx.institution.id}>
        <span className="flex flex-wrap items-center gap-1.5">{r.label}{levelOf(r.key) && mode !== 'on' && <CompleteTag />}</span>
        <span className="block text-xs font-normal text-muted-foreground">{r.cadence}</span>
      </ReportLink>
    </li>
  )
  const panelLink = (r: 'recruiting' | 'partner', label: string, cadence: string) => isEdo && (
    <li key={r}>
      <ReportLink href={`${here}?r=${r}`} active={panelView === r} report={r} institutionId={ctx.institution.id}>
        <span className="flex flex-wrap items-center gap-1.5">{label}{levelOf(r) && mode !== 'on' && <CompleteTag />}</span>
        <span className="block text-xs font-normal text-muted-foreground">{cadence}</span>
      </ReportLink>
    </li>
  )
  const PANELS = [
    { r: 'recruiting' as const, label: RECRUITING_TITLE, cadence: 'Layoff-page box · clicks by market' },
    { r: 'partner' as const, label: 'Monthly jobs report', cadence: 'Under your name · comparison pages' },
  ]
  const panels = PANELS.map((p) => panelLink(p.r, p.label, p.cadence))
  const essentialPanels = PANELS.filter((p) => !levelOf(p.r)).map((p) => panelLink(p.r, p.label, p.cadence))
  const advancedPanels = PANELS.filter((p) => !!levelOf(p.r)).map((p) => panelLink(p.r, p.label, p.cadence))
  const essentials = REPORTS.filter((r) => !levelOf(r.key))
  const advanced = REPORTS.filter((r) => !!levelOf(r.key))

  return (
    <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
      <nav aria-label="Reports" className="space-y-4 print:hidden">
        {mode === 'na' ? (
          <ul className="space-y-1">
            {REPORTS.map(link)}
            {panels}
          </ul>
        ) : (
          <>
            <div className="space-y-1">
              <h2 className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Essentials reporting</h2>
              <ul className="space-y-1">{essentials.map(link)}{essentialPanels}</ul>
            </div>
            <div className="space-y-1">
              <h2 className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Advanced reporting</h2>
              <ul className="space-y-1">{advanced.map(link)}{advancedPanels}</ul>
            </div>
          </>
        )}
        <div className="space-y-1 px-3 text-xs text-muted-foreground">
          <p>Also in Reports:</p>
          <p><Link className="underline underline-offset-2" href={`${hub}/report`}>Outcomes report</Link></p>
        </div>
      </nav>

      {previewOnly && shownItem ? (
        <article className="min-w-0">
          <CompletePreview orgId={ctx.institution.id} orgName={ctx.institution.name} item={shownItem.key} label={panelView === 'recruiting' ? RECRUITING_TITLE : panelView === 'partner' ? 'Monthly jobs report' : meta.label} line={shownItem.line} email={PLAN_CONTACT_EMAIL} planHref={planHref} />
        </article>
      ) : partnerView ? (
        <article className="min-w-0">{panelView === 'recruiting' ? <RecruitingLayoffsPanel ctx={ctx} /> : <PartnerBenefitsPanel ctx={ctx} />}</article>
      ) : (
      <article className="min-w-0 space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold">{meta.label}{shownItem && mode === 'demo' && <CompleteTag />}</h2>
            <p className="text-sm text-muted-foreground">
              {ctx.institution.name} · {loaded?.report.period.label ?? meta.cadence}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {grantProgram && <GrantPeriodLinks periods={grantProgram.periods} base={`${here}?r=grant`} institutionId={ctx.institution.id} />}
            {key !== 'movers' && !grantProgram && (
            <div role="group" aria-label="Period" className="inline-flex rounded-md border border-border">
              <Link href={qs(key)} aria-current={!previous ? 'page' : undefined} className={cn('px-3 py-1.5 text-sm', !previous ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60')}>
                {key === 'grant' ? 'This half' : key === 'board' || key === 'employer' || key === 'attraction' ? 'Latest' : 'This month'}
              </Link>
              <Link href={qs(key, true)} aria-current={previous ? 'page' : undefined} className={cn('border-l border-border px-3 py-1.5 text-sm', previous ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60')}>
                {key === 'grant' ? 'Last half' : key === 'board' || key === 'employer' || key === 'attraction' ? 'Period before' : 'Last month'}
              </Link>
            </div>
            )}
            {grantProgram && <ReportCsvLink href={`/i/${slug}/export/grant-report?gp=${grantProgram.period.key}`} report="grant-pdf" institutionId={ctx.institution.id} label="Download the draft (PDF)" />}
            {key === 'grant' && <AnnualReportLink href={`/i/${slug}/export/annual-report?year=${(loaded?.report.period.from ?? new Date()).getUTCFullYear()}`} institutionId={ctx.institution.id} year={(loaded?.report.period.from ?? new Date()).getUTCFullYear()} />}
            {key === 'activity' && (
              <>
                <ReportCsvLink href={`/i/${slug}/export/edo-report?r=activity&period=quarter`} report="activity-quarter" institutionId={ctx.institution.id} label="This quarter (CSV)" />
                <ReportCsvLink href={`/i/${slug}/export/edo-report?r=activity&period=quarter-previous`} report="activity-quarter-previous" institutionId={ctx.institution.id} label="Last quarter (CSV)" />
              </>
            )}
            <ReportCsvLink href={key === 'movers' ? `/i/${slug}/export/grant-outcomes` : `/i/${slug}/export/edo-report?r=${key}${previous ? '&period=previous' : ''}${grantProgram ? `&gp=${grantProgram.period.key}` : ''}`} report={key} institutionId={ctx.institution.id} />
            <PrintButton />
          </div>
        </header>

        {!loaded ? (
          <p role="alert" className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
            This report could not be built just now. Reload the page in a minute; if it keeps happening, email {PLAN_CONTACT_EMAIL}.
          </p>
        ) : (
          <>
            {gap && gateOpen(gapGate) && <GapLineView g={gap} mode={mode} orgId={ctx.institution.id} orgName={ctx.institution.name} demoNote={gapGate === 'demo'} />}
            {key === 'activity' && (
              <p className="text-sm text-muted-foreground">The quarterly CSV is built for your state report: every count split into movers, returners and locals, with the people from outside the region on their own column.</p>
            )}
            {key === 'attraction' ? (
              <Attraction r={loaded.report as AttractionReport} sample={'sample' in loaded ? (loaded.sample as AttractionReport | null) : null} />
            ) : headlineShown && !sampleProgram ? (
              <HeadlineCard h={loaded.report.headline} />
            ) : null}
            {key === 'activity' && <Activity r={loaded.report as ActivityReport} split={splitGate} />}
            {key === 'board' && <Board r={loaded.report as BoardSummary} split={splitGate} />}
            {key === 'grant' && grantProgram && <GrantProgramView p={grantProgram} importForm={ctx.readOnly ? null : <LeadImportForm slug={slug} />} />}
            {key === 'grant' && !sampleProgram && <Grant r={loaded.report as GrantReport} split={splitGate} />}
            {key === 'campaign' && (
              <Campaign
                r={loaded.report as CampaignReport} ctx={ctx} costShown={costShown} costTagged={!!costItem && mode === 'demo'} ready={campaignGate}
                costAsk={costItem && !costShown ? <CompleteAskLine orgId={ctx.institution.id} orgName={ctx.institution.name} item={costItem.key} label={costItem.label} email={PLAN_CONTACT_EMAIL} text="Spend and cost per sign-up for each campaign." /> : null}
              />
            )}
            {key === 'market' && <Market r={loaded.report as MarketTracker} settingsHref={`${orgBasePath(slug, ctx.institution.orgType)}/admin`} />}
            {key === 'employer' && <Employers r={loaded.report as EmployerReport} />}
            {key === 'movers' && <Movers r={loaded.report as MoversReport} ctx={ctx} ready={moversGate} />}
            <p className="text-xs text-muted-foreground">
              Counts of fewer than {REPORT_MIN_CELL} people are not shown, and no one is named, so a report can be shared with your board, funders and
              partners. Built {fmtDay(new Date())}.
            </p>
          </>
        )}
      </article>
      )}
    </div>
  )
}

/** Movers, returners and locals for each row of counts; "From outside the region" is what the state grant counts. */
export function SplitTable({ id, title, rows, demoNote = false }: { id: string; title: string; rows: { key: string; label: string; note?: string; split: OriginSplit }[]; demoNote?: boolean }) {
  const heads = ORIGINS.filter((o) => o.key !== 'unknown')
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-base font-semibold">{title}</h3>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium"><span className="sr-only">Count</span></th>
              {heads.map((o) => <th key={o.key} scope="col" className="px-3 py-2 text-right font-medium">{o.label}<span className="block text-xs font-normal text-muted-foreground">{o.note}</span></th>)}
              <th scope="col" className="px-3 py-2 text-right font-semibold">From outside the region<span className="block text-xs font-normal text-muted-foreground">Movers and returners</span></th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Total<span className="block text-xs font-normal text-muted-foreground">Incl. location not given</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-border">
                <th scope="row" className="px-3 py-2 text-left font-medium">{r.label}{r.note && <span className="block text-xs font-normal text-muted-foreground">{r.note}</span>}</th>
                {heads.map((o) => <td key={o.key} className={cn('px-3 py-2 text-right tabular-nums', r.split[o.key].value === null && 'text-muted-foreground')}>{r.split[o.key].text}</td>)}
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.split.outside.text}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.split.total.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        From what people say when they sign up: a returner said they are moving here and have lived in the region before, or came through a partner college’s Come home campaign and said they are moving back or let the college count them; a mover lives outside the region or said they are moving here; a local lives in it.
      </p>
      {demoNote && <EnoughDataNote />}
    </section>
  )
}

/**
 * Before each of movers, returners and locals has 10 people (portal-thresholds.ts), a real organization sees the totals alone: the
 * split would read "Fewer than 10" across the row.
 */
function TotalsTable({ id, title, rows }: { id: string; title: string; rows: { key: string; label: string; note?: string; split: OriginSplit }[] }) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-base font-semibold">{title}</h3>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {rows.map((r) => (
          <li key={r.key} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
            <span>
              <span className="font-medium">{r.label}</span>
              {r.note && <span className="block text-xs text-muted-foreground">{r.note}</span>}
            </span>
            <span className={cn('tabular-nums', r.split.total.value === null ? 'text-muted-foreground' : 'font-semibold')}>{r.split.total.text}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Each count splits into movers, returners and locals once each group has 10 or more people.</p>
    </section>
  )
}

/** Split or totals, as the gate says. */
function SplitOrTotals({ id, title, rows, split }: { id: string; title: string; rows: { key: string; label: string; note?: string; split: OriginSplit }[]; split: Gate }) {
  return split === 'hide' ? <TotalsTable id={id} title={title} rows={rows} /> : <SplitTable id={id} title={title} rows={rows} demoNote={split === 'demo'} />
}

/** The figures a new organization's Monthly activity leads with: always full, whatever the sign-ups (portal-thresholds.ts). */
function Glance({ g }: { g: NonNullable<ActivityReport['glance']> }) {
  const n = (v: number | null) => (v === null ? '—' : v.toLocaleString('en-US'))
  const tiles = [
    { label: 'Open jobs on your board', value: n(g.openJobs), note: g.openJobs === null ? 'Shows once your region board is set up' : 'Checked open on employers’ career sites' },
    { label: 'Employers hiring', value: n(g.employers), note: 'With at least one open job on your board' },
    { label: 'Job views', value: n(g.jobViews), note: 'Views of the jobs posted through your board this period' },
  ]
  return (
    <section aria-label="Your board" className="grid gap-3 sm:grid-cols-3">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-lg border border-border bg-card p-5">
          <p className="text-sm font-medium text-muted-foreground">{t.label}</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{t.value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t.note}</p>
        </div>
      ))}
    </section>
  )
}

/** "N people say they're moving here. Confirmed moves: …" on each Essentials report. Confirmed moves are a Complete report. */
export function GapLineView({ g, mode, orgId, orgName, demoNote = false }: { g: GapLine; mode: CompleteMode; orgId: string; orgName: string; demoNote?: boolean }) {
  const confirmed = g.confirmed?.lines.find((l) => l.key === 'movedAddress')
  const item = completeItemForReport('movers')
  return (
    <section aria-label="Moving here" className="flex flex-wrap items-baseline gap-x-6 gap-y-1 rounded-lg border border-border bg-card px-4 py-3 text-sm">
      <p><span className="font-semibold tabular-nums">{g.saying.text}</span> {g.saying.value === 1 ? 'person says' : 'people say'} they’re moving here.</p>
      {mode === 'off' ? (
        item && <CompleteAskLine orgId={orgId} orgName={orgName} item={item.key} label={item.label} text="Confirmed moves: with Complete." email={PLAN_CONTACT_EMAIL} />
      ) : (
        <p className="flex flex-wrap items-center gap-2">
          {confirmed ? <>Confirmed moves: <span className="font-semibold tabular-nums">{confirmed.text}</span></> : <span className="text-muted-foreground">Confirmed moves: {FIRST_CHECKINS_LINE.toLowerCase()}</span>}
          {mode === 'demo' && <CompleteTag />}
        </p>
      )}
      {demoNote && <EnoughDataNote className="basis-full" />}
    </section>
  )
}

export function Activity({ r, split = 'show' }: { r: ActivityReport; split?: Gate }) {
  return (
    <>
      {split === 'hide' && r.glance && <Glance g={r.glance} />}
      <SplitOrTotals id="act-split" title="Sign-ups, applications and hires" rows={r.rows} split={split} />
      <p className="text-xs text-muted-foreground">Applications sent this period: <span className="font-medium text-foreground">{r.applications.text}</span> (a person can send several).</p>
      {r.program && (
        <section aria-labelledby="act-grant" className="space-y-3">
          <h3 id="act-grant" className="text-base font-semibold">{r.program.name}: this month{r.program.sample ? ' (sample figures)' : ''}</h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {[...r.program.applications, { key: 'leads', label: 'Qualified leads', cell: r.program.leads.total, note: 'Live outside the state, in a target job or audience, gave an email and permission to follow up. Each person once.' }].map((l) => (
              <li key={l.key} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
                <span><span className="font-medium">{l.label}</span><span className="block text-xs text-muted-foreground">{l.note}</span></span>
                <span className={cn('tabular-nums', l.cell.value === null ? 'text-muted-foreground' : 'font-semibold')}>{l.cell.text}</span>
              </li>
            ))}
          </ul>
          <CountyTableView id="act-counties" t={r.program.counties} />
        </section>
      )}
      <section aria-labelledby="act-sources" className="space-y-2">
        <h3 id="act-sources" className="text-base font-semibold">Visitors and where they came from</h3>
        <Table
          head={['Source', 'Visits', 'Sign-ups']}
          rows={[
            ...r.sources.map((x) => [x.label, x.visits === null ? '—' : x.visits.toLocaleString('en-US'), x.signups.text]),
            ...(r.suggested ? [['Suggested on NextChapter (opened · asked for help moving)', r.suggested.opened.text, r.suggested.asked.text]] : []),
          ]}
        />
        <p className="text-xs text-muted-foreground">
          Visits count clicks on your campaign links (collected from {fmtDay(new Date(r.trackingFrom))}). “Your job board and everything else” is sign-ups that did not come through a link.
          {r.boardViews !== null && ` Jobs posted through your board this period were viewed ${r.boardViews.toLocaleString('en-US')} ${r.boardViews === 1 ? 'time' : 'times'}.`}
        </p>
      </section>
      {r.boardVisitors && (
        <section aria-labelledby="act-board-visitors" className="space-y-2">
          <h3 id="act-board-visitors" className="text-base font-semibold">Board visitors: {r.boardVisitors.total.toLocaleString('en-US')}</h3>
          {r.boardVisitors.rows.length ? (
            <Table head={['Where they came from', 'Visitors']} rows={r.boardVisitors.rows.map((x) => [x.label, x.visits.toLocaleString('en-US')])} />
          ) : (
            <p className="text-sm text-muted-foreground">No visitors counted in this period yet.</p>
          )}
          <p className="text-xs text-muted-foreground">
            People who opened your job board (on our site, on your partners’ sites and on your own address), one per browser session, collected from {fmtDay(new Date(r.boardVisitors.from))}. A campaign link or a tagged link counts first; otherwise the site that sent them. {BOARD_VISITORS_NOTE}
          </p>
        </section>
      )}
    </>
  )
}

function HeadlineCard({ h }: { h: Headline }) {
  return (
    <section aria-label="Headline" className="rounded-lg border border-border bg-card p-5">
      <p className="text-sm font-medium text-muted-foreground">{h.label}</p>
      <p className="mt-1 text-4xl font-semibold tabular-nums">{h.value}</p>
      <p className="mt-2 max-w-3xl text-sm">
        <span className="font-medium">Why it moved: </span>
        {h.why}
      </p>
    </section>
  )
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50">
          <tr>{head.map((h, i) => <th key={h} scope="col" className={cn('px-3 py-2 font-medium', i ? 'text-right' : 'text-left')}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              {r.map((c, j) => <td key={j} className={cn('px-3 py-2', j ? 'text-right tabular-nums' : 'font-medium')}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Board({ r, split = 'show' }: { r: BoardSummary; split?: Gate }) {
  const max = Math.max(1, ...r.chart.map((c) => c.value ?? 0))
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        {r.numbers.map((n) => (
          <div key={n.label} className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">{n.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{n.text}</p>
            <p className="mt-1 text-xs text-muted-foreground">{n.note}</p>
          </div>
        ))}
      </div>
      {r.split && gateOpen(split) && <SplitTable id="board-split" title="Signed up, by where they come from" rows={[{ key: 'signed_up', label: 'Signed up', split: r.split }]} demoNote={split === 'demo'} />}
      <section aria-labelledby="board-chart" className="space-y-2">
        <h3 id="board-chart" className="text-base font-semibold">Sign-ups by month</h3>
        <div className="flex h-40 items-end gap-2" role="img" aria-label={`Sign-ups by month: ${r.chart.map((c) => `${c.month} ${c.value ?? `fewer than ${REPORT_MIN_CELL}`}`).join(', ')}`}>
          {r.chart.map((c, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-xs tabular-nums text-muted-foreground">{c.value ?? `<${REPORT_MIN_CELL}`}</span>
              <div
                className={cn('w-full rounded-t', c.value === null ? 'border border-dashed border-muted-foreground/50' : 'bg-foreground/70')}
                style={{ height: `${Math.max(4, ((c.value ?? 0) / max) * 120)}px` }}
              />
              <span className="text-xs text-muted-foreground">{c.month}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">A dashed bar is a month with fewer than {REPORT_MIN_CELL} sign-ups.</p>
      </section>
    </>
  )
}

function Grant({ r, split = 'show' }: { r: GrantReport; split?: Gate }) {
  return (
    <>
      <section aria-labelledby="grant-totals" className="space-y-2">
        <h3 id="grant-totals" className="text-base font-semibold">What the grant asks for</h3>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {r.lines.map((l) => (
            <li key={l.key} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
              <span>
                <span className="font-medium">{l.label}</span>
                {l.note && <span className="block text-xs text-muted-foreground">{l.note}</span>}
              </span>
              <span className={cn('tabular-nums', l.cell ? 'font-semibold' : 'text-muted-foreground')}>{l.text}</span>
            </li>
          ))}
        </ul>
      </section>
      {r.split && gateOpen(split) && <SplitTable id="grant-split" title="Movers, returners and locals" rows={r.split} demoNote={split === 'demo'} />}
      {r.moves && <MoveLevels m={r.moves} id="grant-moves" title="Moves and hires, by level" />}
      <section aria-labelledby="grant-markets" className="space-y-2">
        <h3 id="grant-markets" className="text-base font-semibold">Reach by market</h3>
        <Table head={['Market', 'Reached', 'Signed up']} rows={r.byMarket.map((m) => [m.name, m.reached.text, m.signedUp.text])} />
        <p className="text-xs text-muted-foreground">A market is where a person says they live. Add markets to track in Admin.</p>
      </section>
    </>
  )
}

async function Campaign({ r, ctx, costShown = true, costTagged = false, costAsk = null, ready = 'show' }: { r: CampaignReport; ctx: WorkspaceContext; costShown?: boolean; costTagged?: boolean; costAsk?: ReactNode; ready?: Gate }) {
  const slug = ctx.institution.slug
  const inst = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const links = readCampaignLinks(inst?.enabledFeatures)
  const spend = readCampaignSpend(inst?.enabledFeatures, monthKey(r.period))
  const metros = (await getMetroStats())?.metros ?? []
  const options = [...metros].sort((a, b) => b.population - a.population).slice(0, 150).map((m) => ({ cbsa: m.cbsa, name: m.name })).sort((a, b) => a.name.localeCompare(b.name))
  const before = r.period.from.getTime() < new Date(r.trackingFrom).getTime()
  const home = await homeMetro(inst?.enabledFeatures)
  const eventOf = new Map(links.filter((l) => l.event).map((l) => [l.key, eventPath(slug, l.key)]))
  // Before the busiest link has 10 visits (portal-thresholds.ts) a real organization sees how to start, not a table of small counts.
  if (ready === 'hide') {
    return (
      <FirstCampaignLink costShown={costShown} links={links.filter((l) => !l.partnerId).map((l) => l.label)}>
        {!ctx.readOnly && <AddCampaignLinkForm slug={slug} markets={options} homeCity={home?.city ?? null} />}
      </FirstCampaignLink>
    )
  }
  return (
    <>
      {ready === 'demo' && <EnoughDataNote />}
      <section aria-labelledby="camp-links" className="space-y-2">
        <h3 id="camp-links" className="text-base font-semibold">By link</h3>
        {before && <p className="text-sm text-muted-foreground">Collected from {fmtDay(new Date(r.trackingFrom))}: visits and sign-ups before then were not counted.</p>}
        {r.rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
            No campaign links yet. Add one below, put it in an ad or a post, and every visit and sign-up through it is counted here.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  {['Link', 'Market', 'Visits', 'Sign-ups'].map((h, i) => <th key={i} scope="col" className={cn('px-3 py-2 font-medium', i > 1 ? 'text-right' : 'text-left')}>{h}</th>)}
                  {costShown && ['Spend', 'Cost per sign-up'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-right font-medium">{h}{costTagged && <CompleteTag className="ml-1.5" />}</th>)}
                  <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {r.rows.map((x) => (
                  <tr key={x.key} className="border-t border-border">
                    <td className="px-3 py-2 font-medium">
                      {x.label}
                      <LiveMark since={x.liveSince ?? null} />
                    </td>
                    <td className="px-3 py-2">{x.market}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.visits.toLocaleString('en-US')}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.signups.text}</td>
                    {costShown && <td className="px-3 py-2 text-right tabular-nums">{usd(x.spend)}</td>}
                    {costShown && <td className="px-3 py-2 text-right tabular-nums">{x.costPerSignup === null ? '—' : usd(x.costPerSignup)}</td>}
                    <td className="px-3 py-2">
                      {!ctx.readOnly && <CampaignLinkActions slug={slug} linkKey={x.key} label={x.label} url={`https://launchyournextchapter.com/i/${slug}/c/${x.key}`} eventHref={eventOf.has(x.key) ? `https://launchyournextchapter.com${eventOf.get(x.key)}` : null} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {costShown ? <p className="text-xs text-muted-foreground">Cost per sign-up shows once a link has {REPORT_MIN_CELL} or more sign-ups in the month.</p> : costAsk}
      </section>
      {r.alumni.rows.length > 0 && (
        <section aria-labelledby="camp-alumni" className="space-y-2">
          <h3 id="camp-alumni" className="text-base font-semibold">Alumni campaigns</h3>
          <p className="text-sm text-muted-foreground">
            Each partner college’s “Come home” link and invitations, for its alumni who live outside the region. Kept out of the headline and the links above. {r.alumni.signups.text} signed up, {r.alumni.visits.toLocaleString('en-US')} visits.
          </p>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>{['College campaign', 'Visits', 'Sign-ups'].map((h, i) => <th key={h} scope="col" className={cn('px-3 py-2 font-medium', i > 0 ? 'text-right' : 'text-left')}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {r.alumni.rows.map((x) => (
                  <tr key={x.key} className="border-t border-border">
                    <td className="px-3 py-2 font-medium">
                      {x.label}
                      <LiveMark since={x.liveSince ?? null} />
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.visits.toLocaleString('en-US')}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.signups.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {r.suggested && (() => {
        const region = regionForOrg(inst?.enabledFeatures)
        return <SuggestedSectionView {...r.suggested} orgName={ctx.institution.name} town={region ? region.name.replace(/^Greater /, '') : null} regionName={region?.name ?? null} />
      })()}
      {!ctx.readOnly && (
        <section aria-labelledby="camp-edit" className="space-y-4 print:hidden">
          <h3 id="camp-edit" className="sr-only">Manage campaign links</h3>
          {costShown && links.length > 0 && (
            <details className="rounded-lg border border-border bg-card p-4">
              <summary className="cursor-pointer text-sm font-medium">Enter spend for {r.period.label}</summary>
              <div className="pt-3"><CampaignSpendForm slug={slug} month={monthKey(r.period)} monthLabel={r.period.label} links={links.filter((l) => !l.partnerId).map((l) => ({ key: l.key, label: l.label, spend: spend[l.key] ?? null }))} /></div>
            </details>
          )}
          <details className="rounded-lg border border-border bg-card p-4" open={links.length === 0}>
            <summary className="cursor-pointer text-sm font-medium">Add a campaign link</summary>
            <div className="pt-3"><AddCampaignLinkForm slug={slug} markets={options} homeCity={home?.city ?? null} /></div>
          </details>
        </section>
      )}
    </>
  )
}

/** The Campaign report before the busiest link has 10 visits: how to start, with the add-link form as the one action. */
export function FirstCampaignLink({ costShown, links, children }: { costShown: boolean; links: string[]; children?: ReactNode }) {
  return (
    <section aria-labelledby="camp-first" className="space-y-4">
      <div className="space-y-2 rounded-lg border border-dashed border-border p-6">
        <h3 id="camp-first" className="text-base font-semibold">Create your first campaign link</h3>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Make a link for an ad, a post or an event, and every visit and sign-up through it is counted. Visits, sign-ups{costShown ? ' and cost per sign-up' : ''} for each link show here once a link has 10 visits.
        </p>
        {links.length > 0 && <p className="text-sm text-muted-foreground">Your links so far: {links.join(', ')}.</p>}
      </div>
      {children && <div className="rounded-lg border border-border bg-card p-4 print:hidden">{children}</div>}
    </section>
  )
}

function Market({ r, settingsHref }: { r: MarketTracker; settingsHref: string }) {
  return (
    <section aria-labelledby="mkt-table" className="space-y-2">
      <h3 id="mkt-table" className="text-base font-semibold">Your region and the markets you track</h3>
      {r.rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
          Set your region and the markets to track in <Link className="underline underline-offset-2" href={settingsHref}>Admin</Link>, and their figures show here each month.
        </p>
      ) : (
        <Table
          head={['Metro', 'Open jobs', 'Per 1,000 workers', 'Layoffs per 1,000', 'AI exposure of open jobs', 'Median white-collar pay', 'Job growth 2022-25']}
          rows={r.rows.map((x) => [`${x.name}${x.own ? ' (your region)' : ''}`, x.openings.toLocaleString('en-US'), num(x.openingsPer1k), num(x.layoffsPer1k, 2), pct(x.aiOpeningExposure, 1), usd(x.payMed), x.wcGrowth === null ? '—' : `${x.wcGrowth > 0 ? '+' : ''}${(x.wcGrowth * 100).toFixed(1)}%`])}
        />
      )}
      <p className="text-xs text-muted-foreground">
        White-collar jobs, whole metro areas. Openings and AI exposure from NextChapter&apos;s job board; pay is the median wage of the metro&apos;s white-collar occupations (BLS OEWS); layoffs from WARN notices; growth from QCEW. Metro figures {r.edition ? `from the ${r.edition} scan` : 'from the latest monthly scan'}, so open jobs here can differ a little from the live counts on the job board and in AI and your workforce, which move each day.
        {r.layoffs.notices > 0 && ` ${r.layoffs.notices} layoff ${r.layoffs.notices === 1 ? 'notice' : 'notices'} filed in your region this month.`}
      </p>
      {r.history && <div className="pt-4"><BoardWageHistory history={r.history} areaName="your region" heading="h3" missing={r.history.missing} /></div>}
      {r.ai && <div className="pt-4"><AiWorkforceSection data={r.ai} heading="h3" headline={false} /></div>}
    </section>
  )
}

function Attraction({ r, sample }: { r: AttractionReport; sample: AttractionReport | null }) {
  const shown = r.empty && sample ? sample : r
  return (
    <>
      <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
        Private to your staff. Never on a public page or in a shared report. Counts under {REPORT_MIN_CELL} are withheld and no one is named; people who live in your region are not in it.
      </p>
      {r.empty && (
        <section aria-labelledby="att-empty" className="space-y-2 rounded-lg border border-dashed border-border p-5">
          <h3 id="att-empty" className="text-base font-semibold">What you&apos;ll see after month 1</h3>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Once {REPORT_MIN_CELL} or more people from outside your region sign up, this page shows where they come from, how many plan to move and when, the households
            moving with them, and how the skills they bring line up with what your region&apos;s open jobs ask for. Share your campaign links (Campaign report) to start.
            {sample ? ' Below is a sample built from made-up people so you can see the layout.' : ''}
          </p>
        </section>
      )}
      {shown === sample && sample && (
        <p className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">Sample: made-up people, not your data</p>
      )}
      <HeadlineCard h={shown.headline} />
      <section aria-labelledby="att-markets" className="space-y-2">
        <h3 id="att-markets" className="text-base font-semibold">By source market</h3>
        <Table
          head={['Coming from', 'Signed up', 'Plan to move', 'Within 6 months', 'Households', 'People in them']}
          rows={shown.byMarket.map((m) => [m.name, m.signups.text, m.planning.text, shown.intentCollected ? m.soon.text : 'Not collected yet', shown.intentCollected ? m.households.text : 'Not collected yet', shown.intentCollected ? m.people.text : '—'])}
        />
        {!shown.intentCollected && <p className="text-xs text-muted-foreground">When and household size come from the move-plans question on the profile; they show here once people answer it. Plan to move counts people open to relocating until then.</p>}
      </section>
      {shown.moves && <MoveLevels m={shown.moves} id="att-moves" title="Moves and hires so far" />}
      <section aria-labelledby="att-skills" className="space-y-2">
        <h3 id="att-skills" className="text-base font-semibold">What they bring against what your region asks for</h3>
        {shown.skills.length === 0 ? (
          <p className="text-sm text-muted-foreground">Shows once {REPORT_MIN_CELL} incoming people have a résumé on file{shown.empty ? '' : ' and your region is set in Admin'}.</p>
        ) : (
          <Table
            head={['Skill', 'Share of your open jobs asking', 'Incoming people with it', 'Gap']}
            rows={shown.skills.map((x) => [x.skill, pct(x.demandShare), x.incomingShare === null ? x.incoming.text : `${x.incoming.text} (${pct(x.incomingShare)})`, x.gap === null ? '—' : `${Math.round(Math.abs(x.gap) * 100)} pts ${x.gap > 0 ? 'short' : 'ahead'}`])}
          />
        )}
        {shown.fields.length > 0 && <p className="text-xs text-muted-foreground">Fields they work in: {shown.fields.map((f) => `${f.field} (${f.cell.text})`).join(', ')}.</p>}
      </section>
    </>
  )
}

function Employers({ r }: { r: EmployerReport }) {
  return (
    <section aria-labelledby="emp-table" className="space-y-2">
      <h3 id="emp-table" className="text-base font-semibold">By member employer</h3>
      {r.rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">No member employers yet. Add them in Employers › Members.</p>
      ) : (
        <Table
          head={['Employer', 'Applicants', 'Relocating applicants', 'Share relocating']}
          rows={r.rows.map((x) => [x.connected ? x.name : `${x.name} (no hiring login)`, x.connected ? x.applicants.text : '—', x.connected ? x.relocating.text : '—', pct(x.relocatingShare)])}
        />
      )}
      <p className="text-xs text-muted-foreground">Your own people who applied through NextChapter. Relocating means they live outside your metro.</p>
      {r.noticed && (
        <>
          <h3 id="emp-noticed" className="pt-4 text-base font-semibold">Applications seen by employers</h3>
          <Table head={['Profiles shared with member employers', 'Opened by the employer']} rows={[[r.noticed.flagged.text, r.noticed.seen.text]]} />
          <p className="text-xs text-muted-foreground">{NOTICED_NOTE} Counts only; under 10 is shown as fewer than 10.</p>
        </>
      )}
      {r.movers && r.movers.length > 0 && (
        <>
          <h3 id="emp-movers" className="pt-4 text-base font-semibold">Relocators who looked at each employer’s jobs</h3>
          <Table
            head={['Employer', 'Relocators', 'Opened a job', 'Saved a job', 'Applied', 'Moving from']}
            rows={r.movers.map((m) => [m.name, m.people.text, m.opened.text, m.saved.text, m.applied.text, m.markets.length ? m.markets.map((x) => `${x.name} (${x.cell.text})`).join(', ') : '—'])}
          />
          <p className="text-xs text-muted-foreground">
            Your people who plan or consider a move here and live outside your region. Counts only. Each employer gets its own row as a monthly report you review and send, from Employers › Members.
          </p>
        </>
      )}
    </section>
  )
}

/** The move and hire levels, one line each, never blended: recruited households first, then each level it is built from. */
export function MoveLevels({ m, id, title }: { m: MoveSection; id: string; title: string }) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-base font-semibold">{title}</h3>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {m.lines.map((l) => (
          <li key={l.key} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
            <span>
              <span className="font-medium">{l.label}</span>
              <span className="block text-xs text-muted-foreground">{l.note}</span>
            </span>
            <span className={cn('tabular-nums', l.value === null ? 'text-muted-foreground' : 'font-semibold')}>{l.text}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        From check-ins 30, 90 and 180 days after sign-up with people who lived outside the region and planned to move ({m.asked} asked). A move is address-confirmed when the new ZIP code and county are in the region.
      </p>
    </section>
  )
}

const STAGE_TONE: Record<MoverStage, string> = {
  confirmed: 'bg-emerald-100 text-emerald-900', hired: 'bg-emerald-50 text-emerald-900', moved: 'bg-sky-100 text-sky-900', checked_in: 'bg-muted text-foreground',
  waiting: 'bg-muted text-muted-foreground', asked: 'bg-muted text-muted-foreground', stopped: 'bg-muted text-muted-foreground', not_moving: 'bg-muted text-muted-foreground',
}

/** Movers (staff only): who to follow up, by name, with the levels above. Outside staff see the levels only. */
async function Movers({ r, ctx, ready = 'show' }: { r: MoversReport; ctx: WorkspaceContext; ready?: Gate }) {
  const staff = isMoverStaff(ctx)
  const inst = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const settings = moveSettingsFrom(inst?.enabledFeatures, ctx.institution.orgType)
  const list = staff ? await loadMovers(ctx.institution.id).catch(() => ({ available: false, people: [] })) : null
  const slug = ctx.institution.slug
  return (
    <>
      {ready === 'hide' ? <FirstCheckinsLine /> : <MoveLevels m={r.moves} id="mv-levels" title="Moves and hires, by level" />}
      {ready === 'demo' && <EnoughDataNote />}
      {!staff ? (
        <p className="rounded-md bg-muted/60 px-3 py-2 text-sm text-muted-foreground">The list of people is shown to your organization&apos;s staff only. Counts under {REPORT_MIN_CELL} are withheld.</p>
      ) : (
        <section aria-labelledby="mv-people" className="space-y-3">
          <h3 id="mv-people" className="text-base font-semibold">People to follow up</h3>
          <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">Private to your staff. Names never leave this page: the reports and the CSV carry counts only.</p>
          {!list?.available ? (
            <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">Check-ins start once this feature is switched on for your organization. Nothing to follow up yet.</p>
          ) : list.people.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">
              No one yet. People who sign up from outside the region and say they plan to move get their first check-in 30 days after they sign up.
            </p>
          ) : (
            <MoversTable people={list.people} slug={slug} institutionId={ctx.institution.id} readOnly={ctx.readOnly} />
          )}
        </section>
      )}
      {staff && (
        <details className="rounded-lg border border-border p-4 print:hidden">
          <summary className="cursor-pointer text-sm font-medium">Check-in settings</summary>
          <div className="pt-3"><MoverSettingsForm slug={slug} on={settings.on} recruited={settings.recruited} readOnly={ctx.readOnly} /></div>
        </details>
      )}
    </>
  )
}

/** The staff list of movers: names, where each stands, and the employer check. Staff only. */
export function MoversTable({ people, slug, institutionId, readOnly }: { people: MoverListItem[]; slug: string; institutionId: string; readOnly: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr><th className="px-3 py-2 font-medium">Person</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Move</th><th className="px-3 py-2 font-medium">Job</th><th className="px-3 py-2 font-medium">Employer check</th></tr>
        </thead>
        <tbody className="divide-y divide-border">
          {people.map((p) => (
            <tr key={p.memberId} className="align-top">
              <td className="px-3 py-2"><span className="font-medium">{p.name}</span><span className="block text-xs text-muted-foreground">{p.email}</span></td>
              <td className="px-3 py-2">
                <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium', STAGE_TONE[p.status.stage])}>{STAGE_LABELS[p.status.stage]}</span>
                <span className="block text-xs text-muted-foreground">
                  {p.status.answeredAt ? `Answered ${fmtDay(p.status.answeredAt)}` : p.status.lastSentAt ? `Asked ${fmtDay(p.status.lastSentAt)}` : p.status.nextDueAt ? `First check-in ${fmtDay(p.status.nextDueAt)}` : ''}
                </span>
              </td>
              <td className="px-3 py-2 text-xs">{p.status.moved === 'yes' ? (p.status.addressConfirmed ? 'Moved · address confirmed' : 'Moved · no address yet') : p.status.moved === 'not_yet' ? 'Not yet' : p.status.moved === 'not_moving' ? 'Not moving' : '—'}</td>
              <td className="px-3 py-2 text-xs">
                {p.status.job === 'region' ? 'In the region' : p.status.job === 'elsewhere' ? 'Elsewhere' : p.status.job === 'not_yet' ? 'Not yet' : '—'}
                {p.status.employer && <span className="block text-muted-foreground">{p.status.employer}{monthLabel(p.status.startMonth) ? ` · ${monthLabel(p.status.startMonth)}` : ''}</span>}
              </td>
              <td className="px-3 py-2 text-xs">
                {p.status.employerStatus === 'YES' ? 'Confirmed' : p.status.employerStatus === 'NO' ? 'Employer said no' : p.status.employerStatus === 'NOT_SURE' ? 'Employer not sure' : p.status.job === 'region' ? (
                  <>
                    {p.status.employerStatus === 'REQUESTED' && <span className="mb-1 block text-muted-foreground">Asked by email, waiting for the employer</span>}
                    <AskEmployerButton slug={slug} memberId={p.memberId} institutionId={institutionId} block={p.askBlock} readOnly={readOnly} sent={p.status.employerStatus === 'REQUESTED'} />
                  </>
                ) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** "Live since Dec 3": the link's first counted visit. Before anyone clicked, "Not live yet": the link is not in an ad or post yet, or no one opened it. */
function LiveMark({ since }: { since: string | null }) {
  return (
    <span className={cn('mt-0.5 block text-xs font-normal', since ? 'text-emerald-700' : 'text-muted-foreground')}>
      {since ? `Live since ${fmtDay(new Date(since))}` : 'Not live yet: no visits'}
    </span>
  )
}
