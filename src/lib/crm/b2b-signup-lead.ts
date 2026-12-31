import 'server-only'
import { after } from 'next/server'
import type { CrmOrgType, CrmPersonRole, Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { addContactToCrm } from '@/lib/crm/add-contact'
import { findEmailOwner, isEmailTaken } from '@/lib/crm/email-owner'
import { goalsForRoles } from '@/lib/crm/goals'
import { isRealOrgName } from '@/lib/crm/normalize'
import { isRoleAddress } from '@/lib/email/generic-address'
import { isInternalAddress } from '@/lib/leads/lifecycle/file-lead'
import { notifyNewLead } from '@/lib/leads/notify-new-lead'
import { captureServerEvent } from '@/lib/posthog/server'
import { normalizeOrgName } from '@/lib/text/org-name-match'

// B2B signups (recruiters, employers on Talent, search firms sending a search, workforce demo requesters) used to stop at their own
// product tables and never reach the CRM or the owner's inbox. Each one now files the person (with their organization when it is
// known), puts a "Reply today" follow-up on them so they show in CRM Today, and sends the same admin "New lead" email the public
// capture forms send. Fail-soft: it runs after the response and a CRM error is logged, never thrown into the signup.

export type B2bLeadSource = 'recruiter_signup' | 'coach_signup' | 'talent_signup' | 'search_request' | 'workforce_demo'

export interface B2bSignupLead {
  source: B2bLeadSource
  /** The product row this came from (recruiter, employer profile, search request, demo slug): makes the CRM note idempotent. */
  ref: string
  email: string
  /** Null when the form asks for no name (workforce demo): one is made from the address and the record is flagged to complete. */
  fullName: string | null
  orgName?: string | null
  /** The type a new organization is created with. An organization already in the CRM keeps its types. */
  orgType: CrmOrgType
  title?: string | null
  phone?: string | null
  roles: CrmPersonRole[]
  /** One line, starting "Signed up ..." or "Sent a search ..." (followUpKind reads it as an automated signup follow-up). " Reply today." is added. */
  summary: string
  /** The CRM note body: what they signed up for and the details they gave. */
  note: string
  /** The alert's channel, in words: "Recruiter signup", ... */
  channel: string
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
/** Reserved test domains (RFC 2606) and the like: never a lead. */
const TEST_DOMAIN = /(^|\.)(example\.(com|org|net)|test|invalid|localhost)$/i

export function isTestAddress(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@')[1] ?? ''
  return !domain || TEST_DOMAIN.test(domain)
}

/** "jane.doe@acme.org" → "Jane Doe", for a form that asks for no name. */
export function nameFromEmail(email: string): string {
  return email.split('@')[0].replace(/[._+-]+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 120) || email
}

async function findOrCreateOrg(name: string, type: CrmOrgType): Promise<{ id: string; name: string } | null> {
  const key = normalizeOrgName(name)
  if (!key) return null
  return prisma.crmOrganization.upsert({
    where: { canonicalNameNormalized: key },
    create: { name: name.trim(), canonicalNameNormalized: key, orgTypes: [type] },
    update: {},
    select: { id: true, name: true },
  })
}

/** Files the lead and returns the CRM ids, or null when it was skipped (test address, removed person) or failed. Never throws. */
export async function fileB2bSignupLead(lead: B2bSignupLead): Promise<{ personId: string; orgId: string | null } | null> {
  const email = lead.email.trim().toLowerCase()
  if (!EMAIL.test(email) || isTestAddress(email) || isInternalAddress(email)) return null
  let filed: { personId: string; orgId: string | null } | null = null
  try {
    // A shared mailbox (info@, careers@) is never stored on a person (owner, 2026-11-24): the person is filed with no address.
    const stored = isRoleAddress(email) ? null : email
    const fullName = lead.fullName?.trim() || nameFromEmail(email)
    const roles = lead.roles
    const goals = goalsForRoles(roles)
    const org = lead.orgName && isRealOrgName(lead.orgName) ? await findOrCreateOrg(lead.orgName, lead.orgType) : null

    let personId: string
    let created = false
    if (org) {
      const r = await addContactToCrm({
        fullName, title: lead.title?.trim() || null, email: stored, phone: lead.phone ?? null, orgId: org.id, orgName: org.name,
        roles, goals, priority: 'P0', note: lead.note,
      })
      if (r.outcome === 'removed') return null
      personId = r.personId
      created = r.outcome !== 'matched'
    } else {
      const owner = stored ? await findEmailOwner(stored, { includeDeleted: true }) : null
      if (owner?.deleted) return null
      if (owner) {
        const p = await prisma.crmPerson.findUniqueOrThrow({ where: { id: owner.id }, select: { roles: true, goals: true, priority: true } })
        await prisma.crmPerson.update({
          where: { id: owner.id },
          data: { roles: [...new Set([...p.roles, ...roles])], goals: [...new Set([...p.goals, ...goals])], ...(p.priority ? {} : { priority: 'P0' }) },
        })
        personId = owner.id
      } else {
        const [firstName, ...rest] = fullName.split(' ')
        try {
          const person = await prisma.crmPerson.create({
            data: {
              fullName, firstName, lastName: rest.length ? rest[rest.length - 1] : null, email: stored, emails: stored ? [stored] : [],
              phone: lead.phone ?? null, roles, goals, priority: 'P0', notes: lead.note,
              // No organization to go on: a human should look.
              needsCompletion: true,
            },
            select: { id: true },
          })
          personId = person.id
          created = true
        } catch (error) {
          // The same address was filed a moment ago (a double submit): use that person.
          const racer = stored && isEmailTaken(error) ? await findEmailOwner(stored) : null
          if (!racer) throw error
          personId = racer.id
        }
      }
    }

    await prisma.crmPerson.update({
      where: { id: personId },
      data: {
        nextFollowUpAt: new Date(),
        nextFollowUpNote: `${lead.summary}. Reply today.`,
        ...(created && stored ? { emailSource: 'website_signup' } : {}),
        ...(created && !lead.fullName?.trim() ? { needsCompletion: true } : {}),
      },
    })

    await prisma.crmActivity
      .create({
        data: {
          type: 'NOTE', direction: 'INBOUND', personId, subject: lead.channel, body: lead.note, isAutoLogged: true,
          sourceRef: `b2b:${lead.source}:${lead.ref}`,
        },
      })
      .catch((e: Prisma.PrismaClientKnownRequestError) => {
        // Already filed for this signup: the unique (type, sourceRef) key says so.
        if (e?.code !== 'P2002') throw e
      })

    filed = { personId, orgId: org?.id ?? null }
    captureServerEvent(email, 'b2b_lead_filed', { source: lead.source, personId, orgId: filed.orgId, created })
  } catch (error) {
    console.error(`Failed to file ${lead.source} lead in the CRM:`, error)
  }

  // The owner hears about it either way; the CRM is already done here, so the alert does not file it again.
  notifyNewLead({ email, name: lead.fullName, channel: lead.channel, detail: lead.orgName ?? undefined, filedPersonId: filed?.personId ?? null })
  return filed
}

/** For a signup action: files the lead after the response, so the signup is never slowed or failed by it. */
export function fileB2bSignupLeadLater(lead: B2bSignupLead): void {
  const run = () => fileB2bSignupLead(lead).catch((error) => console.error('B2B lead filing failed:', error))
  try {
    after(run)
  } catch {
    // Outside a request (a script or a test): run it now, still without awaiting.
    void run()
  }
}
