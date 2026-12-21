// The employer relocation network on the organization's Member companies screen and on a member employer's own Overview
// (src/lib/workforce/relocation-network.ts). Pledges are listed with who gave them; invitations and the monthly mover-interest report are
// drafts staff review and send, never automatic.

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { orgCallbackOrigin } from '@/lib/org-hosts'
import { REPORT_MIN_CELL } from '@/lib/privacy/reporting'
import { loadMoverMonth } from '@/lib/workforce/edo-reports-data'
import { moverReportDraft, moverReportMonth, pledgeBadge, pledgeByLine, pledgeInviteDraft, pledgeReferralDraft, pledgeState, pledgeText, type MoverInterestRow } from '@/lib/workforce/relocation-network'
import { areaLabelFor, moverReportsSent, pledgeFor, pledgesForOrg, type PledgeRow } from '@/lib/workforce/relocation-network-server'
import { OrgDraftForm, PledgeReferral, PledgeToggle } from './RelocationControls'
import { hiringPlan, planAllows, planFor } from '@/lib/employer/hiring-plans'
import { defaultPlanRow, planRows } from '@/lib/employer/hiring-plan-server'
import { talentCountLine } from '@/lib/employer/talent-count'
import { orgSharedCounts } from '@/lib/employer/talent-count-server'

const day = (d: Date) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(d))

/** The small badge on a pledged employer's jobs and profile. Factual: the pledge's own words, nothing added. */
export function PledgeBadge({ areaLabel, className }: { areaLabel: string; className?: string }) {
  return (
    <span title="The employer said so through its workforce organization." className={`inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900 ${className ?? ''}`}>
      {pledgeBadge(areaLabel)}
    </span>
  )
}

type Company = { id: string; name: string; contactName: string | null; contactEmail: string | null; invitedEmail: string | null }

/** Talent Hub › Member companies: who pledged, invite the rest, and each employer's monthly mover-interest report. */
export async function OrgRelocationNetwork({ ctx }: { ctx: WorkspaceContext }) {
  const id = ctx.institution.id
  const slug = ctx.institution.slug
  const orgName = ctx.institution.programBrandName ?? ctx.institution.name
  const month = moverReportMonth()
  const [companies, pledges, areaLabel, report, sent] = await Promise.all([
    prisma.memberCompany.findMany({ where: { institutionId: id }, orderBy: { name: 'asc' }, take: 500, select: { id: true, name: true, contactName: true, contactEmail: true, invitedEmail: true } }),
    pledgesForOrg(id),
    areaLabelFor(id),
    loadMoverMonth(id, month).catch(() => [] as MoverInterestRow[]),
    moverReportsSent(id, month.key),
  ])
  if (!companies.length) return null
  // Free member employers get the count of people who share with hiring companies in their note; who they are is on Hiring.
  const [plans, shared] = await Promise.all([planRows(id), orgSharedCounts(id)])
  const freeIds = new Set(companies.filter((c) => !planAllows((plans.get(c.id) ?? defaultPlanRow(c.id, ctx.institution.isDemo)).plan, 'shared_people')).map((c) => c.id))
  return (
    <OrgRelocationNetworkView
      slug={slug}
      readOnly={ctx.readOnly}
      orgName={orgName}
      areaLabel={areaLabel}
      monthLabel={month.label}
      portalUrl={`${orgCallbackOrigin('workforce')}/i/${slug}`}
      companies={companies}
      pledges={pledges}
      report={report}
      sent={sent}
      freeIds={freeIds}
      talentLine={talentCountLine(shared, areaLabel)}
    />
  )
}

/** The section itself, from plain props (the dev preview renders it with sample data). */
export function OrgRelocationNetworkView({ slug, readOnly, orgName, areaLabel, monthLabel, portalUrl, companies, pledges, report, sent, freeIds, talentLine }: {
  slug: string
  readOnly: boolean
  orgName: string
  areaLabel: string
  monthLabel: string
  portalUrl: string
  companies: Company[]
  pledges: Map<string, PledgeRow>
  report: MoverInterestRow[]
  sent: Map<string, Date>
  /** Member employers on Free, whose note carries the count of people who share (talentLine) and where to see who. */
  freeIds?: Set<string>
  talentLine?: string
}) {
  const ctx = { readOnly }
  const month = { label: monthLabel }
  const pledged = companies.filter((c) => pledgeState(pledges.get(c.id) ?? null) === 'pledged')
  const rest = companies.filter((c) => pledgeState(pledges.get(c.id) ?? null) !== 'pledged')
  const to = (c: Company) => c.contactEmail ?? c.invitedEmail ?? null
  const byCompany = new Map(report.map((r) => [r.memberCompanyId, r]))
  return (
    <section aria-labelledby="reloc-net" className="space-y-4">
      <div>
        <h2 id="reloc-net" className="text-base font-semibold">
          Employers open to people moving here
        </h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {pledged.length.toLocaleString()} of {companies.length.toLocaleString()} member employers say “{pledgeText(areaLabel)}” Their jobs show it, and people planning a move see them first.
        </p>
      </div>

      {pledged.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {pledged.map((c) => {
            const p = pledges.get(c.id)!
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div>
                  <p className="font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground">{pledgeByLine({ recordedByRole: p.recordedByRole === 'staff' ? 'staff' : 'employer', recordedBy: p.recordedBy ?? 'unknown', pledgedAt: p.pledgedAt! }, orgName)}</p>
                </div>
                {!ctx.readOnly && <PledgeToggle slug={slug} by="staff" companyId={c.id} companyName={c.name} pledged areaLabel={areaLabel} />}
              </li>
            )
          })}
        </ul>
      )}

      {rest.length > 0 && (
        <details className="rounded-lg border border-border bg-card p-4" open={pledged.length === 0}>
          <summary className="cursor-pointer text-sm font-medium text-primary">Invite employers to say so ({rest.length.toLocaleString()} not yet)</summary>
          <ul className="mt-3 space-y-4">
            {rest.map((c) => {
              const p = pledges.get(c.id) ?? null
              return (
                <li key={c.id} className="space-y-2 rounded-md border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">
                      {c.name}
                      {p?.invitedAt && <span className="ml-2 text-xs font-normal text-muted-foreground">Invited {day(p.invitedAt)}</span>}
                    </p>
                    {!ctx.readOnly && <PledgeToggle slug={slug} by="staff" companyId={c.id} companyName={c.name} pledged={false} areaLabel={areaLabel} />}
                  </div>
                  {!ctx.readOnly && (
                    <details>
                      <summary className="cursor-pointer text-xs font-medium text-primary">Review and send the invitation</summary>
                      <div className="pt-2">
                        <OrgDraftForm
                          slug={slug}
                          kind="invite"
                          companyId={c.id}
                          companyName={c.name}
                          to={to(c)}
                          draft={pledgeInviteDraft({ orgName, companyName: c.name, contactName: c.contactName, areaLabel, portalUrl, senderName: null })}
                        />
                      </div>
                    </details>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">“Record for” is for an employer that told you by phone or email. Your name is kept with it.</p>
        </details>
      )}

      <details className="rounded-lg border border-border bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium text-primary">Monthly mover-interest reports, {month.label}</summary>
        <p className="mt-2 text-xs text-muted-foreground">
          For each employer: how many people planning a move here opened, saved or applied to its jobs, and where they are moving from. Counts only; under {REPORT_MIN_CELL} shows as “Fewer than {REPORT_MIN_CELL}”. Review each one, then send it.
        </p>
        <ul className="mt-3 space-y-3">
          {companies.map((c) => {
            const row = byCompany.get(c.id)
            const when = sent.get(c.id)
            return (
              <li key={c.id} className="rounded-md border border-border p-3 text-sm">
                <details>
                  <summary className="cursor-pointer">
                    <span className="font-medium">{c.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{row ? `${row.people.text} movers looked` : 'No jobs found for this employer yet'}{when ? ` · sent ${day(when)}` : ''}</span>
                  </summary>
                  {row && !ctx.readOnly && (
                    <div className="pt-2">
                      <OrgDraftForm slug={slug} kind="report" companyId={c.id} companyName={c.name} to={to(c)} draft={moverReportDraft({ orgName, areaLabel, monthLabel: month.label, row, contactName: c.contactName, talent: talentLine && freeIds?.has(c.id) ? { line: talentLine, planLabel: hiringPlan(planFor('shared_people')).label, portalUrl: `${portalUrl}/employer/plan` } : null })} sentNote={when ? `Already sent for ${month.label} on ${day(when)}.` : null} />
                    </div>
                  )}
                </details>
              </li>
            )
          })}
        </ul>
      </details>
    </section>
  )
}

/** A member employer's own Overview: the pledge, and a note to invite another employer. */
export async function EmployerRelocationCard({ ctx, company }: { ctx: WorkspaceContext; company: { id: string; name: string } }) {
  const [p, areaLabel] = await Promise.all([pledgeFor(ctx.institution.id, company.id), areaLabelFor(ctx.institution.id)])
  return (
    <EmployerRelocationCardView
      slug={ctx.institution.slug}
      readOnly={ctx.readOnly}
      orgId={ctx.institution.id}
      orgName={ctx.institution.programBrandName ?? ctx.institution.name}
      company={company}
      pledge={p}
      areaLabel={areaLabel}
      joinUrl={`${orgCallbackOrigin('workforce')}/i/${ctx.institution.slug}/recruit?ref=pledge`}
    />
  )
}

export function EmployerRelocationCardView({ slug, readOnly, orgId, orgName, company, pledge: p, areaLabel, joinUrl }: {
  slug: string
  readOnly: boolean
  orgId: string
  orgName: string
  company: { id: string; name: string }
  pledge: PledgeRow | null
  areaLabel: string
  joinUrl: string
}) {
  const on = pledgeState(p) === 'pledged'
  return (
    <section aria-labelledby="reloc-pledge" className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="reloc-pledge" className="text-base font-semibold">
          People moving to {areaLabel}
        </h2>
        {on && <PledgeBadge areaLabel={p!.areaLabel} />}
      </div>
      <p className="text-sm text-muted-foreground">
        {on
          ? `Your jobs show “${pledgeBadge(p!.areaLabel)}”. People planning a move here see them first.`
          : `${orgName} is bringing people to ${areaLabel} to work. Say you consider them, and your jobs and profile show a small badge.`}
      </p>
      {readOnly ? (
        <p className="text-xs text-muted-foreground">This is a read-only preview, so the button is hidden.</p>
      ) : (
        <PledgeToggle slug={slug} by="employer" companyName={company.name} pledged={on} areaLabel={areaLabel} />
      )}
      {on && <PledgeReferral draft={pledgeReferralDraft({ orgName, fromCompany: company.name, areaLabel, joinUrl })} orgId={orgId} companyId={company.id} />}
    </section>
  )
}
