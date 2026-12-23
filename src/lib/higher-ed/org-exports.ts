import 'server-only'
import { prisma } from '@/lib/prisma'
import { auditPortalOf, orgKindOf, staffRoleLabel } from '@/lib/higher-ed/workspaces'
import type { WorkspaceContext } from '@/lib/higher-ed/access'

// Admin › Export your data: everything the organization owns, one CSV each. The rows are built here; the route
// (src/app/i/[slug]/export/[kind]/route.ts) gates, audits and serves them.
//
// Reads, per download (a person clicking, a few a day at most): sign-ups up to MAX_ROWS narrow member rows (~300 B) with
// one consent row each; posted jobs up to MAX_JOB_ROWS narrow posting rows (no description, ~250 B) plus their audit lines;
// staff, partners and campaigns are tens to hundreds of rows. Worst case ~15 MB for a 50,000-member roster.

export const MAX_ROWS = 50_000
// Posted jobs (a job feed can scope thousands to one organization): the newest 10,000, so the history lookup stays one bounded query.
export const MAX_JOB_ROWS = 10_000

export const ORG_EXPORT_KINDS = ['sign-ups', 'outreach-campaigns', 'posted-jobs', 'staff', 'partners'] as const
export type OrgExportKind = (typeof ORG_EXPORT_KINDS)[number]
export const isOrgExportKind = (k: string): k is OrgExportKind => (ORG_EXPORT_KINDS as readonly string[]).includes(k)

export const ORG_EXPORT_COLUMNS: Record<OrgExportKind, readonly string[]> = {
  'sign-ups': ['first_name', 'last_name', 'email', 'affiliation', 'class_year', 'status', 'joined_via', 'claimed_at', 'signup_source', 'signup_source_detail', 'open_to_relocation', 'do_not_contact', 'added'],
  'outreach-campaigns': ['campaign', 'type', 'audience', 'created', 'scheduled', 'sent', 'recipients', 'delivered', 'opened', 'clicked', 'claimed'],
  'posted-jobs': ['title', 'company', 'location', 'status', 'source', 'posted_by', 'decline_reason', 'created', 'archived', 'history'],
  staff: ['name', 'email', 'role', 'access', 'unit', 'invited', 'accepted', 'revoked'],
  partners: ['partner', 'kind', 'website', 'status', 'contact_name', 'contact_title', 'contact_email', 'commitments', 'invited', 'claimed', 'decided', 'portal_logins'],
}

export const ORG_EXPORT_LABELS: Record<OrgExportKind, { title: string; what: string }> = {
  'sign-ups': {
    title: 'Sign-ups',
    what: 'Everyone on your roster: how they joined, when they claimed their account and where they came from. Relocation is filled in only for people who chose to share search details with you.',
  },
  'outreach-campaigns': { title: 'Outreach campaigns', what: 'Every email campaign you sent, with how many people it reached, opened it, clicked and claimed their account.' },
  'posted-jobs': { title: 'Posted jobs', what: 'Jobs posted to your members, with their review status, any decline reason and the changes logged on each.' },
  staff: { title: 'Staff', what: 'Everyone with access to your organization: their role, the workspace a read-only seat opens, invite and accept dates.' },
  partners: { title: 'Partners', what: 'Your partner organizations: their status, the contact who claimed the page, what they committed to and their logins.' },
}

type Row = Record<string, unknown>

/** A member's latest choice for one consent scope, or the scope's default when they never chose. */
export function consentGranted(latest: { granted: boolean } | undefined, defaultOn: boolean): boolean {
  return latest ? latest.granted : defaultOn
}

export async function signUpRows(ctx: WorkspaceContext): Promise<Row[]> {
  const members = await prisma.institutionMember.findMany({
    // Anonymous members (joined a chamber or EDO through a link, name not shared: member-anonymity.ts) are never in a named export.
    where: { institutionId: ctx.institution.id, anonymous: false },
    orderBy: { createdAt: 'asc' },
    take: MAX_ROWS,
    select: {
      firstName: true, lastName: true, email: true, affiliation: true, classYear: true, status: true, matchMethod: true, claimedAt: true,
      doNotContact: true, createdAt: true,
      candidate: { select: { leadSource: true, leadSourceDetail: true, openToRelocation: true } },
      consents: { where: { scope: { in: ['SHARE_ENGAGEMENT', 'SHARE_SEARCH_DETAIL_WITH_CAREER'] } }, orderBy: { changedAt: 'desc' }, select: { scope: true, granted: true } },
    },
  })
  return members.map((m) => {
    const latest = (scope: string) => m.consents.find((c) => c.scope === scope)
    // Engagement is shared by default; search detail (relocation) only when the member chose to share it.
    const engagement = m.status !== 'OPTED_OUT' && consentGranted(latest('SHARE_ENGAGEMENT'), true)
    const searchDetail = m.status !== 'OPTED_OUT' && consentGranted(latest('SHARE_SEARCH_DETAIL_WITH_CAREER'), false)
    return {
      first_name: m.firstName, last_name: m.lastName, email: m.email, affiliation: m.affiliation.toLowerCase(), class_year: m.classYear,
      status: m.status.toLowerCase(), joined_via: m.matchMethod?.toLowerCase() ?? null, claimed_at: m.claimedAt,
      signup_source: engagement ? (m.candidate?.leadSource?.toLowerCase() ?? null) : null,
      signup_source_detail: engagement ? (m.candidate?.leadSourceDetail ?? null) : null,
      open_to_relocation: searchDetail && m.candidate ? (m.candidate.openToRelocation ? 'yes' : 'no') : null,
      do_not_contact: m.doNotContact ? 'yes' : 'no', added: m.createdAt,
    }
  })
}

export async function outreachCampaignRows(ctx: WorkspaceContext): Promise<Row[]> {
  const campaigns = await prisma.outreachCampaign.findMany({
    where: { institutionId: ctx.institution.id },
    orderBy: { createdAt: 'desc' },
    take: 5_000,
    select: { id: true, subject: true, type: true, audience: true, createdAt: true, scheduledAt: true, sentAt: true },
  })
  if (!campaigns.length) return []
  // Counts only: one grouped row per campaign, never the sends themselves.
  const counts = await prisma.outreachSend.groupBy({
    by: ['campaignId'],
    where: { campaignId: { in: campaigns.map((c) => c.id) } },
    _count: { _all: true, sentAt: true, openedAt: true, clickedAt: true, claimedAt: true },
  })
  const byId = new Map(counts.map((c) => [c.campaignId, c._count]))
  return campaigns.map((c) => {
    const n = byId.get(c.id)
    return {
      campaign: c.subject, type: c.type.toLowerCase(), audience: c.audience, created: c.createdAt, scheduled: c.scheduledAt, sent: c.sentAt,
      recipients: n?._all ?? 0, delivered: n?.sentAt ?? 0, opened: n?.openedAt ?? 0, clicked: n?.clickedAt ?? 0, claimed: n?.claimedAt ?? 0,
    }
  })
}

/** Where a posting came from, in words: an employer's own post, the organization's staff, or a feed. */
export function postedByLabel(addedBy: string): string {
  if (addedBy.startsWith('employer:')) return 'employer'
  if (addedBy.startsWith('feed:')) return 'job feed'
  return addedBy
}

/** One posting's logged changes as one cell: "2026-12-01 job.archived by a@b.org; ...". */
export function historyCell(events: { action: string; actorLabel: string | null; createdAt: Date }[]): string {
  return events.map((e) => `${e.createdAt.toISOString().slice(0, 10)} ${e.action}${e.actorLabel ? ` by ${e.actorLabel}` : ''}`).join('; ')
}

export async function postedJobRows(ctx: WorkspaceContext): Promise<Row[]> {
  const jobs = await prisma.exclusiveJobPosting.findMany({
    where: { institutionScopeId: ctx.institution.id },
    orderBy: { createdAt: 'desc' },
    take: MAX_JOB_ROWS,
    select: { id: true, title: true, companyName: true, location: true, status: true, source: true, addedBy: true, rejectionReason: true, createdAt: true, archivedAt: true },
  })
  if (!jobs.length) return []
  // The organization's own activity log lines about these postings, if any were written.
  const events = await prisma.partnerAuditEvent
    .findMany({
      where: { portal: auditPortalOf(ctx.institution.orgType), refId: ctx.institution.id, targetId: { in: jobs.map((j) => j.id) } },
      orderBy: { createdAt: 'asc' },
      take: MAX_ROWS,
      select: { targetId: true, action: true, actorLabel: true, createdAt: true },
    })
    .catch(() => [])
  const history = new Map<string, typeof events>()
  for (const e of events) if (e.targetId) history.set(e.targetId, [...(history.get(e.targetId) ?? []), e])
  return jobs.map((j) => ({
    title: j.title, company: j.companyName, location: j.location,
    // org_pending: waiting for the organization; pending: approved by it, waiting for NextChapter; approved; rejected.
    status: j.status === 'org_pending' ? 'waiting for your review' : j.status === 'pending' ? 'waiting for NextChapter review' : j.status,
    source: j.source, posted_by: postedByLabel(j.addedBy), decline_reason: j.rejectionReason, created: j.createdAt, archived: j.archivedAt,
    history: historyCell(history.get(j.id) ?? []),
  }))
}

export async function staffRows(ctx: WorkspaceContext): Promise<Row[]> {
  const kind = orgKindOf(ctx.institution.orgType)
  const users = await prisma.institutionUser.findMany({
    where: { institutionId: ctx.institution.id, isSampleData: false },
    orderBy: [{ invitedAt: 'asc' }],
    take: 5_000,
    select: { fullName: true, invitedEmail: true, role: true, workspace: true, invitedAt: true, acceptedAt: true, revokedAt: true, unit: { select: { name: true } } },
  })
  return users.map((u) => ({
    name: u.fullName, email: u.invitedEmail, role: staffRoleLabel(u.role, kind),
    // The access the role gives: a read-only seat opens one workspace; every other role opens its own workspaces.
    access: u.role === 'VIEWER' ? `read-only${u.workspace ? `: ${u.workspace}` : ''}` : u.role === 'INSTITUTION_ADMIN' ? 'everything' : 'its workspaces',
    unit: u.unit?.name ?? null, invited: u.invitedAt, accepted: u.acceptedAt, revoked: u.revokedAt,
  }))
}

export async function partnerRows(ctx: WorkspaceContext): Promise<Row[]> {
  const partners = await prisma.ecosystemPartner.findMany({
    where: { institutionId: ctx.institution.id },
    orderBy: { name: 'asc' },
    take: 5_000,
    select: {
      id: true, name: true, kind: true, website: true, status: true, claimName: true, claimTitle: true, claimEmail: true, commitments: true,
      invitedAt: true, claimedAt: true, decidedAt: true,
    },
  })
  if (!partners.length) return []
  const contacts = await prisma.ecosystemPartnerContact.groupBy({
    by: ['partnerId'],
    where: { institutionId: ctx.institution.id, acceptedAt: { not: null } },
    _count: { _all: true },
  })
  const logins = new Map(contacts.map((c) => [c.partnerId, c._count._all]))
  return partners.map((p) => ({
    partner: p.name, kind: p.kind.toLowerCase(), website: p.website, status: p.status.toLowerCase(), contact_name: p.claimName, contact_title: p.claimTitle,
    contact_email: p.claimEmail, commitments: p.commitments.join('; '), invited: p.invitedAt, claimed: p.claimedAt, decided: p.decidedAt,
    portal_logins: logins.get(p.id) ?? 0,
  }))
}

export function orgExportRows(kind: OrgExportKind, ctx: WorkspaceContext): Promise<Row[]> {
  switch (kind) {
    case 'sign-ups':
      return signUpRows(ctx)
    case 'outreach-campaigns':
      return outreachCampaignRows(ctx)
    case 'posted-jobs':
      return postedJobRows(ctx)
    case 'staff':
      return staffRows(ctx)
    case 'partners':
      return partnerRows(ctx)
  }
}
