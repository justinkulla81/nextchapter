import 'server-only'
import { prisma } from '@/lib/prisma'
import { computePriority, bestWarmPath, priorityWhy, warmPathFromContacts, type ScoreInput } from '@/lib/crm/scoring'
import { pitchConstraints, pitchOffers, PITCH_PIPELINES } from '@/lib/crm/pitch'
import { inStateScope, kindsForOrg, matchesOrgKinds, nextCloseAmong, type ApplicantKind, type Eligibility } from '@/lib/funding-opportunities/eligibility'
import { loadOutplacementInputs } from '@/lib/crm/outplacement-inputs'
import { scoreOutplacementLead } from '@/lib/crm/outplacement-score'
import { recomputeLeadScores, type LeadScoreRun } from '@/lib/crm/lead-score/load'

// Recomputes every CRM priority score, nightly (the crm-scores cron). Owner, 2026-12-03: "rankings are accurate". Until now this
// lived only in scripts/crm/recompute-scores.ts, which nothing ran: on Dec 3, 83% of people and 88% of opportunities had never been
// scored and the rest dated from Nov 20. It also missed what makes a person urgent: their follow-up date and next meeting were never
// passed as deadlines, and a reply did not count. Each score is stored with its reasons in words (priorityWhy) so a ranking can be
// checked at a glance.
//
// Opportunities in the Workforce opportunities pipeline keep their own rank (src/lib/workforce/initiatives-core.ts scoreInitiative),
// which this never overwrites. A hand-set priorityOverride still wins at read time.
//
// Data: open opportunities (~5k) with their organization's people's dates, all people (~22k narrow rows with their affiliations),
// the inbound-email dates grouped by person, about 30 MB a run, once a night. Then the stored workforce initiatives are re-ranked
// (rescoreStoredInitiatives, ~1k rows with their contacts, ~3 MB) so a scoring change reaches them without new research.
//
// Outplacement leads get their own score (outplacement-score.ts: immediate need, size, stakeholders, the local workforce board's
// money, leadership and market data, the same buyer more than once, white-collar roles, backlash). Its inputs (outplacement-inputs.ts) add ~5k narrow notice rows, ~3k companies, the last 120 days of
// layoff headlines for those employers and ~600 boards: about 2 MB more a run.

const WORKFORCE_PIPELINE = 'workforce_opportunities'
const OUTPLACEMENT_PIPELINE = 'outplacement'
const ORG_INHERITANCE = 0.9
const COLLEGE_WEIGHT = 0.6
const CHUNK = 1000

/** Writes the worked-out pitch (what we sell, what stands in the way) on leads nobody has edited by hand. */
export async function writePitches(rows: { id: string; offers: string[]; constraints: string[] }[]): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const c = rows.slice(i, i + CHUNK)
    // Arrays of arrays do not unnest pairwise in Postgres, so each list travels as one joined string.
    const ids = c.map((r) => r.id), offers = c.map((r) => r.offers.join('|')), cons = c.map((r) => r.constraints.join('|'))
    await prisma.$executeRaw`UPDATE "CrmOpportunity" t
      SET "pitchOffers" = CASE WHEN u.o = '' THEN '{}'::text[] ELSE string_to_array(u.o, '|') END,
          "pitchConstraints" = CASE WHEN u.c = '' THEN '{}'::text[] ELSE string_to_array(u.c, '|') END,
          "pitchSetBy" = 'AUTO'
      FROM unnest(${ids}::text[], ${offers}::text[], ${cons}::text[]) AS u(id, o, c)
      WHERE t.id = u.id AND t."pitchSetBy" IS DISTINCT FROM 'HAND'`
  }
}

export interface ScoresResult { opportunities: number; people: number; organizations: number; ms: number; lead: LeadScoreRun | null }

const earliest = (...ds: (Date | null | undefined)[]) => ds.filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0] ?? null

export async function recomputeCrmScores(opts: { now?: Date; commit?: boolean } = {}): Promise<ScoresResult & { top: { title: string; score: number; why: string }[] }> {
  const started = Date.now()
  const now = opts.now ?? new Date()
  const commit = opts.commit ?? true

  const stageMax = new Map<string, number>()
  for (const p of await prisma.crmPipeline.findMany({ select: { id: true, stages: { select: { sortOrder: true } } } })) {
    stageMax.set(p.id, Math.max(...p.stages.map((s) => s.sortOrder), 1))
  }
  const workforce = await prisma.crmPipeline.findUnique({ where: { key: WORKFORCE_PIPELINE }, select: { id: true } })

  type OpenGrant = { eligibility: Eligibility; applicantKinds: ApplicantKind[]; states: string[]; closesAt: Date | null }
  let openGrants: OpenGrant[] = []
  try {
    openGrants = await prisma.$queryRaw<OpenGrant[]>`
      SELECT "eligibility", "applicantKinds", "states", "closesAt" FROM "FundingOpportunity"
      WHERE "audience" = 'CUSTOMERS' AND "closesAt" IS NOT NULL AND "closesAt" >= ${now}`
  } catch { openGrants = [] }
  const boardNames = new Set((await prisma.workforceBoard.findMany({ select: { name: true } })).map((b) => b.name.toLowerCase()))
  const fundingFor = (org: { name: string; orgTypes: string[]; usState: string | null } | null | undefined): Date | null => {
    if (!org) return null
    const kinds = kindsForOrg({ orgTypes: org.orgTypes, name: org.name, inBoardDirectory: boardNames.has(org.name.toLowerCase()) })
    return kinds.length ? nextCloseAmong(openGrants.filter((g) => matchesOrgKinds({ eligibility: g.eligibility, kinds: g.applicantKinds }, kinds) && inStateScope(g.states ?? [], org.usState)), now) : null
  }

  // ── opportunities ──
  const opps = await prisma.crmOpportunity.findMany({
    where: { outcome: 'OPEN', ...(workforce ? { pipelineId: { not: workforce.id } } : {}) },
    select: {
      id: true, title: true, orgId: true, pipelineId: true, leadQuality: true, eligibility: true,
      nextStepDueAt: true, committedFollowUpAt: true, createdAt: true, primaryPersonId: true, pitchSetBy: true,
      pipeline: { select: { key: true } },
      stage: { select: { sortOrder: true } },
      org: {
        select: {
          name: true, orgTypes: true, usState: true, companyId: true,
          investorProfile: { select: { preconditionLeadTimeDays: true, preconditions: true } },
          deadlines: { where: { dueAt: { not: null } }, orderBy: { dueAt: 'asc' }, take: 1, select: { dueAt: true } },
          affiliations: { select: { personId: true, person: { select: { connectedAt: true, lastTouchedAt: true } } } },
          introPathsAsTarget: { select: { strength: true, status: true } },
        },
      },
      activities: { orderBy: { occurredAt: 'desc' }, take: 1, select: { occurredAt: true } },
    },
  })
  const outplacementIn = await loadOutplacementInputs(
    opps.filter((o) => o.pipeline.key === OUTPLACEMENT_PIPELINE && o.orgId).map((o) => ({ orgId: o.orgId!, companyId: o.org?.companyId ?? null })), now)
  const oppUpdates = opps.map((o) => {
    const contacts = o.org?.affiliations.map((a) => a.person) ?? []
    const lastTouched = o.activities[0]?.occurredAt ?? contacts.map((c) => c.lastTouchedAt).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null
    const input: ScoreInput = {
      quality: o.leadQuality, eligibility: o.eligibility,
      warmPath: bestWarmPath(contacts, o.org?.introPathsAsTarget ?? []),
      nextDueAt: earliest(o.org?.deadlines[0]?.dueAt, o.nextStepDueAt),
      fundingCloseAt: fundingFor(o.org),
      committedFollowUpAt: o.committedFollowUpAt,
      stageProgress: o.stage.sortOrder / (stageMax.get(o.pipelineId) ?? 1),
      preconditionLeadTimeDays: o.org?.investorProfile?.preconditionLeadTimeDays ?? null,
      contactCount: new Set([...(o.org?.affiliations.map((a) => a.personId) ?? []), ...(o.primaryPersonId ? [o.primaryPersonId] : [])]).size,
      lastTouchedAt: lastTouched, createdAt: o.createdAt, now,
    }
    const b = computePriority(input)
    const op = o.pipeline.key === OUTPLACEMENT_PIPELINE && o.orgId ? outplacementIn.get(o.orgId) : undefined
    const out = op ? scoreOutplacementLead({
      ...op, quality: o.leadQuality, nextStepDueAt: o.nextStepDueAt, committedFollowUpAt: o.committedFollowUpAt,
      warmPath: input.warmPath, contactCount: input.contactCount ?? 0, now,
    }) : null
    const pitchIn = {
      pipelineKey: o.pipeline.key, text: `${o.title} ${o.org?.name ?? ''}`, eligibility: o.eligibility,
      preconditions: o.org?.investorProfile?.preconditions, preconditionLeadTimeDays: o.org?.investorProfile?.preconditionLeadTimeDays,
      deadline: o.org?.deadlines[0]?.dueAt ?? null, contactCount: input.contactCount ?? 0, now,
    }
    const pitch = o.pitchSetBy === 'HAND' || !(PITCH_PIPELINES as readonly string[]).includes(o.pipeline.key)
      ? null : { offers: pitchOffers(pitchIn) as string[], constraints: pitchConstraints(pitchIn) }
    return { id: o.id, orgId: o.orgId, title: o.title, score: out?.score ?? b.score, why: out?.why ?? priorityWhy(b, input), pitch, outplacement: out ? { score: out.score, why: out.why } : null }
  })

  // ── organizations: the best open opportunity, or a college's pilot-partner score at 60% ──
  const byOrg = new Map<string, { score: number; why: string }>()
  const bump = (orgId: string, score: number, why: string) => { if (score > (byOrg.get(orgId)?.score ?? -1)) byOrg.set(orgId, { score, why }) }
  for (const u of oppUpdates) if (u.orgId) bump(u.orgId, u.score, `works at an organization with an open opportunity: ${u.title} (${u.why})`)
  const colleges = await prisma.$queryRaw<{ orgId: string; score: number }[]>`
    select "crmOrgId" as "orgId", score from "LocalCollege" where "crmOrgId" is not null and score is not null`
  for (const c of colleges) bump(c.orgId, Math.round(c.score * COLLEGE_WEIGHT * 10) / 10, 'works at a ranked college partner')
  // A chamber of commerce ranks by its chamber lead score (src/lib/chambers/score.ts); ~6.5k narrow rows, only those linked to the CRM.
  const chambers = await prisma.$queryRaw<{ orgId: string; score: number }[]>`
    select "crmOrganizationId" as "orgId", max("leadScore") score from "ChamberProspect"
    where "crmOrganizationId" is not null and "leadScore" is not null and "dismissedAt" is null group by 1`.catch(() => [])
  for (const c of chambers) bump(c.orgId, c.score, 'works at a chamber of commerce on the ranked chamber list')

  // ── people ──
  const replies = await prisma.crmActivity.groupBy({
    by: ['personId'], where: { type: 'EMAIL', direction: 'INBOUND', personId: { not: null } }, _max: { occurredAt: true },
  })
  const repliedAt = new Map(replies.map((r) => [r.personId, r._max.occurredAt]))
  const people = await prisma.crmPerson.findMany({
    where: { deletedAt: null },
    select: {
      id: true, leadQuality: true, connectedAt: true, warmth: true, roles: true, lastTouchedAt: true, createdAt: true,
      nextFollowUpAt: true, nextMeetingAt: true, passedAt: true,
      affiliations: { select: { orgId: true } },
    },
  })
  const personUpdates = people.map((p) => {
    // Their follow-up date and their next meeting are deadlines; someone who said no is not.
    const input: ScoreInput = {
      quality: p.leadQuality, eligibility: 'NOT_APPLICABLE',
      warmPath: warmPathFromContacts([{ connectedAt: p.connectedAt }]), warmth: p.warmth, isCategorized: p.roles.length > 0,
      nextDueAt: p.passedAt ? null : earliest(p.nextFollowUpAt, p.nextMeetingAt && p.nextMeetingAt > now ? p.nextMeetingAt : null),
      committedFollowUpAt: null, stageProgress: 0,
      repliedAt: repliedAt.get(p.id) ?? null,
      lastTouchedAt: p.lastTouchedAt, createdAt: p.createdAt, now,
    }
    const b = computePriority(input)
    const best = p.affiliations.map((a) => byOrg.get(a.orgId)).filter((x): x is { score: number; why: string } => !!x).sort((x, y) => y.score - x.score)[0]
    const inherited = best ? best.score * ORG_INHERITANCE : 0
    const own = b.score
    const score = Math.round(Math.max(own, inherited) * 10) / 10
    const why = inherited > own && best ? best.why : priorityWhy(b, input)
    return { id: p.id, score, why: why.slice(0, 500) }
  })

  if (commit) {
    const write = async (table: 'CrmOpportunity' | 'CrmPerson', rows: { id: string; score: number; why: string }[]) => {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const c = rows.slice(i, i + CHUNK)
        const ids = c.map((r) => r.id), scores = c.map((r) => r.score), whys = c.map((r) => r.why)
        if (table === 'CrmOpportunity') {
          await prisma.$executeRaw`UPDATE "CrmOpportunity" t SET "priorityScore" = u.s, "priorityWhy" = u.w, "priorityComputedAt" = now()
            FROM unnest(${ids}::text[], ${scores}::float8[], ${whys}::text[]) AS u(id, s, w) WHERE t.id = u.id`
        } else {
          await prisma.$executeRaw`UPDATE "CrmPerson" t SET "priorityScore" = u.s, "priorityWhy" = u.w, "priorityComputedAt" = now()
            FROM unnest(${ids}::text[], ${scores}::float8[], ${whys}::text[]) AS u(id, s, w) WHERE t.id = u.id`
        }
      }
    }
    await write('CrmOpportunity', oppUpdates)
    await writePitches(oppUpdates.flatMap((u) => (u.pitch ? [{ id: u.id, ...u.pitch }] : [])))
    await write('CrmPerson', personUpdates)
    const orgs = [...byOrg.entries()]
    for (let i = 0; i < orgs.length; i += CHUNK) {
      const c = orgs.slice(i, i + CHUNK)
      await prisma.$executeRaw`UPDATE "CrmOrganization" t SET "priorityScore" = u.s, "priorityComputedAt" = now()
        FROM unnest(${c.map(([id]) => id)}::text[], ${c.map(([, v]) => v.score)}::float8[]) AS u(id, s) WHERE t.id = u.id`
    }
  }

  // ── the one lead score (src/lib/crm/lead-score/): a score per deal type, the best one is the org's lead score. Separate from
  // priority above, which says how urgent the next step is. ──
  const outplacement = new Map<string, { score: number; why: string; title: string }>()
  for (const u of oppUpdates) {
    if (u.orgId && u.outplacement && u.outplacement.score > (outplacement.get(u.orgId)?.score ?? -1)) outplacement.set(u.orgId, { ...u.outplacement, title: u.title })
  }
  let lead: LeadScoreRun | null = null
  try {
    const { sample: _sample, ...run } = await recomputeLeadScores({ now, commit, outplacement })
    lead = run
  } catch (error) {
    console.error('crm-scores: lead score failed', error)
  }

  return {
    lead,
    opportunities: oppUpdates.length, people: personUpdates.length, organizations: byOrg.size, ms: Date.now() - started,
    top: [...oppUpdates].sort((a, b) => b.score - a.score).slice(0, 10).map(({ title, score, why }) => ({ title, score, why })),
  }
}
