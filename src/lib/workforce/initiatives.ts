import 'server-only'
import type Anthropic from '@anthropic-ai/sdk'
import type { CrmOrgType, CrmPersonRole } from '@prisma/client'
import { getAnthropicClient } from '@/lib/anthropic'
import { prisma } from '@/lib/prisma'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { fileRfpContact } from '@/lib/crm/rfp-contacts'
import { STATE_NAMES } from '@/lib/workforce/places'
import { initiativeKey, KIND_LABELS, moneyLabel, parseInitiatives, scoreInitiative, type Initiative, type InitiativeKind } from './initiatives-core'

// Local workforce initiatives (owner, 2026-12-03): "mayor's and governor's initiatives, local company retraining initiatives,
// white-collar local workforce retraining, attracting professionals to the community. Put those in the profiles, and in the CRM
// as ranked workforce opportunities."
//
// For every workforce board that issues RFPs (it has a BoardBid row) and for each of their states, one Claude call with web search
// finds those initiatives. Each is stored once (WorkforceInitiative, keyed by name and state), shown on the board's CRM page, and
// filed in the CRM: its sponsor as an organization with a note (TO VERIFY: read by research, not checked by hand), its named
// contact as a person (fileRfpContact: own address only, the initiative on their notes), and an opportunity in the "Workforce
// opportunities" pipeline whose priorityScore is the initiative's rank (scoreInitiative).
//
// Cost: about $0.40 an area (Opus 5.5 with up to 8 searches), ~176 areas, so ~$70 for the first pass, capped at DAILY_BUDGET_USD a
// day, then each area again after RESCAN_DAYS. Data: per area a few narrow rows (boards, a layoff sum, CRM lookups), well under
// 1 MB a day.

export const INITIATIVES_MODEL = 'claude-opus-5-5'
const FALLBACK_MODEL = 'claude-opus-4-8'
const MAX_SEARCHES = 8
const MAX_CONTINUATIONS = 4
const RESCAN_DAYS = 90
export const DAILY_BUDGET_USD = 15
const PIPELINE_KEY = 'workforce_opportunities'
// $ per token, and per search (Opus 5.5: $4 / $20 per million, cache reads $0.20; web search $10 per 1,000).
const PRICE = { input: 4e-6, output: 20e-6, cacheRead: 0.2e-6, cacheWrite: 5e-6, search: 0.01 }

const SYSTEM = `You research local workforce initiatives for NextChapter, which helps laid-off white-collar professionals land their next role and sells programs to workforce boards, cities, states, economic-development groups and employers.

Find initiatives in the area you are given, of these kinds:
- MAYOR: a mayor's or city's workforce, talent or jobs initiative.
- GOVERNOR: a governor's or statewide workforce, upskilling or talent initiative.
- EMPLOYER_RETRAINING: a local employer's retraining or upskilling program, or one an employer funds with the community.
- WHITE_COLLAR_RETRAINING: retraining or reskilling for professional, office, tech, finance or management workers (including programs for laid-off professionals and AI reskilling).
- TALENT_ATTRACTION: programs that attract professionals or remote workers to live in the community (relocation incentives, talent-attraction campaigns, boomerang programs).
- OTHER: another workforce initiative that clearly fits the spirit above.

Rules:
- Use web search. Prefer official pages (the city, the governor, the state agency, the employer, the board) and news from the last 24 months.
- Never invent an initiative, a number, a date or a person. Every item needs a sourceUrl you actually saw in search results.
- A contact is a named person responsible for the initiative, with their own email address only if it is published (never a shared mailbox like info@ or workforce@). Otherwise null.
- audience: WHITE_COLLAR (professional and office workers), BLUE_COLLAR (trades, manufacturing, healthcare support, CDL and the like), or BOTH.
- dollars: the money committed, in US dollars, as a number, or null. people: how many people it serves or targets, or null.
- status: ACTIVE, ANNOUNCED (not started yet), ENDED, or UNKNOWN.
- sourceDate: the source's date as YYYY-MM-DD (or YYYY-MM or YYYY), or null.
- Return at most 12 items, the most relevant first. If you find none, return [].

When research is done, reply with ONLY a JSON array (no prose, no code fence) of objects with exactly these keys:
{"kind": string, "name": string, "sponsor": string, "level": "STATE"|"LOCAL"|"EMPLOYER", "state": "two-letter code", "city": string|null, "audience": string, "summary": string (2-3 plain sentences: what it does, who it targets), "dollars": number|null, "people": number|null, "status": string, "sourceUrl": string, "sourceDate": string|null, "contact": {"name": string, "title": string|null, "email": string|null, "phone": string|null}|null}`

type Area =
  | { kind: 'state'; key: string; state: string; boardIds: string[]; layoffs: number }
  | { kind: 'board'; key: string; state: string; boardIds: string[]; layoffs: number; board: { id: string; name: string; counties: string[]; statewide: boolean } }

/** The areas to research: each RFP-issuing board and each of their states, layoff-heavy areas first, skipping ones done lately. */
async function areasDue(now: Date): Promise<Area[]> {
  const bidBoards = await prisma.boardBid.findMany({ distinct: ['boardId'], select: { boardId: true }, take: 2000 })
  const boards = await prisma.workforceBoard.findMany({
    where: { id: { in: bidBoards.map((b) => b.boardId) } },
    select: { id: true, name: true, state: true, counties: true, statewide: true },
  })
  const layoffRows = await prisma.warnNotice.groupBy({
    by: ['workforceBoardId'],
    where: { workforceBoardId: { in: boards.map((b) => b.id) }, dismissedAt: null, noticeDate: { gte: new Date(now.getTime() - 365 * 86_400_000) } },
    _sum: { employees: true },
  })
  const layoffs = new Map(layoffRows.map((r) => [r.workforceBoardId, r._sum.employees ?? 0]))
  const areas: Area[] = []
  const byState = new Map<string, typeof boards>()
  for (const b of boards) byState.set(b.state, [...(byState.get(b.state) ?? []), b])
  for (const [state, bs] of byState) {
    areas.push({ kind: 'state', key: `state:${state}`, state, boardIds: bs.map((b) => b.id), layoffs: bs.reduce((s, b) => s + (layoffs.get(b.id) ?? 0), 0) })
    for (const b of bs) areas.push({ kind: 'board', key: `board:${b.id}`, state, boardIds: [b.id], layoffs: layoffs.get(b.id) ?? 0, board: b })
  }
  const scanned = new Map((await prisma.workforceInitiativeScan.findMany({ where: { scopeKey: { in: areas.map((a) => a.key) } } })).map((s) => [s.scopeKey, s.scannedAt]))
  const cutoff = now.getTime() - RESCAN_DAYS * 86_400_000
  return areas
    .filter((a) => (scanned.get(a.key)?.getTime() ?? 0) < cutoff)
    // States first (their programs reach every board), then boards with the most layoffs.
    .sort((a, b) => (a.kind === b.kind ? b.layoffs - a.layoffs : a.kind === 'state' ? -1 : 1))
}

function promptFor(a: Area): string {
  const stateName = STATE_NAMES[a.state] ?? a.state
  if (a.kind === 'state') {
    return `Area: the state of ${stateName} (${a.state}). Find the governor's and statewide initiatives (GOVERNOR, WHITE_COLLAR_RETRAINING, TALENT_ATTRACTION, and statewide EMPLOYER_RETRAINING partnerships). Leave out city and county programs; they are researched separately.`
  }
  const counties = a.board.statewide || !a.board.counties.length ? 'the whole state' : `${a.board.counties.map((c) => c.replace(/\b\w/g, (m) => m.toUpperCase())).join(', ')} ${a.board.counties.length === 1 ? 'County' : 'counties'}`
  return `Area: the service area of ${a.board.name}, a workforce board in ${stateName} (${a.state}) covering ${counties}. Find the initiatives of the mayors of the main cities and of the counties here (MAYOR), local employers' retraining programs (EMPLOYER_RETRAINING), local white-collar retraining (WHITE_COLLAR_RETRAINING), and local programs that attract professionals to live here (TALENT_ATTRACTION). Leave out statewide programs; they are researched separately.`
}

function costOf(u: Anthropic.Beta.BetaUsage): number {
  const searches = u.server_tool_use?.web_search_requests ?? 0
  return u.input_tokens * PRICE.input + u.output_tokens * PRICE.output + (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead + (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite + searches * PRICE.search
}

/** One area's research: one Claude call with web search (continued on pause_turn). Returns what it found and what it cost. */
async function research(a: Area): Promise<{ items: Initiative[]; costUsd: number; error: string | null }> {
  const client = getAnthropicClient()
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: promptFor(a) }]
  let cost = 0
  let text = ''
  for (let i = 0; i <= MAX_CONTINUATIONS; i++) {
    const res = await client.beta.messages.create({
      model: INITIATIVES_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-06-01'],
      fallbacks: [{ model: FALLBACK_MODEL }],
      output_config: { effort: 'medium' },
      system: SYSTEM,
      tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: MAX_SEARCHES }],
      messages,
    })
    cost += costOf(res.usage)
    text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    if (res.stop_reason === 'refusal') return { items: [], costUsd: cost, error: `refused (${res.stop_details?.category ?? 'no category'})` }
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue }
    if (res.stop_reason === 'max_tokens') return { items: parseInitiatives(text, a.state), costUsd: cost, error: 'ran out of room; kept what parsed' }
    break
  }
  const items = parseInitiatives(text, a.state)
  return { items, costUsd: cost, error: items.length || /\[\s*\]/.test(text) ? null : `no usable reply: "${text.trim().slice(0, 160)}"` }
}

const INT_MAX = 2_147_483_647
const ORG_TYPE: Record<InitiativeKind, CrmOrgType> = {
  MAYOR: 'GOVERNMENT', GOVERNOR: 'GOVERNMENT', EMPLOYER_RETRAINING: 'EMPLOYER', WHITE_COLLAR_RETRAINING: 'OTHER', TALENT_ATTRACTION: 'OTHER', OTHER: 'OTHER',
}

async function orgForSponsor(sponsor: string, kind: InitiativeKind, state: string): Promise<string | null> {
  const key = normalizeOrgName(sponsor)
  if (!key) return null
  const found = await prisma.crmOrganization.findUnique({ where: { canonicalNameNormalized: key }, select: { id: true } })
  if (found) return found.id
  return (await prisma.crmOrganization.create({
    data: { name: sponsor, canonicalNameNormalized: key, orgTypes: [ORG_TYPE[kind]], usState: state, notes: 'Sponsor of a local workforce initiative (added by the initiatives research).' },
    select: { id: true },
  })).id
}

type Row = Awaited<ReturnType<typeof prisma.workforceInitiative.findUniqueOrThrow>>

function noteBody(r: Row): string {
  return [
    `${KIND_LABELS[r.kind as InitiativeKind] ?? r.kind} · ${r.audience === 'WHITE_COLLAR' ? 'white-collar' : r.audience === 'BLUE_COLLAR' ? 'blue-collar' : 'white- and blue-collar'} · ${r.status.toLowerCase()}`,
    r.summary,
    [r.dollars ? `Money: ${moneyLabel(r.dollars)}` : null, r.people ? `People: ${r.people.toLocaleString('en-US')}` : null].filter(Boolean).join(' · ') || null,
    r.contactName ? `Contact: ${r.contactName}${r.contactTitle ? `, ${r.contactTitle}` : ''}${r.contactEmail ? ` · ${r.contactEmail}` : ''}${r.contactPhone ? ` · ${r.contactPhone}` : ''}` : null,
    `Source: ${r.sourceUrl}${r.sourceDate ? ` (${r.sourceDate.toISOString().slice(0, 10)})` : ''}`,
    'TO VERIFY: found by web research, not checked by hand.',
  ].filter(Boolean).join('\n')
}

/** Files one initiative in the CRM (organization, note, person, ranked opportunity). Idempotent: a re-run only updates the rank. */
async function fileToCrm(r: Row, pipeline: { id: string; stageId: string }): Promise<{ opportunityCreated: boolean; personCreated: boolean }> {
  const orgId = r.crmOrgId ?? await orgForSponsor(r.sponsor, r.kind as InitiativeKind, r.state)
  if (!orgId) return { opportunityCreated: false, personCreated: false }
  const ref = `workforce-initiative:${r.id}`
  if (!(await prisma.crmActivity.findFirst({ where: { sourceRef: ref }, select: { id: true } }))) {
    await prisma.crmActivity.create({ data: { type: 'NOTE', direction: 'INBOUND', occurredAt: r.foundAt, orgId, subject: `Workforce initiative: ${r.name}`.slice(0, 200), body: noteBody(r), isAutoLogged: true, sourceRef: ref } })
  }
  const nextStep = `${KIND_LABELS[r.kind as InitiativeKind] ?? r.kind} · ${r.scoreWhy ?? ''}. TO VERIFY: found by web research.${r.contactName ? ` Contact: ${r.contactName}${r.contactTitle ? `, ${r.contactTitle}` : ''}.` : ''}`
  let opportunityId = r.crmOpportunityId
  let opportunityCreated = false
  if (opportunityId && await prisma.crmOpportunity.findUnique({ where: { id: opportunityId }, select: { id: true } })) {
    await prisma.crmOpportunity.update({ where: { id: opportunityId }, data: { priorityScore: r.score, priorityComputedAt: new Date() } })
  } else {
    const dollars = r.dollars ? Math.min(INT_MAX, Number(r.dollars)) : null
    opportunityId = (await prisma.crmOpportunity.create({
      data: {
        pipelineId: pipeline.id, stageId: pipeline.stageId, title: `${r.name} (${r.sponsor})`.slice(0, 250), url: r.sourceUrl, orgId,
        priorityScore: r.score, priorityComputedAt: new Date(), probability: 0.02, amountUsdMin: dollars, amountUsdMax: dollars, nextStep,
      },
      select: { id: true },
    })).id
    opportunityCreated = true
  }
  let personId = r.crmPersonId
  let personCreated = false
  if (!personId && r.contactName) {
    const p = await fileRfpContact({
      orgId,
      contact: { fullName: r.contactName, title: r.contactTitle, email: r.contactEmail, phone: r.contactPhone },
      rfp: { title: `Workforce initiative: ${r.name}`, url: r.sourceUrl, source: 'workforce initiative' },
      role: (r.kind === 'EMPLOYER_RETRAINING' ? 'LEARNING_DEV_HEAD' : r.kind === 'MAYOR' || r.kind === 'GOVERNOR' ? 'WORKFORCE_STAFF' : 'BD_PARTNER') as CrmPersonRole,
      opportunityId,
    })
    personId = p.personId
    personCreated = p.created
  }
  await prisma.workforceInitiative.update({ where: { id: r.id }, data: { crmOrgId: orgId, crmOpportunityId: opportunityId, crmPersonId: personId } })
  return { opportunityCreated, personCreated }
}

/** Stores an area's findings: a new initiative is created, one found again gains the area's boards and any missing facts. */
async function store(a: Area, items: Initiative[], now: Date): Promise<Row[]> {
  const rows: Row[] = []
  for (const i of items) {
    const key = initiativeKey(i)
    const { score, why } = scoreInitiative(i, { layoffWorkers12mo: a.layoffs, now })
    const prev = await prisma.workforceInitiative.findUnique({ where: { key } })
    const contact = i.contact
    if (prev) {
      rows.push(await prisma.workforceInitiative.update({
        where: { id: prev.id },
        data: {
          boardIds: [...new Set([...prev.boardIds, ...a.boardIds])],
          ...(prev.dollars == null && i.dollars ? { dollars: BigInt(i.dollars) } : {}),
          ...(prev.people == null && i.people ? { people: i.people } : {}),
          ...(!prev.contactName && contact ? { contactName: contact.fullName, contactTitle: contact.title, contactEmail: contact.email, contactPhone: contact.phone } : {}),
          ...(score > prev.score ? { score, scoreWhy: why } : {}),
        },
      }))
      continue
    }
    rows.push(await prisma.workforceInitiative.create({
      data: {
        key, kind: i.kind, name: i.name, sponsor: i.sponsor, level: i.level, state: i.state, city: i.city,
        counties: a.kind === 'board' ? a.board.counties : [], boardIds: a.boardIds, audience: i.audience, summary: i.summary,
        dollars: i.dollars ? BigInt(i.dollars) : null, people: i.people, status: i.status, sourceUrl: i.sourceUrl, sourceDate: i.sourceDate,
        contactName: contact?.fullName ?? null, contactTitle: contact?.title ?? null, contactEmail: contact?.email ?? null, contactPhone: contact?.phone ?? null,
        score, scoreWhy: why,
      },
    }))
  }
  return rows
}

export interface InitiativesRunResult {
  areas: number; found: number; opportunitiesCreated: number; peopleCreated: number; costUsd: number; spentToday: number
  remaining: number; stoppedFor: 'done' | 'budget' | 'time' | null; errors: string[]
}

/** One run of the research: areas in turn until the time, the area count or the day's budget runs out. */
export async function runInitiativeResearch(opts: { maxAreas?: number; deadlineMs?: number; concurrency?: number; dailyBudgetUsd?: number; now?: Date } = {}): Promise<InitiativesRunResult> {
  const started = Date.now()
  const now = opts.now ?? new Date()
  const budget = opts.dailyBudgetUsd ?? DAILY_BUDGET_USD
  const pipe = await prisma.crmPipeline.findUnique({ where: { key: PIPELINE_KEY }, select: { id: true, stages: { where: { key: 'identified' }, select: { id: true } } } })
  if (!pipe?.stages[0]) throw new Error(`CRM pipeline ${PIPELINE_KEY} is missing: apply prisma/manual/2026-12-03-workforce-initiatives.sql`)
  const pipeline = { id: pipe.id, stageId: pipe.stages[0].id }
  const dayStart = new Date(now); dayStart.setUTCHours(0, 0, 0, 0)
  const spent = await prisma.workforceInitiativeScan.aggregate({ where: { scannedAt: { gte: dayStart } }, _sum: { costUsd: true } })
  const res: InitiativesRunResult = { areas: 0, found: 0, opportunitiesCreated: 0, peopleCreated: 0, costUsd: 0, spentToday: spent._sum.costUsd ?? 0, remaining: 0, stoppedFor: null, errors: [] }

  const queue = (await areasDue(now)).slice(0, opts.maxAreas ?? 6)
  const worker = async () => {
    for (;;) {
      if (opts.deadlineMs && Date.now() - started > opts.deadlineMs) { res.stoppedFor ??= 'time'; return }
      if (res.spentToday >= budget) { res.stoppedFor ??= 'budget'; return }
      const a = queue.shift()
      if (!a) return
      const r = await research(a).catch((e: unknown) => ({ items: [] as Initiative[], costUsd: 0, error: e instanceof Error ? e.message.slice(0, 200) : 'failed' }))
      res.costUsd += r.costUsd
      res.spentToday += r.costUsd
      if (r.error) res.errors.push(`${a.key}: ${r.error}`)
      const rows = await store(a, r.items, now)
      for (const row of rows) {
        const f = await fileToCrm(row, pipeline).catch((e: unknown) => { res.errors.push(`${row.name}: ${e instanceof Error ? e.message.slice(0, 120) : 'CRM filing failed'}`); return null })
        if (f?.opportunityCreated) res.opportunitiesCreated++
        if (f?.personCreated) res.peopleCreated++
      }
      res.found += rows.length
      res.areas++
      // A failed call is not marked done, so the next run tries the area again; one that found nothing is.
      if (!r.error || r.items.length) {
        await prisma.workforceInitiativeScan.upsert({
          where: { scopeKey: a.key },
          create: { scopeKey: a.key, scannedAt: new Date(), found: rows.length, costUsd: r.costUsd, error: r.error },
          update: { scannedAt: new Date(), found: rows.length, costUsd: r.costUsd, error: r.error },
        })
      }
    }
  }
  await Promise.all(Array.from({ length: opts.concurrency ?? 3 }, worker))
  res.remaining = (await areasDue(now)).length
  res.stoppedFor ??= res.remaining ? null : 'done'
  res.costUsd = Math.round(res.costUsd * 100) / 100
  res.spentToday = Math.round(res.spentToday * 100) / 100
  return res
}

/** The initiatives that reach a board: its own and its state's, best first. */
export async function initiativesForBoard(board: { id: string; state: string }) {
  return prisma.workforceInitiative.findMany({
    where: { OR: [{ boardIds: { has: board.id } }, { state: board.state, level: 'STATE' }] },
    orderBy: { score: 'desc' },
    take: 40,
    select: {
      id: true, kind: true, name: true, sponsor: true, level: true, audience: true, summary: true, dollars: true, people: true, status: true,
      sourceUrl: true, sourceDate: true, contactName: true, contactTitle: true, score: true, scoreWhy: true, crmOpportunityId: true, crmPersonId: true,
    },
  })
}
