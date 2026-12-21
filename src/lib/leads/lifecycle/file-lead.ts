import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { addToLists } from '@/lib/mailing/lists'
import { captureServerEvent } from '@/lib/posthog/server'
import { LEAD_LIST_KEY } from './config'
import { findEmailOwner, isEmailTaken } from '@/lib/crm/email-owner'

// Puts everyone who gives us an address on the public site into the CRM, the
// same way the contact form does: the person with this exact email, or a new
// one. Exact email only, never a guess on a name (an uncertain match belongs on
// the Review List, not here). Idempotent: filing the same lead twice changes
// nothing. A registered candidate is found by email and left as they are.

export interface FiledLead {
  email: string
  name?: string | null
  /** In words, matching the captured-emails page: "Newsletter", "Saved job", ... */
  channel: string
  detail?: string
  /** The journey (persona slug) they picked, when they picked one. */
  journey?: string
  /** A business audience (employer waitlist and the like): a B2B lead, not a job seeker. */
  b2b?: boolean
  capturedAt?: Date
}

/** Our own team's addresses (tests, aliases) are not leads. */
export function isInternalAddress(email: string): boolean {
  return email.toLowerCase().endsWith('@launchyournextchapter.com')
}

/** The leads list's id, held per instance once it exists (it is never deleted). */
let leadListId: Promise<string> | null = null

function leadList(): Promise<{ id: string }> {
  leadListId ??= ensureLeadList().then(
    (l) => l.id,
    (e) => {
      leadListId = null
      throw e
    }
  )
  return leadListId.then((id) => ({ id }))
}

async function ensureLeadList() {
  return prisma.mailingList.upsert({
    select: { id: true },
    where: { key: LEAD_LIST_KEY },
    update: {},
    create: {
      key: LEAD_LIST_KEY,
      name: 'Website leads',
      description: 'People who gave us an email on the public site (saved jobs, alerts, newsletter, waitlists). Gets the welcome and reminder emails; unsubscribing here stops them.',
      audience: 'Candidate',
      cadence: 'AD_HOC',
      sortOrder: 90,
    },
  })
}

export async function fileLeadInCrm(lead: FiledLead): Promise<string | null> {
  try {
    const email = lead.email.trim().toLowerCase()
    if (!email || isInternalAddress(email)) return null

    const owner = await findEmailOwner(email)
    const select = { id: true, roles: true, candidateId: true, email: true, emailVerifiedStatus: true } as const
    let person = !owner ? null : await prisma.crmPerson.findUnique({ where: { id: owner.id }, select })
    let created = false
    if (!person) {
      try {
        person = await prisma.crmPerson.create({
          data: {
            fullName: lead.name?.trim() || email,
            email,
            emails: [email],
            roles: lead.b2b ? [] : ['JOB_SEEKER'],
            emailSource: 'website_signup',
            // A business lead has no organization yet: a human should look.
            needsCompletion: !!lead.b2b,
          },
          select,
        })
        created = true
      } catch (error) {
        // Another call for the same sign-up filed this address a moment ago: use that person.
        const racer = isEmailTaken(error) ? await findEmailOwner(email) : null
        if (!racer) throw error
        person = await prisma.crmPerson.findUniqueOrThrow({ where: { id: racer.id }, select })
      }
    }
    if (!created && !lead.b2b && !person.roles.includes('JOB_SEEKER')) {
      await prisma.crmPerson.update({ where: { id: person.id }, data: { roles: { push: 'JOB_SEEKER' } } })
    }

    const body = [lead.detail && `Details: ${lead.detail}`, lead.journey && `Journey: ${lead.journey}`, lead.b2b ? 'Type: business lead' : 'Type: candidate lead']
      .filter(Boolean)
      .join('\n')
    await prisma.crmActivity
      .create({
        data: {
          type: 'NOTE',
          direction: 'INBOUND',
          personId: person.id,
          occurredAt: lead.capturedAt ?? new Date(),
          subject: `Website signup · ${lead.channel}`,
          body,
          isAutoLogged: true,
          sourceRef: `lead:${lead.channel}:${email}`,
        },
      })
      .catch((e: Prisma.PrismaClientKnownRequestError) => {
        // Already filed on an earlier capture: the unique (type, sourceRef) key says so.
        if (e?.code !== 'P2002') throw e
      })

    // An address Hunter calls risky stays off the lists (owner, 2026-11-13): pruneLists takes it off, so do not put it back.
    const risky = person.emailVerifiedStatus === 'risky' && person.email?.trim().toLowerCase() === email
    if (!lead.b2b && !risky) {
      const list = await leadList()
      await addToLists({
        email,
        personId: person.id,
        listIds: [list.id],
        addedVia: 'WEBSITE_SIGNUP',
        consentNote: `Gave their email on the site (${lead.channel}${lead.detail ? `, ${lead.detail}` : ''})`,
      })
    }

    if (created) captureServerEvent(email, 'lead_filed_in_crm', { personId: person.id, channel: lead.channel, b2b: !!lead.b2b, registered: !!person.candidateId })
    return person.id
  } catch (error) {
    console.error('Failed to file lead in CRM:', error)
    return null
  }
}
