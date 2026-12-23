'use server'

import { createClient } from '@/lib/supabase/server'
import { prisma } from '@/lib/prisma'
import { selfJoinFields } from '@/lib/workforce/member-anonymity'
import { captureServerEvent } from '@/lib/posthog/server'
import { livePartnerFor, savePromptState } from '@/lib/regions/relocation-prompt-server'
import { isPromptSource, notInterested, optedIn, promptStateOf, snoozed, type PromptSource } from '@/lib/regions/relocation-prompt'
import { relocationIntentOf, type Intent } from '@/lib/regions/relocation-intent'
import { regionBySlug } from '@/lib/regions/regions'

// "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts): Not now, Not interested in <region>, and Let <org> help with my
// move. Each writes only the member's own relocationPrompts key; the third also adds them to the organization's list, which they
// asked for, and sends them to its privacy choices.

async function me() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || user.is_anonymous) return null
  const profile = await prisma.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true, firstName: true, lastName: true, journeyDetails: true, targetFunction: true, primaryFunction: true } })
  return profile ? { user, profile } : null
}

const sourceOf = (s: unknown): PromptSource => (isPromptSource(s) ? s : 'home')
const props = (region: string, orgId: string | null, source: PromptSource, occupation: string | null) => ({ region, orgId, source, occupation })
const fieldOf = (p: { targetFunction: string | null; primaryFunction: string | null }) => p.targetFunction ?? p.primaryFunction ?? null

/** "Not now": nothing suggested for a week. */
export async function snoozeRelocationPrompt(region: string, source: string): Promise<{ ok: boolean }> {
  const m = await me()
  if (!m || !regionBySlug(region)) return { ok: false }
  await savePromptState(m.profile.id, snoozed(promptStateOf(m.profile.journeyDetails), region))
  const partner = await livePartnerFor(region)
  captureServerEvent(m.profile.id, 'relocation_prompt_dismissed', { ...props(region, partner?.id ?? null, sourceOf(source), fieldOf(m.profile)), reason: 'not_now' })
  return { ok: true }
}

/** "Not interested in <region>": never suggested again. */
export async function notInterestedInRegion(region: string, source: string): Promise<{ ok: boolean }> {
  const m = await me()
  if (!m || !regionBySlug(region)) return { ok: false }
  await savePromptState(m.profile.id, notInterested(promptStateOf(m.profile.journeyDetails), region))
  const partner = await livePartnerFor(region)
  captureServerEvent(m.profile.id, 'relocation_prompt_dismissed', { ...props(region, partner?.id ?? null, sourceOf(source), fieldOf(m.profile)), reason: 'not_interested' })
  return { ok: true }
}

export type OptInResult = { ok: true; next: string } | { ok: false; error: string }

/**
 * "Let <org> help with my move": the member joins the organization's list (as the Come home sign-up does for a signed-in member),
 * their plan to move is saved for the region (so the mover check-ins follow up), and they go to its privacy choices. The organization
 * sees nothing more than their name and email until they choose there (a chamber or EDO: not even that, they join anonymous,
 * src/lib/workforce/member-anonymity.ts). Its feed hears about the first one, never by name.
 */
export async function optInToRegion(region: string, source: string, intent: string): Promise<OptInResult> {
  const m = await me()
  const email = m?.user.email?.trim().toLowerCase()
  if (!m || !email) return { ok: false, error: 'Sign in again, then press the button once more.' }
  const partner = await livePartnerFor(region)
  if (!partner) return { ok: false, error: 'This region is not taking new requests right now. Nothing was shared.' }
  const plan: Intent = intent === 'yes' ? 'yes' : 'maybe'
  const inst = await prisma.institution.findUnique({ where: { id: partner.id }, select: { id: true, slug: true, isDemo: true, orgType: true } })
  if (!inst || inst.isDemo) return { ok: false, error: 'This region is not taking new requests right now. Nothing was shared.' }

  let member = await prisma.institutionMember.findFirst({ where: { institutionId: inst.id, email }, select: { id: true, candidateId: true, status: true } })
  if (member?.status === 'OPTED_OUT') return { ok: false, error: `You asked ${partner.name} not to contact you before. Write to it directly if you have changed your mind.` }
  if (!member) {
    member = await prisma.institutionMember.create({
      data: { institutionId: inst.id, email, firstName: m.profile.firstName || null, lastName: m.profile.lastName || null, affiliation: 'PARTICIPANT', matchMethod: 'MANUAL', isSampleData: false, ...selfJoinFields(inst.orgType, 'suggested') },
      select: { id: true, candidateId: true, status: true },
    })
  }

  // The plan to move: written for this region unless the member already gave an answer for another region (that one is kept).
  const current = relocationIntentOf(m.profile.journeyDetails)
  if (!current || current.region === region) {
    const answer = JSON.stringify({ region, intent: plan, timing: current?.timing ?? null, household: current?.household ?? null, livedBefore: current?.livedBefore ?? null, source: 'campaign', at: new Date().toISOString() })
    await prisma.$executeRaw`UPDATE "CandidateProfile" SET "journeyDetails" = jsonb_set(COALESCE("journeyDetails", '{}'::jsonb), '{relocationIntent}', ${answer}::jsonb, true) WHERE id = ${m.profile.id}`
  }
  await savePromptState(m.profile.id, optedIn(promptStateOf(m.profile.journeyDetails), region, inst.id))
  captureServerEvent(m.profile.id, 'relocation_prompt_opted_in', { ...props(region, inst.id, sourceOf(source), fieldOf(m.profile)), memberId: member.id, intent: plan })

  try {
    const { notifyOrg } = await import('@/lib/notifications/org-notifications')
    await notifyOrg(inst.id, {
      kind: 'suggested_relocation',
      title: 'First job seeker from NextChapter asked for your help moving',
      body: `Someone who saw your region suggested on NextChapter asked for help with a move. Their privacy choices decide what you see.`,
      href: '/workforce-hub/board?r=campaign',
      dedupeKey: `suggested_relocation_first:${inst.id}`,
    })
  } catch (e) {
    console.error('[relocation-prompt] feed notice failed', e instanceof Error ? e.message : e)
  }

  const claimed = member.candidateId && (member.status === 'CLAIMED' || member.status === 'ACTIVE')
  return { ok: true, next: claimed ? `/i/${inst.slug}/candidate` : `/i/${inst.slug}/welcome` }
}
