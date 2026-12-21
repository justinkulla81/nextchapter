import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { visibleMemberSql } from '@/lib/plans/visible-members'
import { labelOf, relocationForOrg, relocationIntentOf, TIMINGS } from '@/lib/regions/relocation-intent'
import { introStatusFor } from '@/lib/higher-ed/employers'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import type { TalentPerson } from './pro-tools-rules'

// Talent search (Hiring plan and up, owner 2026-12-21): the organization's people who chose to share their Dossier with
// employers (SHARE_DOSSIER_WITH_EMPLOYERS, read through private.v_employer_dossiers, the same opt-in as the Hiring tab's shared
// Dossiers), with their field, level and where they live from their own profile. Someone in confidential search mode is left out.
// "Moving here" shows only for a person whose newest SHARE_NEEDS choice is on (relocationForOrg), the rule for showing a person's
// move answer to an organization by name. Contact is the existing intro request: their email shows only after they accept.
//
// Data use: one bounded read per Talent search view: at most TALENT_TAKE narrow rows (~400 B each, the move answer only), plus the
// company's intro statuses for those ids. Tens of views a day: well under 0.01 GB a day.

const TALENT_TAKE = 300

type Raw = {
  memberId: string
  firstName: string | null
  lastName: string | null
  dossierSummary: string | null
  primaryFunction: string | null
  targetFunction: string | null
  highestLevelReached: string | null
  currentCity: string | null
  currentState: string | null
  openToRelocation: boolean | null
  reloc: unknown
  sharesNeeds: boolean | null
}

export type TalentRow = TalentPerson & { intro: { status: string; email: string | null } | null }

export async function talentPool(ctx: WorkspaceContext, employerProfileId: string | null): Promise<TalentRow[]> {
  let rows: Raw[] = []
  try {
    rows = await prisma.$queryRaw<Raw[]>(Prisma.sql`
      SELECT d."memberId", d."firstName", d."lastName", d."dossierSummary",
             c."primaryFunction", c."targetFunction", c."highestLevelReached", c."currentCity", c."currentState", c."openToRelocation",
             c."journeyDetails"->'relocationIntent' AS reloc,
             (SELECT ic.granted FROM "InstitutionConsent" ic WHERE ic."memberId" = d."memberId" AND ic.scope = 'SHARE_NEEDS'
               ORDER BY ic."changedAt" DESC LIMIT 1) AS "sharesNeeds"
      FROM private.v_employer_dossiers d
      JOIN "InstitutionMember" m ON m.id = d."memberId"
      LEFT JOIN "CandidateProfile" c ON c.id = m."candidateId"
      WHERE d."institutionId" = ${ctx.institution.id} AND COALESCE(c."confidentialSearchMode", false) = false
        ${await visibleMemberSql(ctx, Prisma.sql`d."memberId"`)}
      ORDER BY d."lastName" NULLS LAST, d."firstName" NULLS LAST
      LIMIT ${TALENT_TAKE}`)
  } catch (err) {
    console.error('[talent-search] read failed', err)
    return []
  }
  const status = employerProfileId && rows.length ? await introStatusFor(employerProfileId, rows.map((r) => r.memberId)) : new Map()
  return rows.map((r) => {
    const move = relocationForOrg(relocationIntentOf(r.reloc ? { relocationIntent: r.reloc } : null), r.sharesNeeds === true)
    const moving = !!move && (move.intent === 'yes' || move.intent === 'maybe')
    return {
      memberId: r.memberId,
      name: [r.firstName, r.lastName].filter(Boolean).join(' ') || 'Name not given',
      field: r.targetFunction || r.primaryFunction || null,
      level: r.highestLevelReached || null,
      city: r.currentCity,
      state: r.currentState,
      summary: r.dossierSummary,
      movingHere: moving,
      movingWhen: moving ? labelOf(TIMINGS, move!.timing) : null,
      openToRelocation: r.openToRelocation === true,
      intro: status.get(r.memberId) ?? null,
    }
  })
}
