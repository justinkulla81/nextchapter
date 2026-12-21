// Workforce Hub › Reports (owner, 2026-12-21): one place for an economic development organization's reports. A list of
// reports on the left, one report at a time on the right, each opening with one headline number and why it moved, then at
// most two sections. Every report downloads as CSV and prints on one page. Counts of people under 10 never show
// (src/lib/privacy/reporting.ts); no person is named. A college keeps its own board report (AdminBoard).

import { BoardWageHistory } from '@/components/seo/BoardWageHistory'
import { AiWorkforceSection } from '@/components/workforce/AiWorkforceSection'
import Link from 'next/link'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { orgBasePath, orgKindOf } from '@/lib/higher-ed/workspaces'
import { prisma } from '@/lib/prisma'
import { cn } from '@/lib/utils'
import { REPORT_MIN_CELL } from '@/lib/privacy/reporting'
import { PLAN_CONTACT_EMAIL } from '@/lib/plans/entitlements'
import { getMetroStats } from '@/lib/workforce/peer-compare-data'
import {
  REPORTS, fmtDay, isReportKey, monthKey, readCampaignLinks, readCampaignSpend,
  NOTICED_NOTE, type BoardSummary, type CampaignReport, type EmployerReport, type GrantReport, type Headline, type MarketTracker, type MoveSection, type MoversReport, type ReportKey,
} from '@/lib/workforce/edo-reports'
import { STAGE_LABELS, monthLabel, moveSettingsFrom, type MoverStage } from '@/lib/workforce/move-verification'
import { loadMovers, type MoverListItem } from '@/lib/workforce/move-verification-data'
import { isMoverStaff } from '@/lib/workforce/move-staff'
import { AskEmployerButton, MoverSettingsForm } from '@/components/workforce/MoverControls'
import { loadEdoReport } from '@/lib/workforce/edo-reports-data'
import type { AttractionReport } from '@/lib/workforce/edo-attraction'
import { AdminBoard } from './screens-lifecycle'
import { PrintButton } from './PrintButton'
import { homeMetro } from '@/lib/places/home-metro'
import { eventPath } from '@/lib/campaigns/campaign-links'
import { PartnerBenefitsPanel } from '@/components/partners/PartnerBenefitsPanel'
import { SuggestedSectionView } from '@/components/relocate/SuggestedPromptPreview'
import { regionForOrg } from '@/lib/regions/region-org'
import { AddCampaignLinkForm, AnnualReportLink, CampaignLinkActions, CampaignSpendForm, ReportCsvLink, ReportLink } from './ReportForms'

type Props = { ctx: WorkspaceContext; searchParams: { r?: string; period?: string }; base: string }

const usd = (n: number | null) => (n === null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }))
const pct = (x: number | null, d = 0) => (x === null ? '—' : `${(x * 100).toFixed(d)}%`)
const num = (x: number | null, d = 1) => (x === null ? '—' : x.toFixed(d))

export async function WfReports(props: Props) {
  const { ctx, searchParams, base } = props
  if (orgKindOf(ctx.institution.orgType) !== 'workforce') return <AdminBoard ctx={ctx} base={base} />
  // Partner benefits (economic development organizations): its own panel, not one of the CSV reports.
  const partnerView = searchParams.r === 'partner' && ctx.institution.orgType === 'ECONOMIC_DEVELOPMENT'
  const key: ReportKey = isReportKey(searchParams.r) ? searchParams.r : 'board'
  const previous = searchParams.period === 'previous'
  const slug = ctx.institution.slug
  const here = `${base}/board`
  const meta = REPORTS.find((r) => r.key === key)!
  const loaded = partnerView ? null : await loadEdoReport(ctx.institution.id, key, previous).catch((e) => {
    console.error('[reports]', key, e)
    return null
  })
  const hub = `${orgBasePath(slug, ctx.institution.orgType)}/hub`
  const qs = (r: ReportKey, prev = false) => `${here}?r=${r}${prev ? '&period=previous' : ''}`

  return (
    <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
      <nav aria-label="Reports" className="space-y-4 print:hidden">
        <ul className="space-y-1">
          {REPORTS.map((r) => (
            <li key={r.key}>
              <ReportLink href={qs(r.key)} active={!partnerView && r.key === key} report={r.key} institutionId={ctx.institution.id}>
                {r.label}
                <span className="block text-xs font-normal text-muted-foreground">{r.cadence}</span>
              </ReportLink>
            </li>
          ))}
          {ctx.institution.orgType === 'ECONOMIC_DEVELOPMENT' && (
            <li>
              <ReportLink href={`${here}?r=partner`} active={partnerView} report="partner" institutionId={ctx.institution.id}>
                Partner benefits
                <span className="block text-xs font-normal text-muted-foreground">Monthly report · hiring box · comparisons</span>
              </ReportLink>
            </li>
          )}
        </ul>
        <div className="space-y-1 px-3 text-xs text-muted-foreground">
          <p>Also in Talent Hub:</p>
          <p><Link className="underline underline-offset-2" href={`${hub}/report`}>Layoff response outcomes</Link> · <Link className="underline underline-offset-2" href={`${hub}/local`}>Kept in region</Link></p>
        </div>
      </nav>

      {partnerView ? (
        <article className="min-w-0"><PartnerBenefitsPanel ctx={ctx} /></article>
      ) : (
      <article className="min-w-0 space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{meta.label}</h2>
            <p className="text-sm text-muted-foreground">
              {ctx.institution.name} · {loaded?.report.period.label ?? meta.cadence}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {key !== 'movers' && (
            <div role="group" aria-label="Period" className="inline-flex rounded-md border border-border">
              <Link href={qs(key)} aria-current={!previous ? 'page' : undefined} className={cn('px-3 py-1.5 text-sm', !previous ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60')}>
                {key === 'grant' ? 'This half' : key === 'board' || key === 'employer' ? 'Latest' : 'This month'}
              </Link>
              <Link href={qs(key, true)} aria-current={previous ? 'page' : undefined} className={cn('border-l border-border px-3 py-1.5 text-sm', previous ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60')}>
                {key === 'grant' ? 'Last half' : key === 'board' || key === 'employer' ? 'Period before' : 'Last month'}
              </Link>
            </div>
            )}
            {key === 'grant' && <AnnualReportLink href={`/i/${slug}/export/annual-report?year=${(loaded?.report.period.from ?? new Date()).getUTCFullYear()}`} institutionId={ctx.institution.id} year={(loaded?.report.period.from ?? new Date()).getUTCFullYear()} />}
            <ReportCsvLink href={key === 'movers' ? `/i/${slug}/export/grant-outcomes` : `/i/${slug}/export/edo-report?r=${key}${previous ? '&period=previous' : ''}`} report={key} institutionId={ctx.institution.id} />
            <PrintButton />
          </div>
        </header>

        {!loaded ? (
          <p role="alert" className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
            This report could not be built just now. Reload the page in a minute; if it keeps happening, email {PLAN_CONTACT_EMAIL}.
          </p>
        ) : (
          <>
            {key === 'attraction' ? (
              <Attraction r={loaded.report as AttractionReport} sample={'sample' in loaded ? (loaded.sample as AttractionReport | null) : null} />
            ) : (
              <HeadlineCard h={loaded.report.headline} />
            )}
            {key === 'board' && <Board r={loaded.report as BoardSummary} />}
            {key === 'grant' && <Grant r={loaded.report as GrantReport} />}
            {key === 'campaign' && <Campaign r={loaded.report as CampaignReport} ctx={ctx} />}
            {key === 'market' && <Market r={loaded.report as MarketTracker} settingsHref={`${orgBasePath(slug, ctx.institution.orgType)}/admin`} />}
            {key === 'employer' && <Employers r={loaded.report as EmployerReport} />}
            {key === 'movers' && <Movers r={loaded.report as MoversReport} ctx={ctx} />}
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

function Board({ r }: { r: BoardSummary }) {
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

function Grant({ r }: { r: GrantReport }) {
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
      {r.moves && <MoveLevels m={r.moves} id="grant-moves" title="Moves and hires, by level" />}
      <section aria-labelledby="grant-markets" className="space-y-2">
        <h3 id="grant-markets" className="text-base font-semibold">Reach by market</h3>
        <Table head={['Market', 'Reached', 'Signed up']} rows={r.byMarket.map((m) => [m.name, m.reached.text, m.signedUp.text])} />
        <p className="text-xs text-muted-foreground">A market is where a person says they live. Add markets to track in Admin.</p>
      </section>
    </>
  )
}

async function Campaign({ r, ctx }: { r: CampaignReport; ctx: WorkspaceContext }) {
  const slug = ctx.institution.slug
  const inst = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const links = readCampaignLinks(inst?.enabledFeatures)
  const spend = readCampaignSpend(inst?.enabledFeatures, monthKey(r.period))
  const metros = (await getMetroStats())?.metros ?? []
  const options = [...metros].sort((a, b) => b.population - a.population).slice(0, 150).map((m) => ({ cbsa: m.cbsa, name: m.name })).sort((a, b) => a.name.localeCompare(b.name))
  const before = r.period.from.getTime() < new Date(r.trackingFrom).getTime()
  const home = await homeMetro(inst?.enabledFeatures)
  const eventOf = new Map(links.filter((l) => l.event).map((l) => [l.key, eventPath(slug, l.key)]))
  return (
    <>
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
                <tr>{['Link', 'Market', 'Visits', 'Sign-ups', 'Spend', 'Cost per sign-up', ''].map((h, i) => <th key={i} scope="col" className={cn('px-3 py-2 font-medium', i > 1 && i < 6 ? 'text-right' : 'text-left')}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {r.rows.map((x) => (
                  <tr key={x.key} className="border-t border-border">
                    <td className="px-3 py-2 font-medium">{x.label}</td>
                    <td className="px-3 py-2">{x.market}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.visits.toLocaleString('en-US')}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.signups.text}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{usd(x.spend)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{x.costPerSignup === null ? '—' : usd(x.costPerSignup)}</td>
                    <td className="px-3 py-2">
                      {!ctx.readOnly && <CampaignLinkActions slug={slug} linkKey={x.key} label={x.label} url={`https://launchyournextchapter.com/i/${slug}/c/${x.key}`} eventHref={eventOf.has(x.key) ? `https://launchyournextchapter.com${eventOf.get(x.key)}` : null} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Cost per sign-up shows once a link has {REPORT_MIN_CELL} or more sign-ups in the month.</p>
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
                    <td className="px-3 py-2 font-medium">{x.label}</td>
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
          {links.length > 0 && (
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
        <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">No member employers yet. Add them in Talent Hub, Member companies.</p>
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
          <Table head={['Applications flagged to member employers', 'Seen by the employer']} rows={[[r.noticed.flagged.text, r.noticed.seen.text]]} />
          <p className="text-xs text-muted-foreground">{NOTICED_NOTE} Counts only; under 10 is shown as fewer than 10.</p>
        </>
      )}
      {r.movers && r.movers.length > 0 && (
        <>
          <h3 id="emp-movers" className="pt-4 text-base font-semibold">People moving here who looked at each employer’s jobs</h3>
          <Table
            head={['Employer', 'Movers', 'Opened a job', 'Saved a job', 'Applied', 'Moving from']}
            rows={r.movers.map((m) => [m.name, m.people.text, m.opened.text, m.saved.text, m.applied.text, m.markets.length ? m.markets.map((x) => `${x.name} (${x.cell.text})`).join(', ') : '—'])}
          />
          <p className="text-xs text-muted-foreground">
            Your people who plan or consider a move here and live outside your region. Counts only. Each employer gets its own row as a monthly report you review and send, from Talent Hub, Member companies.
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
async function Movers({ r, ctx }: { r: MoversReport; ctx: WorkspaceContext }) {
  const staff = isMoverStaff(ctx)
  const inst = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const settings = moveSettingsFrom(inst?.enabledFeatures, ctx.institution.orgType)
  const list = staff ? await loadMovers(ctx.institution.id).catch(() => ({ available: false, people: [] })) : null
  const slug = ctx.institution.slug
  return (
    <>
      <MoveLevels m={r.moves} id="mv-levels" title="Moves and hires, by level" />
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
