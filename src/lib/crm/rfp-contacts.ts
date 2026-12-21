import 'server-only'
import type { CrmPersonRole } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { normalizeEmail } from '@/lib/crm/sync-matching'
import { goalsForRoles } from '@/lib/crm/goals'
import { notesWithRef, type RfpContact, type RfpRef } from './rfp-contacts-core'
import { findEmailOwner } from '@/lib/crm/email-owner'

export { cleanContact, contactsFromText, grantsGovContact, parseContactLine, type RfpContact, type RfpRef } from './rfp-contacts-core'

/**
 * Files the named contact of an RFP, grant or bid in the CRM, with a reference to it (owner, 2026-12-02: "scrape the contact info,
 * people not generic mailboxes, and add them to the CRM with reference to the RFP"). One path for every source and the backfill.
 *
 *  - Reuses a person on their email, or the same name at the same organization; otherwise creates one (with a source record, so
 *    a same-name person elsewhere shows on the CRM Review List's Duplicates tab instead of being merged by a guess).
 *  - Affiliates them with the issuing organization, with their title.
 *  - Writes the RFP (title, due date, link) on the person's notes, once per link. Notes, never an activity: an activity on a
 *    person counts as a touch (REAL_TOUCH), and nobody has contacted them.
 *  - Sets them as the lead's primary person when the RFP is a CRM opportunity with none.
 *  - Only an address published in the RFP is stored (emailSource 'rfp-published'), unverified: the mailing rules still apply,
 *    and no Hunter credit is spent on them.
 * Idempotent: a re-run changes nothing.
 */
export async function fileRfpContact(input: {
  orgId: string
  contact: RfpContact
  rfp: RfpRef
  role?: CrmPersonRole
  opportunityId?: string | null
  dryRun?: boolean
}): Promise<{ personId: string | null; created: boolean; linked: boolean }> {
  const { orgId, contact: c, rfp } = input
  const org = await prisma.crmOrganization.findUnique({ where: { id: orgId }, select: { id: true, canonicalNameNormalized: true, name: true } })
  if (!org) return { personId: null, created: false, linked: false }
  const email = normalizeEmail(c.email)
  const nameKey = `${c.fullName.toLowerCase().replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim()}|${org.canonicalNameNormalized ?? normalizeOrgName(org.name)}`
  const select = { id: true, email: true, emails: true, phone: true, notes: true, roles: true, goals: true, emailSource: true } as const

  const owner = email ? await findEmailOwner(email) : null
  const existing =
    (owner && await prisma.crmPerson.findUnique({ where: { id: owner.id }, select })) ||
    await prisma.crmPerson.findFirst({ where: { deletedAt: null, fullName: { equals: c.fullName, mode: 'insensitive' }, affiliations: { some: { orgId } } }, select }) ||
    await prisma.crmPerson.findFirst({ where: { deletedAt: null, normalizedKey: nameKey }, select }) ||
    null

  if (input.dryRun) return { personId: existing?.id ?? null, created: !existing, linked: false }
  const role = input.role ?? 'GRANTS'

  let personId: string
  let created = false
  if (existing) {
    personId = existing.id
    const notes = notesWithRef(existing.notes, rfp)
    const data = {
      ...(notes ? { notes } : {}),
      ...(!existing.phone && c.phone ? { phone: c.phone } : {}),
      // An address fills an empty one; a different one is added to the list, never replaces what a person entered.
      ...(email && !existing.email ? { email, emails: [...new Set([email, ...existing.emails])], emailSource: existing.emailSource ?? 'rfp-published' }
        : email && !existing.emails.includes(email) && existing.email !== email ? { emails: [...existing.emails, email] } : {}),
      ...(existing.roles.includes(role) ? {} : { roles: [...existing.roles, role], goals: [...new Set([...existing.goals, ...goalsForRoles([role])])] }),
    }
    if (Object.keys(data).length) await prisma.crmPerson.update({ where: { id: personId }, data })
  } else {
    const sameName = await prisma.crmPerson.count({ where: { deletedAt: null, fullName: { equals: c.fullName, mode: 'insensitive' } } })
    const p = await prisma.crmPerson.create({
      data: {
        fullName: c.fullName,
        firstName: c.fullName.split(' ')[0] ?? null,
        lastName: c.fullName.split(' ').slice(1).join(' ') || null,
        email, emails: email ? [email] : [], emailSource: email ? 'rfp-published' : null,
        phone: c.phone,
        normalizedKey: nameKey,
        roles: [role], goals: goalsForRoles([role]),
        needsCompletion: !c.title,
        notes: notesWithRef(null, rfp),
      },
      select: { id: true },
    })
    personId = p.id
    created = true
    await prisma.crmSourceRecord.create({
      data: {
        sourceFile: 'MANUAL', personId, orgId, matchTier: sameName ? 'REVIEW · name only' : 'CREATE',
        rawJson: { via: 'rfp-contact', source: rfp.source, rfp: { title: rfp.title, url: rfp.url, deadline: rfp.deadline?.toISOString().slice(0, 10) ?? null }, contact: { ...c } },
      },
    })
  }

  const aff = await prisma.crmAffiliation.findFirst({ where: { personId, orgId }, select: { id: true, title: true } })
  if (!aff) await prisma.crmAffiliation.create({ data: { personId, orgId, title: c.title ?? '', isPrimary: created } })
  else if (!aff.title && c.title) await prisma.crmAffiliation.update({ where: { id: aff.id }, data: { title: c.title } })

  let linked = false
  if (input.opportunityId) {
    linked = (await prisma.crmOpportunity.updateMany({ where: { id: input.opportunityId, primaryPersonId: null }, data: { primaryPersonId: personId } })).count > 0
  }
  return { personId, created, linked }
}
