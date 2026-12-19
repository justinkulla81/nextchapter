import 'server-only'
import { prisma } from '@/lib/prisma'
export { hireabilityFirst, HIREABILITY_PATH } from '@/lib/onboarding/hireability-shared'

/**
 * Marks a profile as on the hireability flow (owner decision 2026-12-19): résumé first, no questions before the account, the
 * score on the first login. Sets assessmentComplete the way one-click membership does (markJoinedWithResume), because the
 * account step and registration both wait on it; the questions are asked afterwards, from the account, to make the score more
 * accurate. entry stays market_reality so the résumé is read and scored as the Market Reality assessment.
 */
export async function markHireabilityFirst(profileId: string): Promise<void> {
  const at = JSON.stringify(new Date().toISOString())
  await prisma.$executeRaw`
    UPDATE "CandidateProfile"
    SET "journeyDetails" = jsonb_set(
          jsonb_set(COALESCE("journeyDetails", '{}'::jsonb), '{hireabilityFirstAt}', COALESCE("journeyDetails"->'hireabilityFirstAt', ${at}::jsonb)),
          '{entry}', '"market_reality"'::jsonb),
        "assessmentComplete" = true
    WHERE "id" = ${profileId} AND "registrationCompletedAt" IS NULL`
}
