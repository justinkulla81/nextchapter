'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { prisma } from '@/lib/prisma'
import { getOrCreateCandidateProfile } from '@/lib/profile'
import { captureServerEvent } from '@/lib/posthog/server'
import { readSkillLevels } from '@/lib/profile/skill-matrix'
import { captureMatchBaseline } from '@/lib/personalization/match-snapshot'
import { refreshCurrentMatches } from '@/lib/applications/skill-snapshot-data'
import { answerGap } from '@/lib/skills/gap-answers'
import { CLAIM_KINDS, claimOf, type ClaimKind } from '@/lib/skills/claim'

export type GapAnswerResult = { ok: true } | { ok: false; error: string }

/**
 * "Do you have this?" on a skill the member's best-fit jobs ask for. "have" adds it to their skills, "build" to what they
 * want to learn, null takes the answer back. Reads and writes their own profile row.
 */
export async function answerSkillGap(input: { skill: string; answer: ClaimKind | null; employers: number }): Promise<GapAnswerResult> {
  const skill = typeof input.skill === 'string' ? input.skill.trim() : ''
  if (!skill || skill.length > 80 || (input.answer !== null && !CLAIM_KINDS.includes(input.answer))) {
    return { ok: false, error: 'That answer could not be saved. Reload the page and try again.' }
  }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Your session ended. Sign in again, then answer this one.' }

  try {
    const profile = await getOrCreateCandidateProfile(user.id)
    await captureMatchBaseline(profile)
    const before = { have: profile.confirmedSkillsHave, build: profile.skillsToBuild, levels: readSkillLevels(profile.skillLevels) }
    const after = answerGap(before, skill, input.answer)
    await prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { confirmedSkillsHave: after.have, skillsToBuild: after.build, skillLevels: after.levels },
    })
    const previous = claimOf(before, skill)
    // Their applications' match changes only when what they have changes.
    if (input.answer === 'have' || previous === 'have') await refreshCurrentMatches(profile.id).catch(() => 0)
    captureServerEvent(profile.id, 'skill_gap_answered', { skill, answer: input.answer ?? 'undone', previous, employers: Number(input.employers) || 0, source: 'close_the_gaps' })
  } catch (error) {
    console.error('Could not save a skill gap answer', error)
    return { ok: false, error: 'That did not save. Try again in a moment.' }
  }
  for (const path of ['/dashboard/strengths', '/dashboard/learning', '/dashboard/search-strategy', '/dashboard/skills-assessments']) revalidatePath(path)
  return { ok: true }
}
