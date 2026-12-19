import 'server-only'
import { prisma } from '@/lib/prisma'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { captureServerEvent } from '@/lib/posthog/server'
import { PLATFORM_LABEL, type BoardPlatform } from './competitor-boards-core'
import { crmOrgName, crmOrgType, opportunityTitle, switchNextStep, boardNoteBody } from './competitor-board-crm-core'

// Files each community organization that runs a competitor's job board in the CRM as someone we could win: its organization
// (matched by name, or created), a note on the board it runs, and one opportunity in the "Workforce opportunities" pipeline to
// switch the board to us. Idempotent: run after every board read, it refreshes the note and the opportunity's next step and
// never moves the opportunity's stage (that is the owner's). National niche boards (isProspect false) are not filed.
// Database: a handful of small reads and writes per board, tens of boards a week.

const PIPELINE_KEY = 'workforce_opportunities'
const BOARDS_PAGE = 'https://launchyournextchapter.com/support/admin/vision/competitors/boards'

export interface BoardCrmResult { boardId: string; filed: boolean; orgCreated: boolean; opportunityCreated: boolean; reason?: string }

export async function fileCompetitorBoardToCrm(boardId: string): Promise<BoardCrmResult> {
  const b = await prisma.competitorJobBoard.findUnique({
    where: { id: boardId },
    select: {
      id: true, platform: true, organization: true, url: true, states: true, isProspect: true, jobCount: true, employerCount: true,
      checkedAt: true, ourJobCount: true, ourEmployerJobCount: true, crmOrgId: true, crmOpportunityId: true, createdAt: true, competitor: { select: { name: true } },
    },
  })
  if (!b) return { boardId, filed: false, orgCreated: false, opportunityCreated: false, reason: 'No such board' }
  if (!b.isProspect) return { boardId, filed: false, orgCreated: false, opportunityCreated: false, reason: 'Not a prospect' }
  const pipe = await prisma.crmPipeline.findUnique({ where: { key: PIPELINE_KEY }, select: { id: true, stages: { select: { id: true, key: true } } } })
  const identified = pipe?.stages.find((s) => s.key === 'identified')?.id
  if (!pipe || !identified) return { boardId, filed: false, orgCreated: false, opportunityCreated: false, reason: `CRM pipeline ${PIPELINE_KEY} is missing` }

  const platform = PLATFORM_LABEL[b.platform as BoardPlatform] ?? b.platform
  const name = crmOrgName(b.organization)
  let orgId = b.crmOrgId && (await prisma.crmOrganization.findUnique({ where: { id: b.crmOrgId }, select: { id: true } }))?.id
  let orgCreated = false
  if (!orgId) {
    const key = normalizeOrgName(name)
    orgId = (await prisma.crmOrganization.findUnique({ where: { canonicalNameNormalized: key }, select: { id: true } }))?.id
    if (!orgId) {
      orgId = (await prisma.crmOrganization.create({
        data: {
          name, canonicalNameNormalized: key, orgTypes: [crmOrgType(name)], usState: b.states[0] ?? null,
          notes: `Runs a ${platform} job board (${b.url}). Filed by the competitor board tracker.`,
        },
        select: { id: true },
      })).id
      orgCreated = true
    }
  }

  const facts = { platform, url: b.url, jobCount: b.jobCount, employerCount: b.employerCount, states: b.states, checkedAt: b.checkedAt, boardsPage: BOARDS_PAGE, ourJobCount: b.ourJobCount, ourEmployerJobCount: b.ourEmployerJobCount }
  const ref = `competitor-board:${b.id}`
  const subject = `Runs a ${platform} job board`
  const body = boardNoteBody(facts)
  const prev = await prisma.crmActivity.findFirst({ where: { type: 'NOTE', sourceRef: ref }, select: { id: true } })
  if (prev) await prisma.crmActivity.update({ where: { id: prev.id }, data: { subject, body, orgId } })
  else await prisma.crmActivity.create({ data: { type: 'NOTE', direction: 'INBOUND', occurredAt: b.createdAt, orgId, subject, body, isAutoLogged: true, sourceRef: ref } })

  const data = { title: opportunityTitle(name, platform), url: b.url, orgId, nextStep: switchNextStep(facts) }
  let opportunityId = b.crmOpportunityId && (await prisma.crmOpportunity.findUnique({ where: { id: b.crmOpportunityId }, select: { id: true } }))?.id
  let opportunityCreated = false
  if (opportunityId) await prisma.crmOpportunity.update({ where: { id: opportunityId }, data })
  else {
    opportunityId = (await prisma.crmOpportunity.create({ data: { ...data, pipelineId: pipe.id, stageId: identified, probability: 0.05 }, select: { id: true } })).id
    opportunityCreated = true
  }
  await prisma.competitorJobBoard.update({ where: { id: b.id }, data: { crmOrgId: orgId, crmOpportunityId: opportunityId } })
  if (orgCreated || opportunityCreated) {
    captureServerEvent('cron', 'competitor_board_filed_to_crm', { boardId: b.id, orgId, opportunityId, platform: b.platform, orgCreated, opportunityCreated })
  }
  return { boardId, filed: true, orgCreated, opportunityCreated }
}
