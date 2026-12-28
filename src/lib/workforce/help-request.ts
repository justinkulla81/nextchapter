// "Let <org> see my name and follow up with me" (owner, 2026-12-23): the member's choice, at the welcome step or later on Privacy & sharing.
// It writes the consent history row (SHARE_NAME) and the member row's anonymous flag (src/lib/workforce/member-anonymity.ts). Ticking it
// when they said they are moving here opens a Relocator case (source CAMPAIGN, the campaign link they came through), which puts it on
// the organization's Home "Needs you" list and its feed. Fail-soft: a problem with the case never undoes the choice.
//
// Data use: per choice, one member read (~1 KB with the profile's journey fields), one consent insert, one update, and at most one
// case lookup and insert. A few a day.

import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { relocationIntentOf } from '@/lib/regions/relocation-intent'
import { readCampaignLinks } from '@/lib/workforce/edo-reports'
import { nameChoiceFields, offersNameChoice } from './member-anonymity'
import { describeRelocator } from './relocators-core'

const MOVING = new Set(['yes', 'maybe'])

/** Whether the person said they are moving here: on this step, in their saved plan to move, or as their journey. */
export function saysMoving(args: { intentNow: string | null; journeyDetails: unknown; journey: string | null }): boolean {
  if (args.intentNow) return MOVING.has(args.intentNow)
  const saved = relocationIntentOf(args.journeyDetails)
  if (saved) return MOVING.has(saved.intent)
  return args.journey === 'EXPLORING_MOVE'
}

/**
 * Save the member's choice. Returns whether a Relocator case was opened. `intentNow` is the "Moving here?" answer on the same step,
 * when they gave one; `campaignLink` the link they came through.
 */
export async function setNameChoice(args: { memberId: string; share: boolean; source: 'welcome' | 'privacy'; distinctId: string; intentNow?: string | null; campaignLink?: string | null }): Promise<{ ok: boolean; caseId: string | null }> {
  const m = await prisma.institutionMember.findUnique({
    where: { id: args.memberId },
    select: {
      id: true, institutionId: true, email: true, firstName: true, lastName: true, joinedVia: true, anonymous: true,
      institution: { select: { orgType: true, enabledFeatures: true } },
      candidate: { select: { currentCity: true, currentState: true, targetFunction: true, primaryFunction: true, journey: true, journeyDetails: true } },
    },
  })
  if (!m || !offersNameChoice(m, m.institution.orgType)) return { ok: false, caseId: null }
  await prisma.institutionConsent.create({ data: { memberId: m.id, scope: 'SHARE_NAME', granted: args.share, source: args.source === 'welcome' ? 'CLAIM' : 'MEMBER' } })
  await prisma.institutionMember.update({ where: { id: m.id }, data: nameChoiceFields(args.share) })
  captureServerEvent(args.distinctId, 'member_help_consent_set', { institutionId: m.institutionId, memberId: m.id, on: args.share, source: args.source, joinedVia: m.joinedVia })
  // The state grant's permission to follow up (grant-leads.ts): the same choice, under the name the lead count uses.
  captureServerEvent(args.distinctId, 'follow_up_consent_set', { institutionId: m.institutionId, memberId: m.id, on: args.share, source: args.source })
  if (!args.share) return { ok: true, caseId: null }
  const moving = saysMoving({ intentNow: args.intentNow ?? null, journeyDetails: m.candidate?.journeyDetails ?? null, journey: m.candidate?.journey ?? null })
  if (!moving) return { ok: true, caseId: null }
  const caseId = await openHelpRequestCase(m, args.campaignLink ?? null, args.distinctId).catch((e) => {
    console.error('[help-request] case', e instanceof Error ? e.message : e)
    return null
  })
  return { ok: true, caseId }
}

type MemberForCase = {
  id: string; institutionId: string; email: string; firstName: string | null; lastName: string | null; joinedVia: string | null
  institution: { enabledFeatures: unknown }
  candidate: { currentCity: string | null; currentState: string | null; targetFunction: string | null; primaryFunction: string | null; journeyDetails: unknown } | null
}

async function openHelpRequestCase(m: MemberForCase, campaignLink: string | null, distinctId: string): Promise<string | null> {
  // One open case per person: a second tick (off, then on) does not open another.
  const open = await prisma.relocatorHandoff.findFirst({ where: { institutionId: m.institutionId, status: { not: 'CLOSED' }, OR: [{ memberId: m.id }, { email: m.email }] }, select: { id: true } })
  if (open) return null
  const label = campaignLink ? (readCampaignLinks(m.institution.enabledFeatures).find((l) => l.key === campaignLink)?.label ?? null) : null
  const c = m.candidate
  const field = c?.targetFunction ?? c?.primaryFunction ?? null
  const movingFrom = c?.currentCity ? [c.currentCity, c.currentState].filter(Boolean).join(', ') : null
  const timing = relocationIntentOf(c?.journeyDetails ?? null)?.timing ?? null
  const sourceName = label ? `their own help request through “${label}”` : 'their own help request'
  const name = [m.firstName, m.lastName].filter(Boolean).join(' ') || m.email
  const at = new Date().toISOString()
  const created = await prisma.relocatorHandoff.create({
    data: {
      institutionId: m.institutionId, source: 'CAMPAIGN', sourceName, flaggedBy: m.email, name, email: m.email, field, movingFrom, timing: timing ?? null,
      note: label ? `Came through the campaign link “${label}” (${campaignLink}).` : null, memberId: m.id,
      log: [{ at, by: m.email, kind: 'FLAGGED', text: `Asked for help when they joined${label ? `, through “${label}”` : ''}` }] as Prisma.InputJsonValue,
    },
    select: { id: true },
  })
  captureServerEvent(distinctId, 'relocator_case_opened_from_signup', { institutionId: m.institutionId, memberId: m.id, relocatorId: created.id, campaignLink, joinedVia: m.joinedVia, hasField: !!field })
  const d = describeRelocator({ field, movingFrom, timing })
  const { notifyRelocatorIntro } = await import('@/lib/notifications/org-feed-sources')
  await notifyRelocatorIntro(m.institutionId, {
    requestId: created.id,
    title: `${name} asked for help moving here`,
    body: `${d.charAt(0).toUpperCase()}${d.slice(1)}${label ? `, through your link “${label}”` : ''}. Match them to open jobs or introduce them to an employer.`,
    href: `/hub/relocators#relocator-${created.id}`,
  }).catch(() => false)
  return created.id
}
