import 'server-only'

import { prisma } from '@/lib/prisma'
import { US_STATES } from '@/lib/constants/us-states'
import { REGIONS } from '@/lib/regions/regions'
import { regionForOrg } from '@/lib/regions/region-org'
import type { SignupAudience } from './signup-audience'

/** The state the ties question asks about: the main state of the organization's region, or null without a region. */
export function tiesStateOf(inst: { slug: string; enabledFeatures: unknown }): { code: string; name: string } | null {
  const region = REGIONS.find((r) => r.ownerSlug === inst.slug) ?? regionForOrg(inst.enabledFeatures)
  return region ? US_STATES.find((s) => s.code === region.primaryState) ?? null : null
}

/**
 * Saves the answers on the profile (journeyDetails.audience), merged in one statement so nothing else on journeyDetails changes.
 * Only answered questions are written: an unanswered one leaves an earlier answer as it was. Data use: one ~200 B update.
 */
export async function saveSignupAudience(candidateId: string, a: SignupAudience): Promise<void> {
  const patch: Record<string, unknown> = { at: new Date().toISOString() }
  if (a.military) patch.military = a.military
  if (a.ties.length) {
    patch.ties = a.ties
    patch.tiesState = a.tiesState
  }
  await prisma.$executeRaw`
    update "CandidateProfile"
    set "journeyDetails" = (case when jsonb_typeof("journeyDetails") = 'object' then "journeyDetails" else '{}'::jsonb end)
      || jsonb_build_object('audience', (case when jsonb_typeof("journeyDetails"->'audience') = 'object' then "journeyDetails"->'audience' else '{}'::jsonb end) || ${JSON.stringify(patch)}::jsonb)
    where id = ${candidateId}`
}

