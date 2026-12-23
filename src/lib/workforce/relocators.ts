// Relocator handoffs, database side. Every read is bounded and narrow, and fail-soft: until
// prisma/manual/2026-12-21-relocator-handoffs-layoff-outreach.sql is applied the lists are empty, never an error.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { orgAppUrl } from '@/lib/org-hosts'
import { orgHostKindOf } from '@/lib/higher-ed/workspaces'
import { OPEN_STATUSES, relocatorTodos, type RelocatorTodo } from './relocators-core'

export const relocatorSelect = {
  id: true, source: true, sourcePartnerId: true, sourceCompanyId: true, sourceName: true, name: true, email: true, profileUrl: true, field: true, movingFrom: true,
  timing: true, note: true, status: true, memberId: true, invitedAt: true, matchedJobs: true, matchedAt: true, handedToPartnerId: true, handedAt: true, handoffNote: true,
  partnerAnswer: true, partnerAnsweredAt: true, log: true, createdAt: true, updatedAt: true,
} as const

/** The organization's relocators, open ones first, newest first. At most 150 rows of a few hundred bytes. */
export async function listRelocators(institutionId: string) {
  const rows = await prisma.relocatorHandoff.findMany({ where: { institutionId }, orderBy: { createdAt: 'desc' }, take: 150, select: relocatorSelect }).catch(() => [])
  const open = new Set<string>(OPEN_STATUSES)
  return [...rows.filter((r) => open.has(r.status)), ...rows.filter((r) => !open.has(r.status))]
}

/** What one partner flagged, and what the organization handed to it. */
export async function partnerRelocators(institutionId: string, partnerId: string) {
  return prisma.relocatorHandoff
    .findMany({ where: { institutionId, OR: [{ sourcePartnerId: partnerId }, { handedToPartnerId: partnerId }] }, orderBy: { createdAt: 'desc' }, take: 50, select: relocatorSelect })
    .catch(() => [])
}

/** What one member company flagged. */
export async function companyRelocators(institutionId: string, companyId: string) {
  return prisma.relocatorHandoff.findMany({ where: { institutionId, sourceCompanyId: companyId }, orderBy: { createdAt: 'desc' }, take: 50, select: relocatorSelect }).catch(() => [])
}

/**
 * Whether the person may be named to an employer or a partner: they joined (their roster row is claimed) and their latest choice on
 * sharing their profile with employers is yes. Anything else, including an error, is no.
 */
export async function mayName(memberId: string | null): Promise<boolean> {
  if (!memberId) return false
  try {
    const m = await prisma.institutionMember.findUnique({ where: { id: memberId }, select: { candidateId: true, status: true } })
    if (!m?.candidateId || m.status === 'OPTED_OUT') return false
    const c = await prisma.institutionConsent.findFirst({ where: { memberId, scope: 'SHARE_DOSSIER_WITH_EMPLOYERS' }, orderBy: { changedAt: 'desc' }, select: { granted: true } })
    return c?.granted === true
  } catch {
    return false
  }
}

/** Which of these people joined and chose to share with employers, in two small reads. */
export async function namedMembers(memberIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(memberIds.filter(Boolean))]
  if (!ids.length) return new Set()
  try {
    const joined = await prisma.institutionMember.findMany({ where: { id: { in: ids }, candidateId: { not: null }, status: { not: 'OPTED_OUT' } }, select: { id: true } })
    if (!joined.length) return new Set()
    const consents = await prisma.institutionConsent.findMany({ where: { memberId: { in: joined.map((m) => m.id) }, scope: 'SHARE_DOSSIER_WITH_EMPLOYERS' }, orderBy: { changedAt: 'desc' }, select: { memberId: true, granted: true } })
    const latest = new Map<string, boolean>()
    for (const c of consents) if (!latest.has(c.memberId)) latest.set(c.memberId, c.granted)
    return new Set([...latest].filter(([, g]) => g).map(([id]) => id))
  } catch {
    return new Set()
  }
}

/** The organization's relocators page, as a full address (for to-dos and emails). */
export function relocatorsUrl(slug: string, orgType: Parameters<typeof orgHostKindOf>[0], id?: string): string {
  return orgAppUrl(slug, orgHostKindOf(orgType), `/talent/relocators${id ? `#relocator-${id}` : ''}`)
}

/**
 * For the setup wizard and Home to-dos: each open relocator with the next step in a line ("Introduce them to an employer: Ana
 * Ruiz") and a link to the card. One bounded read (at most 100 narrow rows).
 */
export async function openRelocatorTodos(institutionId: string, limit = 10): Promise<RelocatorTodo[]> {
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { slug: true, orgType: true } }).catch(() => null)
  if (!inst) return []
  const rows = await prisma.relocatorHandoff
    .findMany({
      where: { institutionId, status: { in: OPEN_STATUSES } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, name: true, field: true, movingFrom: true, timing: true, status: true, email: true, memberId: true, invitedAt: true, handedToPartnerId: true, sourceName: true, createdAt: true },
    })
    .catch(() => [])
  return relocatorTodos(rows, (id) => relocatorsUrl(inst.slug, inst.orgType, id)).slice(0, limit)
}
