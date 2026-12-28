import 'server-only'
import type { PrivacyTier } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { shouldSendRotationEmail } from '@/lib/email/notification-tier'
import { loadEngagementStates } from '@/lib/email/engagement'
import { rotationAllowedForEngagement } from '@/lib/email/engagement-state'
import { hasAlreadySentToday } from '@/lib/email/send-log'
import { getMarketConditions } from '@/lib/market'
import { sendMarketDigestCandidateEmail } from '@/lib/email/send-market-digest-candidate'
import { recordDigestSend, getDigestNuggets, markItemsSent } from '@/lib/admin/digest-composer'
import { sendWeeklyNewsletter } from '@/lib/newsletter/send-weekly'
import { matchNewCourses, type NewCourse } from '@/lib/learning/new-course-matches'
import { captureServerEvent } from '@/lib/posthog/server'
import { getAdviceTipForDigest } from '@/lib/advice/advice-inbox'
import { markWeeklySent, weeklyNoticedFor } from '@/lib/get-noticed/server'
import { markEmailed, relocationPromptsForEmail, type EmailPrompt } from '@/lib/regions/relocation-prompt-server'
import { markAsked, memberAsks, profileViewsFor } from '@/lib/regions/apply-confirm-server'
import { profileViewsLine } from '@/lib/regions/apply-confirm'

/** Courses added to the catalog in the week since the last Tuesday send. One narrow read a run (~10 rows, ~6 KB). */
async function loadNewCourses(): Promise<NewCourse[]> {
  try {
    return await prisma.course.findMany({
      where: { isActive: true, createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }, category: { in: ['FUNCTION_TRAINING', 'CERTIFICATION'] } },
      select: { id: true, title: true, url: true, sponsor: true, category: true, skillLevel: true, free: true, keywords: true, targetFunctions: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
  } catch (error) {
    console.error('Market Update: new courses read failed', error)
    return []
  }
}

// Tuesday — "Market Update."
export async function runMarketUpdate(introCopy: string | null, eligiblePrivacyTiers: PrivacyTier[]) {
  const eligible = await prisma.candidateProfile.findMany({
    where: {
      registrationCompletedAt: { not: null },
      isSampleData: false,
      marketDigestOptedOut: false,
      ...(eligiblePrivacyTiers.length > 0 ? { privacyTier: { in: eligiblePrivacyTiers } } : {}),
    },
    select: {
      id: true,
      userId: true,
      firstName: true,
      notificationTier: true,
      targetRoleType: true,
      primaryFunction: true,
      secondaryFunction: true,
      aiFlexibilityLevel: true,
      currentCity: true,
      currentState: true,
      targetIndustries: true,
    },
  })

  // One shared nugget for this run, same as the old cron.
  const nugget = (await getDigestNuggets('CANDIDATE', 1))[0] ?? null
  const newCourses = await loadNewCourses()
  // One job-search tip from advice@ for everyone this run (src/lib/advice). A read failure only leaves the tip out.
  const tip = await getAdviceTipForDigest().catch((error) => {
    console.error('Market Update: advice tip read failed', error)
    return null
  })

  // Members who have stopped using the product get less email (see engagement-state.ts).
  const engagement = await loadEngagementStates(eligible.map((c) => c.id))
  // "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts): a partner region hiring in the member's field, for members who
  // said they would move, at most once a week. No read at all while no partner organization has it on. Never a reason to send alone.
  const relocation = await relocationPromptsForEmail(eligible.map((c) => c.id)).catch((error) => {
    console.error('Market Update: relocation prompts failed', error)
    return new Map<string, EmailPrompt>()
  })

  let sentCount = 0
  // "Employers viewed your profile this week" lines sent this run, and the people they went to (one aggregate event at the end).
  let viewsLines = 0
  let viewsTotal = 0
  for (const candidate of eligible) {
    try {
      if (!shouldSendRotationEmail(candidate.notificationTier, 'MARKET_UPDATE')) continue
      if (!rotationAllowedForEngagement(engagement.get(candidate.id) ?? 'active', 'MARKET_UPDATE')) continue
      if (await hasAlreadySentToday(candidate.id, 'MARKET_UPDATE')) continue

      const marketConditions = await getMarketConditions({
        roleType: candidate.targetRoleType,
        primaryFunction: candidate.primaryFunction,
        city: candidate.currentCity,
        state: candidate.currentState,
        targetIndustries: candidate.targetIndustries,
      })

      // Get noticed (src/lib/get-noticed/): "Did you apply?", "Your Dossier was viewed" and the follow-up note ride on this email.
      const noticed = await weeklyNoticedFor(candidate.id, candidate.firstName)

      if (!marketConditions.dataAvailable && !nugget && !tip && !noticed) continue

      // "Did you apply?" for board Apply clicks and "Employers viewed your profile" (src/lib/regions/apply-confirm.ts). Ride along only.
      const [asks, views] = await Promise.all([memberAsks(candidate.id), profileViewsFor(candidate.id)])
      const viewsLine = profileViewsLine(views.count, views.regionName)

      // Only courses tagged for this member's field (src/lib/learning/new-course-matches.ts).
      const courses = matchNewCourses(newCourses, candidate)
      const reloc = relocation.get(candidate.id) ?? null
      const result = await sendMarketDigestCandidateEmail(candidate, marketConditions, nugget, introCopy, courses, tip, noticed?.lines ?? null, reloc?.match ?? null, { asks, viewsLine })
      if (result.sent) {
        sentCount += 1
        if (result.askedIds.length) {
          await markAsked(result.askedIds)
          captureServerEvent(candidate.userId, 'apply_confirmation_asked', { who: 'member', candidateId: candidate.id, count: result.askedIds.length })
        }
        if (result.viewsLine) {
          viewsLines += 1
          viewsTotal += views.count
        }
        if (reloc) await markEmailed(candidate.id, reloc).catch((error) => console.error('Market Update: relocation prompt mark failed', candidate.id, error))
        if (noticed) {
          await markWeeklySent(noticed.seenIds, noticed.nudgeId)
          captureServerEvent(candidate.userId, 'market_update_noticed_included', {
            candidateId: candidate.id,
            prompt: !!noticed.lines.prompt,
            trackedJobId: noticed.lines.prompt?.trackedJobId ?? null,
            seenFlagIds: noticed.seenIds,
            nudgeFlagId: noticed.nudgeId,
          })
        }
        if (courses.length > 0) {
          captureServerEvent(candidate.userId, 'market_update_course_included', {
            candidateId: candidate.id,
            courseIds: courses.map((m) => m.course.id),
            fields: courses.map((m) => m.field),
            categories: courses.map((m) => m.course.category),
          })
        }
      }
    } catch (error) {
      console.error('Market Update failed for candidate', candidate.id, error)
    }
  }

  // The same article, to people who signed up on the site without an
  // account. Its own try: a problem with that list must not undo the record
  // of what the candidates were sent.
  let newsletterSent = 0
  try {
    // The admin's intro copy is written to candidates about their target role,
    // so the newsletter uses its own.
    newsletterSent = (await sendWeeklyNewsletter(nugget, null)).sent
  } catch (error) {
    console.error('Weekly newsletter failed', error)
  }

  if (sentCount > 0 || newsletterSent > 0) {
    if (sentCount > 0) await recordDigestSend('candidate', sentCount, [nugget?.id, tip?.id].filter((id): id is string => !!id))
    if (nugget) await markItemsSent([nugget.id], 'CANDIDATE')
  }
  if (viewsLines > 0) captureServerEvent('cron', 'profile_views_line_sent', { count: viewsLines, views: viewsTotal })
  // The tip goes to candidates only (not the account-less newsletter), so it is marked sent only when a candidate got it.
  if (tip && sentCount > 0) {
    await markItemsSent([tip.id], 'CANDIDATE')
    captureServerEvent('cron', 'market_update_tip_included', { itemId: tip.id, source: tip.source, sent: sentCount })
  }

  return { checked: eligible.length, sent: sentCount, newsletterSent }
}
