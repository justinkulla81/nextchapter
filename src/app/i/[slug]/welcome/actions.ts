'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/supabase/get-current-user'
import { completeJoin, findMemberByEmail, findMemberByToken } from '@/lib/higher-ed/join'
import { captureServerEvent } from '@/lib/posthog/server'
import { markPartnerJoined } from '@/lib/workforce/household'
import { CAMPAIGN_COOKIE, campaignFromCookie } from '@/lib/workforce/edo-reports'
import { notifyMemberJoined } from '@/lib/notifications/org-feed-sources'
import { startRapidOnboarding } from '@/lib/workforce/rapid-onboarding'
import { cameHomeVia, notifyAlumSignedUp, saveComeHomeAnswers } from '@/lib/alumni/come-home-server'
import { INTENTS, type Intent } from '@/lib/regions/relocation-intent'
import { setNameChoice } from '@/lib/workforce/help-request'
import { staffName } from '@/lib/workforce/member-anonymity'
import { answeredAudience, audienceFromForm } from '@/lib/workforce/signup-audience'
import { saveSignupAudience, tiesStateOf } from '@/lib/workforce/signup-audience-server'

export async function completeWelcome(slug: string, token: string | null, _prev: { error?: string } | null, formData: FormData): Promise<{ error?: string }> {
  const user = await getCurrentUser()
  if (!user?.email) redirect(`/auth/login?next=${encodeURIComponent(`/i/${slug}/welcome`)}`)
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { id: true, slug: true, orgType: true, name: true, enabledFeatures: true } })
  if (!inst) return { error: 'This college isn’t on NextChapter.' }

  // The token's member must be this login; without a token, the login email
  // must be on the roster.
  const byToken = token ? await findMemberByToken(slug, token) : null
  const member = byToken && byToken.email === user.email.toLowerCase() ? byToken : await findMemberByEmail(inst.id, user.email)
  if (!member) return { error: 'We couldn’t find this email on the list. Ask the organization that invited you to add it.' }

  const yes = (k: string) => formData.get(k) === 'yes'
  const choices = {
    shareOutcome: yes('shareOutcome'),
    shareSearchDetail: yes('shareSearchDetail'),
    takeCalls: formData.get('takeCalls') === 'on',
    ...(inst.orgType !== 'COLLEGE' ? { shareDossier: yes('shareDossier') } : {}),
  }
  const { candidateId } = await completeJoin({ member, userId: user.id, choices })
  // A partner who signed up on a participant's household link: the household is complete (src/lib/workforce/household.ts).
  const household = await markPartnerJoined(member.id)
  if (household) captureServerEvent(candidateId, 'household_partner_joined', { institutionId: inst.id, slug, memberId: member.id })
  // Credited to the campaign link they came in through (Workforce Hub › Reports › Campaign report), when there is one.
  const cookieLink = campaignFromCookie((await cookies()).get(CAMPAIGN_COOKIE)?.value, slug)
  // A college's Come home alum (src/lib/alumni/come-home.ts): credited to the college's link even when they came by its invitation,
  // and tagged with the college only on their yes. Fail-soft: a problem here never blocks the join.
  const via = inst.orgType !== 'COLLEGE' ? await cameHomeVia(inst.id, member.id, cookieLink).catch(() => null) : null
  const campaignLink = cookieLink ?? via?.key ?? null
  const countForCollege = !!via && formData.get('countForCollege') === 'yes'
  if (via) {
    const raw = formData.get('relocIntent')
    const intent = INTENTS.some((i) => i.value === raw) ? (raw as Intent) : null
    await saveComeHomeAnswers({ candidateId, institutionId: inst.id, orgSlug: slug, orgName: inst.name, partnerId: via.partnerId, count: countForCollege, intent }).catch((err) => console.error('[welcome] come home', err))
    captureServerEvent(candidateId, 'come_home_alum_joined', { institutionId: inst.id, partnerId: via.partnerId, campaignLink: via.key, counted: countForCollege, intent })
    if (countForCollege) await notifyAlumSignedUp(inst.id, via.partnerId, via.college).catch((err) => console.error('[welcome] alumni feed', err))
  }
  // "Let <org> see my name and follow up with me": offered only to people who joined a chamber or EDO through a link; off unless ticked. On, with
  // "moving here", it opens a Relocator case. Fail-soft: the join never fails over it.
  const row = await prisma.institutionMember.findUnique({ where: { id: member.id }, select: { joinedVia: true, anonymous: true } }).catch(() => null)
  let anonymous = !!row?.anonymous
  if (row?.joinedVia && inst.orgType !== 'COLLEGE') {
    const share = formData.get('shareName') === 'yes'
    const rawIntent = formData.get('relocIntent')
    const intentNow = typeof rawIntent === 'string' && INTENTS.some((i) => i.value === rawIntent) ? rawIntent : null
    const r = await setNameChoice({ memberId: member.id, share, source: 'welcome', distinctId: candidateId, intentNow, campaignLink }).catch((err) => {
      console.error('[welcome] name choice', err)
      return null
    })
    if (r?.ok) anonymous = !share
    // The two optional audience questions (signup-audience.ts) and the campaign link, for the state grant report's leads. Fail-soft.
    const audience = audienceFromForm((k) => formData.get(k), tiesStateOf(inst)?.code ?? null)
    if (answeredAudience(audience)) {
      await saveSignupAudience(candidateId, audience).catch((err) => console.error('[welcome] audience', err))
      captureServerEvent(candidateId, 'signup_audience_answered', { institutionId: inst.id, memberId: member.id, military: audience.military, ties: audience.ties, tiesState: audience.tiesState })
    }
    if (campaignLink) await prisma.institutionMember.update({ where: { id: member.id }, data: { campaignLink } }).catch((err) => console.error('[welcome] campaign link', err))
  }
  captureServerEvent(candidateId, 'he_member_joined', { institutionId: inst.id, slug, viaToken: !!byToken, ...choices, ...(campaignLink ? { campaignLink } : {}), ...(countForCollege ? { alumniOf: via!.partnerId } : {}) })
  // The organization's "What's happening" feed (and the campaign link's sign-up milestones).
  if (inst.orgType !== 'COLLEGE') await notifyMemberJoined(inst.id, { memberId: member.id, firstName: staffName({ anonymous, firstName: member.firstName }), campaignLink }).catch((err) => console.error('[welcome] org feed', err))
  // Came in through a layoff (a rapid response sign-up or roster): the question flow, with the layoff already answered, starts
  // at the résumé (docs/onboarding-flow.md). Fail-soft: a problem here still lands them in the portal.
  const rapidResponseId = await startRapidOnboarding({ candidateId, memberId: member.id, email: user.email }).catch((err) => {
    console.error('[welcome] rapid onboarding', err)
    return null
  })
  if (rapidResponseId) {
    captureServerEvent(candidateId, 'rapid_onboarding_started', { rapidResponseId, institutionId: inst.id, slug, viaToken: !!byToken })
    redirect('/onboarding')
  }
  redirect('/dashboard')
}
