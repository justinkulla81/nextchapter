// Rapid response outreach on the region's layoff notices, database side. Bounded, narrow and fail-soft: until
// prisma/manual/2026-12-21-relocator-handoffs-layoff-outreach.sql is applied the organization's own rows read as none.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { regionNotices } from '@/lib/higher-ed/rapid-response'
import { orgAppUrl } from '@/lib/org-hosts'
import { orgHostKindOf } from '@/lib/higher-ed/workspaces'
import { companyContacts, layoffTodos, type CompanyContact, type CrmContactRow, type LayoffTodo } from './layoff-outreach-core'

export type NoticeRef = { id: string; companyId: string | null; promotedOrgId: string | null }

/**
 * NextChapter's people at each notice's company: the CRM organizations tied to the notice's Company (or the lead it was promoted
 * to), their current people, HR first. One read for the organizations and one for at most 300 affiliations, narrow columns.
 */
export async function contactsForNotices(notices: NoticeRef[]): Promise<Map<string, CompanyContact[]>> {
  const out = new Map<string, CompanyContact[]>()
  const companyIds = [...new Set(notices.map((n) => n.companyId).filter((x): x is string => !!x))]
  const promoted = [...new Set(notices.map((n) => n.promotedOrgId).filter((x): x is string => !!x))]
  if (!companyIds.length && !promoted.length) return out
  try {
    const orgs = await prisma.crmOrganization.findMany({
      where: { OR: [...(companyIds.length ? [{ companyId: { in: companyIds } }] : []), ...(promoted.length ? [{ id: { in: promoted } }] : [])] },
      select: { id: true, companyId: true },
      take: 60,
    })
    if (!orgs.length) return out
    const affs = await prisma.crmAffiliation.findMany({
      where: { orgId: { in: orgs.map((o) => o.id) }, isCurrent: true, person: { deletedAt: null, mergedIntoId: null } },
      select: { orgId: true, title: true, person: { select: { id: true, fullName: true, email: true, emailVerifiedStatus: true, phone: true, linkedinUrl: true } } },
      take: 300,
    })
    const byOrg = new Map<string, CrmContactRow[]>()
    for (const a of affs) byOrg.set(a.orgId, [...(byOrg.get(a.orgId) ?? []), { personId: a.person.id, fullName: a.person.fullName, title: a.title, email: a.person.email, emailVerifiedStatus: a.person.emailVerifiedStatus, phone: a.person.phone, linkedinUrl: a.person.linkedinUrl }])
    for (const n of notices) {
      const ids = orgs.filter((o) => (n.companyId && o.companyId === n.companyId) || o.id === n.promotedOrgId).map((o) => o.id)
      const rows = ids.flatMap((id) => byOrg.get(id) ?? [])
      if (rows.length) out.set(n.id, companyContacts(rows))
    }
  } catch {
    // The page still shows the notice and the organization's own contacts.
  }
  return out
}

/** The organization's own contacts and offers on these notices, newest first; `due` when an offer's follow-up date has come. */
export async function outreachForNotices(institutionId: string, noticeIds: string[], now = new Date()) {
  if (!noticeIds.length) return []
  const rows = await prisma.layoffOutreach
    .findMany({
      where: { institutionId, warnNoticeId: { in: noticeIds } },
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: { id: true, warnNoticeId: true, kind: true, contactName: true, contactTitle: true, contactEmail: true, contactPhone: true, note: true, shareWithNc: true, followUpOn: true, doneAt: true, createdBy: true, createdAt: true },
    })
    .catch(() => [])
  return rows.map((r) => ({ ...r, due: r.kind === 'OFFER' && !r.doneAt && !!r.followUpOn && r.followUpOn.getTime() <= now.getTime() }))
}

export function layoffOutreachUrl(slug: string, orgType: Parameters<typeof orgHostKindOf>[0], noticeId?: string): string {
  return orgAppUrl(slug, orgHostKindOf(orgType), `/employers/layoffs${noticeId ? `#notice-${noticeId}` : ''}`)
}

/**
 * For the setup wizard and Home to-dos: the region's new layoffs nobody on the team has offered rapid response for, and offers whose
 * follow-up date has come. Reads the region's notices (at most 60 narrow rows, the same read the layoff pages use) and the
 * organization's outreach rows on them.
 */
export async function regionLayoffTodos(institutionId: string, limit = 10): Promise<LayoffTodo[]> {
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { slug: true, orgType: true } }).catch(() => null)
  if (!inst) return []
  const notices = await regionNotices(institutionId).catch(() => [])
  if (!notices.length) return []
  const outreach = await outreachForNotices(institutionId, notices.map((n) => n.id))
  // A notice that already has a sign-up page counts as reached.
  const reached = notices.filter((n) => n.responseId).map((n) => ({ warnNoticeId: n.id, kind: 'OFFER', followUpOn: null, doneAt: new Date(0), contactName: null }))
  return layoffTodos(notices, [...outreach, ...reached], (id) => layoffOutreachUrl(inst.slug, inst.orgType, id)).slice(0, limit)
}

/**
 * What the combined offer names: how many member employers are hiring (MemberCompany.hiring) and the workforce board for where the
 * layoff is (WarnNotice.workforceBoardId, filled by the layoff-news cron). Two tiny reads.
 */
export async function offerContext(institutionId: string, boardId: string | null) {
  const [hiringMembers, board] = await Promise.all([
    prisma.memberCompany.count({ where: { institutionId, hiring: true } }).catch(() => 0),
    boardId ? prisma.workforceBoard.findUnique({ where: { id: boardId }, select: { name: true, knownAs: true } }).catch(() => null) : Promise.resolve(null),
  ])
  return { hiringMembers, boardName: board ? (board.knownAs ?? board.name) : null }
}
