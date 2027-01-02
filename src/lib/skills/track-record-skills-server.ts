import 'server-only'
import { cache } from 'react'
import { prisma } from '@/lib/prisma'
import { TRACK_RECORD_SKILL_SELECT, trackRecordSkills } from '@/lib/skills/track-record-skills'

/** Skills the member's Track Record proves: one indexed row, three short columns, once per request. Empty if it cannot be read. */
export const loadProvenSkills = cache(async (candidateId: string): Promise<string[]> => {
  try {
    return trackRecordSkills(await prisma.trackRecordResponse.findUnique({ where: { candidateId }, select: TRACK_RECORD_SKILL_SELECT }))
  } catch (error) {
    console.error('Track Record skills unavailable for', candidateId, error)
    return []
  }
})
