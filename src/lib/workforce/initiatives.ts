import 'server-only'
import type Anthropic from '@anthropic-ai/sdk'
import type { CrmOrgType, CrmPersonRole, Prisma } from '@prisma/client'
import { getAnthropicClient } from '@/lib/anthropic'
import { prisma } from '@/lib/prisma'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { fileRfpContact } from '@/lib/crm/rfp-contacts'
import { pitchConstraints, pitchOffers } from '@/lib/crm/pitch'
import { writePitches } from '@/lib/crm/recompute-scores'
import { STATE_NAMES, countyKey } from '@/lib/workforce/places'
import { boardCountyKeys } from '@/lib/workforce/board-area'
import {
  KIND_LABELS, MONEY_LABELS, RESEARCH_VERSION, initiativeKey, moneyLabel, parseResearch, salvageArray, cleanJsonText, sameInitiative, scoreInitiative, scoreWhy,
  type AreaContext, type AreaSignal, type Initiative, type InitiativeContact, type InitiativeKind, type MoneyKind, type OrgKind,
} from './initiatives-core'

// Local workforce initiatives (owner, 2026-12-03): mayor's and governor's initiatives, local employers' retraining, white-collar
// retraining and programs that attract professionals, for every workforce board's area (560) and every state (51), found by one Claude
// call with web search per area. Version 2 (owner feedback the same day) also finds the people actually driving each one, its funders
// and partners' leads, whether the money is reachable (an open application or RFP, a grantee's budget) and by when, local data-center
// and AI-worry signals, and writes a pitch from our own data for the area (layoffs, unemployment, data centers).
//
// Each initiative is one WorkforceInitiative row (duplicates are combined), shown at /support/admin/crm/workforce-opportunities and on
// the board's CRM page, and filed in the CRM: sponsor and funders as organizations with a TO VERIFY note, each named person through
// fileRfpContact (their own address only, the initiative on their notes, searchable as Found in: Workforce initiatives), and an
// opportunity in the "Workforce opportunities" pipeline ranked by scoreInitiative.
//
// Cost (owner, 2026-12-03: "make it more efficient still"): the first version ran Opus with 12 searches over every area, $0.81 an
// area measured. Now: Haiku 5.5 (a fortieth of Opus's token price) with at most 5 searches, so ~$0.05-0.10 an area, most of it the
// $0.01 a search. And fewer areas: each state once (51), plus the board areas where research pays off: boards that issue RFPs, the
// small and mid-size places hit hardest by layoffs, with data centers or with high unemployment, and boards the owner named (LOCAL_EXTRA). Statewide boards are covered by
// their state. Owner, same day: also places with data centers and high unemployment, and twice as many hardest-hit places.
// About 400 areas (with NEXT_BEST), ~$40 for the whole first pass, capped at INITIATIVES_DAILY_USD (default $10) a day; each area
// again after 90 days (~$0.20 a day). Every source link must come from the search results, or the item is dropped (no invented
// pages). Data: per area a few narrow rows (its counties, its layoffs, the state's initiative names, CRM lookups), under 5 MB a day.

export const INITIATIVES_MODEL = 'claude-haiku-5-5'
const MAX_SEARCHES = 5
/** Local board areas researched besides the RFP boards, all with 20,000 to 1.5 million workers: the places hardest hit by layoffs
 * per worker (this many), every place with at least DATA_CENTER_MIN data centers on record, and every place with unemployment at or
 * above HIGH_UNEMPLOYMENT. */
const LOCAL_BY_NEED = 80
const DATA_CENTER_MIN = 5
const HIGH_UNEMPLOYMENT = 0.055
/** Owner, 2026-12-03 ("if it's only .1 per area, can we research the next best 100 areas"): after those, the next places by need,
 * ranked on layoffs per worker, unemployment and data centers together. About $10 more for the first pass. */
const NEXT_BEST = 100
/** Board areas above this many workers are big metros, all researched (owner, 2026-12-04). */
const BIG_METRO = 1_500_000
/** Boards the owner asked for by name. */
const LOCAL_EXTRA = new Set(['KY-247'])
const MAX_CONTINUATIONS = 4
const RESCAN_DAYS = 90
export const DAILY_BUDGET_USD = Number(process.env.INITIATIVES_DAILY_USD) || 10 // production: $35 (owner, 2026-12-04)
const PIPELINE_KEY = 'workforce_opportunities'
export const DETAIL_BASE = 'https://launchyournextchapter.com/support/admin/crm/workforce-opportunities'
// Haiku 5.5: $0.10 / $0.50 per million tokens for prompts up to 100K tokens, $0.50 / $2.50 beyond; web search $10 per 1,000.
const PRICE = { input: 0.1e-6, output: 0.5e-6, longInput: 0.5e-6, longOutput: 2.5e-6, search: 0.01 }

const PRODUCT = `NextChapter helps laid-off and at-risk white-collar professionals land their next role: a candidate platform (a job search plan, coaching, a daily job email, résumé and story tools, a network of coaches and recruiters) and programs sold to workforce boards, cities, states, economic-development groups, colleges, employers and funders. It is strongest where professional, office and tech workers are being displaced (layoffs, AI, federal cuts).`

const SYSTEM = `You research local workforce initiatives for NextChapter. ${PRODUCT}

Find initiatives in the area you are given, of these kinds:
- MAYOR: a mayor's, city's or county executive's workforce, talent or jobs initiative.
- GOVERNOR: a governor's or statewide workforce, upskilling or talent initiative.
- EMPLOYER_RETRAINING: a local employer's retraining or upskilling program, or one an employer funds with the community.
- WHITE_COLLAR_RETRAINING: retraining or reskilling for professional, office, tech, finance or management workers (programs for laid-off professionals, AI reskilling, federal-worker transition).
- TALENT_ATTRACTION: programs that attract professionals or remote workers to live in the community.
- OTHER: another workforce initiative that clearly fits the spirit above.
Also look for SIGNALS in the area: DATA_CENTER (a data-center project announced, approved, opposed or under construction) and AI_CONCERN (local news, hearings, surveys or officials voicing worry about AI and jobs).

For each initiative find:
- drivers: the real people pushing it, not just the figurehead. The governor or mayor is the sponsor; find who runs it day to day (program director, deputy, chief of staff for workforce, board executive director, foundation program officer, nonprofit or employer lead). Give each one's org, orgKind (GOVERNMENT, NONPROFIT, FUNDER, EMPLOYER, EDUCATION, OTHER) and role (CHAMPION: driving it; PROGRAM: runs it; FUNDER: a funder's lead; PARTNER: a partner organization's lead). Email only if their own published address (never a shared mailbox), phone if published, linkedinUrl only if you saw their linkedin.com/in/ profile. Up to 5 people.
- funders: who pays for it (foundations, employers, federal or state funds), with amount if known.
- money: kind is OPEN_APPLICATION (organizations can apply now or in a coming round), PROCUREMENT (an RFP or vendor purchase), PARTNER_SPEND (a grantee or board has the money and buys services), BUDGET (appropriated, not yet spent), AWARDED (already given to named grantees, nothing left to reach) or NONE. note: one sentence on how NextChapter or a partner could reach it. deadline: the next application or bid deadline, YYYY-MM-DD, or null.
- servesDisplaced: true if it serves laid-off or displaced workers.
- pitch: why NextChapter fits this initiative now, using the area facts given (layoffs, unemployment, data centers) and what you found. why: 2-3 short bullets with numbers; opening: one sentence to open an email to the lead driver; ask: the specific ask (a pilot, a seat in the program, a partnership). Plain and specific, no hype, no promises about how NextChapter hires or treats people, and do not state NextChapter's mission.

Rules:
- You have at most 5 web searches, so plan them: first the area's initiatives (one broad search naming the area), then who runs the two or three most actionable ones, then data centers and AI worry if searches remain. Prefer official pages (city, governor, agency, employer, board, foundation) and news from the last 24 months.
- Never invent an initiative, a number, a date or a person. Every initiative and signal needs a URL that appeared in your search results, copied exactly; anything else is discarded.
- One entry per program: combine rounds, award announcements and expansions of the same program into one entry (the latest), and if a program in the "already known" list is the same program, use exactly its name.
- At most 10 initiatives, the most actionable first; at most 6 signals. If none, return empty lists.

When research is done, reply with ONLY one JSON object (no prose, no code fence):
{"initiatives": [{"kind": string, "name": string, "sponsor": string, "level": "STATE"|"LOCAL"|"EMPLOYER", "state": "two-letter code", "city": string|null, "audience": "WHITE_COLLAR"|"BLUE_COLLAR"|"BOTH", "summary": string (2-3 plain sentences), "dollars": number|null, "people": number|null, "status": "ACTIVE"|"ANNOUNCED"|"ENDED"|"UNKNOWN", "sourceUrl": string, "sourceDate": string|null, "drivers": [{"name": string, "title": string|null, "org": string, "orgKind": string, "role": string, "email": string|null, "phone": string|null, "linkedinUrl": string|null, "sourceUrl": string|null}], "funders": [{"name": string, "kind": string, "amount": number|null}], "money": {"kind": string, "note": string|null, "deadline": string|null}, "servesDisplaced": boolean, "pitch": {"why": [string], "opening": string, "ask": string}}],
 "signals": [{"kind": "DATA_CENTER"|"AI_CONCERN", "title": string, "detail": string|null, "date": string|null, "url": string}]}`

type Board = { id: string; name: string; state: string; counties: string[]; placeCounties: string[]; statewide: boolean }
type Area =
  | { kind: 'state'; key: string; state: string; boardIds: string[]; layoffs: number; rank: number }
  | { kind: 'board'; key: string; state: string; boardIds: string[]; layoffs: number; rank: number; board: Board }

interface Facts { laborForce: number | null; unemployment: string | null; layoffs12mo: number; topLayoffs: string[]; dataCenters: number; communityName: string }

/** The areas worth researching that are due: never researched, researched before version 2, or more than 90 days ago. */
async function areasDue(now: Date): Promise<{ due: Area[]; total: number }> {
  const boards = await prisma.workforceBoard.findMany({ select: { id: true, name: true, state: true, counties: true, placeCounties: true, statewide: true } })
  const bidBoards = new Set((await prisma.boardBid.findMany({ distinct: ['boardId'], select: { boardId: true }, take: 2000 })).map((b) => b.boardId))
  const layoffRows = await prisma.warnNotice.groupBy({
    by: ['workforceBoardId'],
    where: { workforceBoardId: { not: null }, dismissedAt: null, noticeDate: { gte: new Date(now.getTime() - 365 * 86_400_000) } },
    _sum: { employees: true },
  })
  const layoffs = new Map(layoffRows.map((r) => [r.workforceBoardId, r._sum.employees ?? 0]))
  // Workers per board, to pick the hardest-hit small and mid-size places (3,200 narrow county rows).
  // Workers, unemployment and data centers per board (3,200 narrow county rows from each table).
  const [labor, geo] = await Promise.all([
    prisma.countyLabor.findMany({ select: { state: true, name: true, laborForce: true, unemployed: true } }),
    prisma.geoArea.findMany({ where: { level: 'COUNTY', dataCenterCount: { gt: 0 } }, select: { state: true, name: true, dataCenterCount: true } }),
  ])
  const byStateCounty = new Map<string, { key: string; lf: number; un: number; dc: number }[]>()
  const row = (state: string, name: string) => {
    const key = countyKey(name).replace(/\s+/g, '')
    const list = byStateCounty.get(state) ?? []
    byStateCounty.set(state, list)
    let r = list.find((x) => x.key === key)
    if (!r) { r = { key, lf: 0, un: 0, dc: 0 }; list.push(r) }
    return r
  }
  for (const c of labor) { const r = row(c.state, c.name); r.lf += c.laborForce ?? 0; r.un += c.unemployed ?? 0 }
  for (const g of geo) row(g.state, g.name).dc += g.dataCenterCount
  const withLabor = boards
    .filter((b) => !b.statewide && !bidBoards.has(b.id))
    .map((b) => {
      const keys = boardCountyKeys(b)
      const cs = keys === 'all' ? [] : (byStateCounty.get(b.state) ?? []).filter((c) => keys.includes(c.key))
      return { b, lf: cs.reduce((s, c) => s + c.lf, 0), un: cs.reduce((s, c) => s + c.un, 0), dc: cs.reduce((s, c) => s + c.dc, 0) }
    })
  const local = withLabor.filter((x) => x.lf >= 20_000 && x.lf <= BIG_METRO)
  // Owner, 2026-12-04 ("add the big metros"): every board area with more than 1.5 million workers too.
  const bigMetros = withLabor.filter((x) => x.lf > BIG_METRO)
  const byNeed = new Set([
    ...local.filter((x) => (layoffs.get(x.b.id) ?? 0) > 0).sort((x, y) => (layoffs.get(y.b.id) ?? 0) / y.lf - (layoffs.get(x.b.id) ?? 0) / x.lf).slice(0, LOCAL_BY_NEED),
    ...local.filter((x) => x.dc >= DATA_CENTER_MIN),
    ...local.filter((x) => x.un / x.lf >= HIGH_UNEMPLOYMENT),
  ].map((x) => x.b.id))
  // The next best: of the rest, the highest average of their rank on layoffs per worker and on unemployment, data centers as a plus.
  const rest = local.filter((x) => !byNeed.has(x.b.id))
  const pct = (vals: number[], v: number) => (vals.length ? vals.filter((u) => u < v).length / vals.length : 0)
  const layoffRate = (x: (typeof rest)[number]) => (layoffs.get(x.b.id) ?? 0) / x.lf
  const lrs = rest.map(layoffRate), urs = rest.map((x) => x.un / x.lf)
  const need = (x: (typeof rest)[number]) => (pct(lrs, layoffRate(x)) + pct(urs, x.un / x.lf)) / 2 + (x.dc > 0 ? 0.15 : 0)
  for (const x of rest.sort((a, b) => need(b) - need(a)).slice(0, NEXT_BEST)) byNeed.add(x.b.id)
  for (const x of bigMetros) byNeed.add(x.b.id)
  const areas: Area[] = []
  const byState = new Map<string, Board[]>()
  for (const b of boards) byState.set(b.state, [...(byState.get(b.state) ?? []), b])
  for (const [state, bs] of byState) {
    areas.push({ kind: 'state', key: `state:${state}`, state, boardIds: bs.map((b) => b.id), layoffs: bs.reduce((s, b) => s + (layoffs.get(b.id) ?? 0), 0), rank: 1 })
    for (const b of bs) {
      // A statewide board's area is its state's research; other boards only where research pays off.
      if (b.statewide || !(bidBoards.has(b.id) || byNeed.has(b.id) || LOCAL_EXTRA.has(b.id))) continue
      areas.push({ kind: 'board', key: `board:${b.id}`, state, boardIds: [b.id], layoffs: layoffs.get(b.id) ?? 0, rank: LOCAL_EXTRA.has(b.id) ? -1 : bidBoards.has(b.id) ? 0 : 2, board: b })
    }
  }
  const scans = new Map((await prisma.workforceInitiativeScan.findMany({ select: { scopeKey: true, scannedAt: true, version: true } })).map((s) => [s.scopeKey, s]))
  const cutoff = now.getTime() - RESCAN_DAYS * 86_400_000
  const due = areas
    .filter((a) => { const s = scans.get(a.key); return !s || s.version < RESEARCH_VERSION || s.scannedAt.getTime() < cutoff })
    // Boards the owner named, boards that issue RFPs, states, then the hardest-hit places; the most layoffs first within each.
    .sort((a, b) => a.rank - b.rank || b.layoffs - a.layoffs)
  return { due, total: areas.length }
}

/** Our own facts for the area, given to the model for the pitch and used in the score. */
async function factsFor(a: Area, now: Date): Promise<Facts> {
  const since = new Date(now.getTime() - 365 * 86_400_000)
  const keys = a.kind === 'board' ? boardCountyKeys(a.board) : 'all'
  const inArea = (name: string) => keys === 'all' || keys.includes(countyKey(name).replace(/\s+/g, ''))
  const [labor, geo, notices] = await Promise.all([
    prisma.countyLabor.findMany({ where: { state: a.state }, select: { name: true, laborForce: true, unemployed: true } }),
    prisma.geoArea.findMany({ where: { state: a.state, level: 'COUNTY' }, select: { name: true, dataCenterCount: true } }),
    prisma.warnNotice.findMany({
      where: { dismissedAt: null, noticeDate: { gte: since }, ...(a.kind === 'board' ? { workforceBoardId: a.board.id } : { state: a.state }) },
      select: { employer: true, employees: true },
      take: 2000,
    }),
  ])
  const counties = labor.filter((c) => inArea(c.name))
  const lf = counties.reduce((s, c) => s + (c.laborForce ?? 0), 0)
  const un = counties.reduce((s, c) => s + (c.unemployed ?? 0), 0)
  const byEmployer = new Map<string, number>()
  for (const n of notices) byEmployer.set(n.employer, (byEmployer.get(n.employer) ?? 0) + (n.employees ?? 0))
  const top = [...byEmployer.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([e, w]) => `${e}${w ? ` (${w.toLocaleString('en-US')})` : ''}`)
  return {
    laborForce: lf || null,
    unemployment: lf ? `${((un / lf) * 100).toFixed(1)}%` : null,
    layoffs12mo: [...byEmployer.values()].reduce((s, w) => s + w, 0),
    topLayoffs: top,
    dataCenters: geo.filter((g) => inArea(g.name)).reduce((s, g) => s + g.dataCenterCount, 0),
    communityName: a.kind === 'board' ? a.board.name : STATE_NAMES[a.state] ?? a.state,
  }
}

function promptFor(a: Area, f: Facts, known: string[]): string {
  const stateName = STATE_NAMES[a.state] ?? a.state
  const where = a.kind === 'state'
    ? `Area: the state of ${stateName} (${a.state}). Find the governor's and statewide initiatives and statewide signals. Leave out city and county programs; they are researched separately.`
    : `Area: the service area of ${a.board.name}, a workforce board in ${stateName} (${a.state}) covering ${a.board.statewide || !a.board.counties.length ? 'the whole state' : `${a.board.counties.map((c) => c.replace(/\b\w/g, (m) => m.toUpperCase())).join(', ')} ${a.board.counties.length === 1 ? 'County' : 'counties'}`}. Find the mayors' and county leaders' initiatives, local employers' retraining, local white-collar retraining, programs attracting professionals here, and local data-center and AI-worry signals. Leave out statewide programs unless something local is attached to them.`
  const facts = [
    f.laborForce ? `Labor force: ${f.laborForce.toLocaleString('en-US')}${f.unemployment ? `, unemployment ${f.unemployment}` : ''}.` : null,
    f.layoffs12mo ? `Layoffs filed in the last 12 months: ${f.layoffs12mo.toLocaleString('en-US')} jobs${f.topLayoffs.length ? `, largest: ${f.topLayoffs.join('; ')}` : ''}.` : 'No layoff filings on record in the last 12 months.',
    f.dataCenters ? `Data centers on record in the area: ${f.dataCenters}.` : null,
  ].filter(Boolean).join(' ')
  return `${where}\n\nArea facts from NextChapter's data (use them in the pitch): ${facts}\n\nAlready known in ${stateName} (reuse the exact name if you find the same program): ${known.length ? known.join('; ') : 'none yet'}.`
}

function costOf(u: Anthropic.Usage): number {
  const searches = u.server_tool_use?.web_search_requests ?? 0
  const input = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
  const long = input > 100_000
  return input * (long ? PRICE.longInput : PRICE.input) + u.output_tokens * (long ? PRICE.longOutput : PRICE.output) + searches * PRICE.search
}

const urlKey = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase()

async function research(a: Area, prompt: string): Promise<{ initiatives: Initiative[]; signals: AreaSignal[]; costUsd: number; error: string | null; dropped: number }> {
  const client = getAnthropicClient()
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: prompt }]
  const seen = new Set<string>()
  let cost = 0
  let text = ''
  let stop: string | null = null
  let calls = 0
  for (let i = 0; i <= MAX_CONTINUATIONS; i++) {
    calls++
    const res = await client.messages.stream({
      model: INITIATIVES_MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: MAX_SEARCHES, user_location: { type: 'approximate', country: 'US' } }],
      messages,
    }).finalMessage()
    cost += costOf(res.usage)
    for (const b of res.content) {
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) seen.add(urlKey(r.url))
    }
    // A paused turn (pause_turn) continues the same answer, so its text adds to what came before; keeping only the last part cut
    // the JSON in two and lost the area ("no usable reply", about one area a run, 2026-12-04).
    text += res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    stop = res.stop_reason
    if (stop === 'refusal') return { initiatives: [], signals: [], costUsd: cost, error: 'refused', dropped: 0 }
    if (stop === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue }
    break
  }
  const parsed = parseResearch(text, a.state)
  // Only what the searches actually returned: an initiative or signal whose link was not in the results is dropped.
  const initiatives = parsed.initiatives.filter((i) => seen.has(urlKey(i.sourceUrl)))
  const signals = parsed.signals.filter((s) => seen.has(urlKey(s.url)))
  const dropped = parsed.initiatives.length - initiatives.length + parsed.signals.length - signals.length
  const empty = /"initiatives"\s*:\s*\[\s*\]/.test(text)
  // Say why an area came back empty: items without a name, sponsor, source link or summary are dropped by design, which is not a fault.
  const written = salvageArray(cleanJsonText(text), 'initiatives').length
  const error = stop === 'max_tokens' ? 'ran out of room; kept what parsed'
    : parsed.initiatives.length || empty ? null
      : written ? `${written} item${written === 1 ? '' : 's'} written, none with a name, sponsor, source link and summary`
        : `no usable reply (${text.length} characters, ${(text.match(/"initiatives"\s*:/g) ?? []).length} copies, ${calls} calls, stop ${stop}): "${text.trim().slice(0, 120)}…${text.trim().slice(-120)}"`
  return { initiatives, signals, costUsd: cost, error, dropped }
}

// ── CRM ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const INT_MAX = 2_147_483_647
const ORG_TYPE_BY_KIND: Record<OrgKind, CrmOrgType> = { GOVERNMENT: 'GOVERNMENT', NONPROFIT: 'NONPROFIT', FUNDER: 'FOUNDATION', EMPLOYER: 'EMPLOYER', EDUCATION: 'UNIVERSITY', OTHER: 'OTHER' }
const SPONSOR_KIND: Record<InitiativeKind, OrgKind> = { MAYOR: 'GOVERNMENT', GOVERNOR: 'GOVERNMENT', EMPLOYER_RETRAINING: 'EMPLOYER', WHITE_COLLAR_RETRAINING: 'OTHER', TALENT_ATTRACTION: 'OTHER', OTHER: 'OTHER' }
const PERSON_ROLE: Record<OrgKind, CrmPersonRole> = { GOVERNMENT: 'WORKFORCE_STAFF', NONPROFIT: 'BD_PARTNER', FUNDER: 'GRANTS', EMPLOYER: 'LEARNING_DEV_HEAD', EDUCATION: 'HIGHER_ED_ADMIN', OTHER: 'BD_PARTNER' }

async function orgFor(name: string, kind: OrgKind, state: string): Promise<string | null> {
  const clean = name.split(/\s*[;/]\s*|\s+\(/)[0].trim().slice(0, 200)
  const key = normalizeOrgName(clean)
  if (!key) return null
  const found = await prisma.crmOrganization.findUnique({ where: { canonicalNameNormalized: key }, select: { id: true } })
  if (found) return found.id
  return (await prisma.crmOrganization.create({
    data: { name: clean, canonicalNameNormalized: key, orgTypes: [ORG_TYPE_BY_KIND[kind]], usState: state, notes: 'Found by the workforce initiatives research.' },
    select: { id: true },
  })).id
}

type Row = Awaited<ReturnType<typeof prisma.workforceInitiative.findUniqueOrThrow>>
const asContacts = (j: Prisma.JsonValue): InitiativeContact[] => (Array.isArray(j) ? (j as unknown as InitiativeContact[]) : [])
const asFunders = (j: Prisma.JsonValue): { name: string; kind: OrgKind; amount: number | null }[] => (Array.isArray(j) ? (j as unknown as { name: string; kind: OrgKind; amount: number | null }[]) : [])
const asPitch = (j: Prisma.JsonValue): { why: string[]; opening: string; ask: string } | null => (j && typeof j === 'object' && !Array.isArray(j) ? (j as unknown as { why: string[]; opening: string; ask: string }) : null)

function noteBody(r: Row): string {
  const pitch = asPitch(r.pitch)
  return [
    `${KIND_LABELS[r.kind as InitiativeKind] ?? r.kind} · ${r.audience === 'WHITE_COLLAR' ? 'white-collar' : r.audience === 'BLUE_COLLAR' ? 'blue-collar' : 'white- and blue-collar'} · ${r.status.toLowerCase()} · rank ${Math.round(r.score)}`,
    r.summary,
    r.moneyKind ? `Money: ${MONEY_LABELS[r.moneyKind as MoneyKind] ?? r.moneyKind}${r.dollars ? ` · ${moneyLabel(r.dollars)}` : ''}${r.nextDeadline ? ` · deadline ${r.nextDeadline.toISOString().slice(0, 10)}` : ''}${r.moneyNote ? ` · ${r.moneyNote}` : ''}` : null,
    asContacts(r.contacts).length ? `People: ${asContacts(r.contacts).map((c) => `${c.name}${c.title ? `, ${c.title}` : ''} (${c.org})`).join('; ')}` : null,
    pitch ? `Pitch: ${pitch.opening}` : null,
    `Source: ${r.sourceUrl}${r.sourceDate ? ` (${r.sourceDate.toISOString().slice(0, 10)})` : ''}`,
    `Details: ${DETAIL_BASE}/${r.id}`,
    'TO VERIFY: found by web research, not checked by hand.',
  ].filter(Boolean).join('\n')
}

async function upsertNote(orgId: string, ref: string, r: Row) {
  const subject = `Workforce initiative: ${r.name}`.slice(0, 200)
  const prev = await prisma.crmActivity.findFirst({ where: { sourceRef: ref }, select: { id: true } })
  if (prev) await prisma.crmActivity.update({ where: { id: prev.id }, data: { subject, body: noteBody(r) } })
  else await prisma.crmActivity.create({ data: { type: 'NOTE', direction: 'INBOUND', occurredAt: r.foundAt, orgId, subject, body: noteBody(r), isAutoLogged: true, sourceRef: ref } })
}

interface Pipeline { id: string; identified: string; dormant: string }

/** Files one initiative in the CRM: organizations, notes, people, and the ranked opportunity. Idempotent. */
async function fileToCrm(r: Row, pipeline: Pipeline): Promise<{ opportunityCreated: boolean; peopleCreated: number }> {
  const orgId = r.crmOrgId ?? await orgFor(r.sponsor, SPONSOR_KIND[r.kind as InitiativeKind] ?? 'OTHER', r.state)
  if (!orgId) return { opportunityCreated: false, peopleCreated: 0 }
  await upsertNote(orgId, `workforce-initiative:${r.id}`, r)
  for (const f of asFunders(r.funders)) {
    const fid = await orgFor(f.name, f.kind, r.state)
    if (fid && fid !== orgId) await upsertNote(fid, `workforce-initiative:${r.id}:funder:${fid}`, r)
  }

  const pitch = asPitch(r.pitch)
  const dollars = r.dollars ? Math.min(INT_MAX, Number(r.dollars)) : null
  const deadline = r.nextDeadline && r.nextDeadline.getTime() > Date.now() ? r.nextDeadline : null
  const data = {
    title: `${r.name}${r.communityName && r.communityName !== r.sponsor ? ` (${r.communityName})` : ''}`.slice(0, 250),
    url: r.sourceUrl, orgId, priorityScore: r.score, priorityWhy: r.scoreWhy, priorityComputedAt: new Date(),
    amountUsdMin: dollars, amountUsdMax: dollars,
    nextStep: (pitch?.opening ?? r.moneyNote ?? r.summary).slice(0, 1000), nextStepDueAt: deadline,
  }
  let opportunityId = r.crmOpportunityId && (await prisma.crmOpportunity.findUnique({ where: { id: r.crmOpportunityId }, select: { id: true } }))?.id
  let opportunityCreated = false
  if (opportunityId) await prisma.crmOpportunity.update({ where: { id: opportunityId }, data })
  else {
    opportunityId = (await prisma.crmOpportunity.create({ data: { ...data, pipelineId: pipeline.id, stageId: pipeline.identified, probability: 0.02 }, select: { id: true } })).id
    opportunityCreated = true
  }

  let peopleCreated = 0
  const contacts = asContacts(r.contacts)
  // Whoever drives or runs it leads the opportunity; a funder's lead only when nobody else is named.
  const ordered = [...contacts].sort((x, y) => Number(x.role === 'FUNDER') - Number(y.role === 'FUNDER'))
  for (const c of ordered) {
    if (c.personId) continue
    const cOrg = await orgFor(c.org, c.orgKind, r.state) ?? orgId
    const p = await fileRfpContact({
      orgId: cOrg,
      contact: { fullName: c.name, title: c.title, email: c.email, phone: c.phone },
      rfp: { title: `Workforce initiative: ${r.name}`, url: `${DETAIL_BASE}/${r.id}`, source: 'workforce initiative' },
      role: PERSON_ROLE[c.orgKind] ?? 'BD_PARTNER',
      opportunityId,
    })
    c.personId = p.personId
    if (p.created) peopleCreated++
    if (p.personId && c.linkedinUrl) await prisma.crmPerson.updateMany({ where: { id: p.personId, linkedinUrl: null }, data: { linkedinUrl: c.linkedinUrl } })
  }
  const lead = ordered.find((c) => c.personId)?.personId ?? null
  await prisma.workforceInitiative.update({
    where: { id: r.id },
    data: { crmOrgId: orgId, crmOpportunityId: opportunityId, crmPersonId: lead, contacts: contacts as unknown as Prisma.InputJsonValue },
  })
  return { opportunityCreated, peopleCreated }
}

/** A row combined into another, or replaced by newer research: off the lists, its opportunity moved to Dormant with the reason. */
async function retire(id: string, opportunityId: string | null, why: string, pipeline: Pipeline, mergedIntoId: string | null = null) {
  await prisma.workforceInitiative.update({ where: { id }, data: { supersededAt: new Date(), mergedIntoId } })
  if (opportunityId) await prisma.crmOpportunity.updateMany({ where: { id: opportunityId }, data: { stageId: pipeline.dormant, nextStep: why.slice(0, 1000) } })
}

// ── Storing ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function mergeContacts(a: InitiativeContact[], b: InitiativeContact[]): InitiativeContact[] {
  const out = [...a]
  for (const c of b) {
    const prev = out.find((x) => x.name.toLowerCase() === c.name.toLowerCase())
    if (!prev) out.push(c)
    else Object.assign(prev, { title: prev.title ?? c.title, email: prev.email ?? c.email, phone: prev.phone ?? c.phone, linkedinUrl: prev.linkedinUrl ?? c.linkedinUrl, personId: prev.personId ?? c.personId })
  }
  return out.slice(0, 8)
}

async function store(a: Area, items: Initiative[], f: Facts, signals: AreaSignal[], now: Date): Promise<Row[]> {
  const ctx: AreaContext = {
    laborForce: f.laborForce, layoffs12mo: f.layoffs12mo, now,
    dataCenters: f.dataCenters + signals.filter((s) => s.kind === 'DATA_CENTER').length,
    aiConcern: signals.filter((s) => s.kind === 'AI_CONCERN').length,
  }
  const active = await prisma.workforceInitiative.findMany({
    where: { state: a.state, supersededAt: null },
    select: { id: true, key: true, name: true, state: true, sourceUrl: true },
  })
  const rows: Row[] = []
  for (const i of items) {
    const key = initiativeKey(i)
    const { score, parts } = scoreInitiative(i, ctx)
    const local = a.kind === 'board' && i.level !== 'STATE'
    const match = active.find((x) => x.key === key) ?? active.find((x) => sameInitiative(x, i))
    const fields = {
      kind: i.kind, sponsor: i.sponsor, level: i.level, city: i.city, audience: i.audience, summary: i.summary, status: i.status,
      ...(i.dollars ? { dollars: BigInt(i.dollars) } : {}), ...(i.people ? { people: i.people } : {}),
      sourceDate: i.sourceDate, funders: i.funders as unknown as Prisma.InputJsonValue, moneyKind: i.moneyKind, moneyNote: i.moneyNote,
      nextDeadline: i.nextDeadline, servesDisplaced: i.servesDisplaced, pitch: (i.pitch ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
      score, scoreWhy: scoreWhy(parts), scoreParts: parts as unknown as Prisma.InputJsonValue, version: RESEARCH_VERSION,
      ...(local ? { communityName: f.communityName, communityLaborForce: f.laborForce } : i.level === 'STATE' ? { communityName: STATE_NAMES[a.state] ?? a.state } : {}),
      contactName: i.contacts[0]?.name ?? null, contactTitle: i.contacts[0]?.title ?? null, contactEmail: i.contacts[0]?.email ?? null, contactPhone: i.contacts[0]?.phone ?? null,
    }
    if (match) {
      const prev = await prisma.workforceInitiative.findUniqueOrThrow({ where: { id: match.id } })
      rows.push(await prisma.workforceInitiative.update({
        where: { id: match.id },
        data: {
          ...fields, name: prev.version < RESEARCH_VERSION ? i.name : prev.name, sourceUrl: prev.version < RESEARCH_VERSION ? i.sourceUrl : prev.sourceUrl,
          boardIds: [...new Set([...prev.boardIds, ...a.boardIds])], counties: a.kind === 'board' && local ? a.board.counties : prev.counties,
          contacts: mergeContacts(prev.version < RESEARCH_VERSION ? [] : asContacts(prev.contacts), i.contacts) as unknown as Prisma.InputJsonValue,
        },
      }))
    } else {
      const row = await prisma.workforceInitiative.create({
        data: { ...fields, key, name: i.name, state: i.state, sourceUrl: i.sourceUrl, counties: a.kind === 'board' && local ? a.board.counties : [], boardIds: a.boardIds, contacts: i.contacts as unknown as Prisma.InputJsonValue },
      })
      active.push({ id: row.id, key, name: row.name, state: row.state, sourceUrl: row.sourceUrl })
      rows.push(row)
    }
  }
  if (signals.length) {
    await prisma.workforceAreaSignal.createMany({
      data: signals.map((s) => ({ scopeKey: a.key, state: a.state, boardId: a.kind === 'board' ? a.board.id : null, kind: s.kind, title: s.title, detail: s.detail, eventDate: s.eventDate, url: s.url })),
      skipDuplicates: true,
    })
  }
  return rows
}

/** Combines duplicates: the same initiative stored twice in a state becomes one row (the newer research, then the higher rank). */
async function combineDuplicates(states: string[], pipeline: Pipeline): Promise<number> {
  let combined = 0
  for (const state of states) {
    const rows = await prisma.workforceInitiative.findMany({
      where: { state, supersededAt: null },
      orderBy: [{ version: 'desc' }, { score: 'desc' }],
      select: { id: true, name: true, state: true, sourceUrl: true, crmOpportunityId: true, boardIds: true },
    })
    const kept: typeof rows = []
    for (const r of rows) {
      const into = kept.find((k) => sameInitiative(k, r))
      if (!into) { kept.push(r); continue }
      const [w, l] = await Promise.all([
        prisma.workforceInitiative.findUniqueOrThrow({ where: { id: into.id }, select: { contacts: true, boardIds: true } }),
        prisma.workforceInitiative.findUniqueOrThrow({ where: { id: r.id }, select: { contacts: true } }),
      ])
      await prisma.workforceInitiative.update({
        where: { id: into.id },
        data: { boardIds: [...new Set([...w.boardIds, ...r.boardIds])], contacts: mergeContacts(asContacts(w.contacts), asContacts(l.contacts)) as unknown as Prisma.InputJsonValue },
      })
      await retire(r.id, r.crmOpportunityId, `Combined into "${into.name}" (same initiative): ${DETAIL_BASE}/${into.id}`, pipeline, into.id)
      combined++
    }
  }
  return combined
}

// ── The run ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface InitiativesRunResult {
  areas: number; found: number; signals: number; unsourcedDropped: number; opportunitiesCreated: number; peopleCreated: number; combined: number; retired: number
  costUsd: number; spentToday: number; remaining: number; totalAreas: number; stoppedFor: 'done' | 'budget' | 'time' | null; errors: string[]
}

export async function runInitiativeResearch(opts: { maxAreas?: number; deadlineMs?: number; concurrency?: number; dailyBudgetUsd?: number; now?: Date } = {}): Promise<InitiativesRunResult> {
  const started = Date.now()
  const now = opts.now ?? new Date()
  const budget = opts.dailyBudgetUsd ?? DAILY_BUDGET_USD
  const pipe = await prisma.crmPipeline.findUnique({ where: { key: PIPELINE_KEY }, select: { id: true, stages: { select: { id: true, key: true } } } })
  const identified = pipe?.stages.find((s) => s.key === 'identified')?.id
  const dormant = pipe?.stages.find((s) => s.key === 'dormant')?.id
  if (!pipe || !identified || !dormant) throw new Error(`CRM pipeline ${PIPELINE_KEY} is missing: apply prisma/manual/2026-12-03-workforce-initiatives.sql`)
  const pipeline: Pipeline = { id: pipe.id, identified, dormant }
  const dayStart = new Date(now); dayStart.setUTCHours(0, 0, 0, 0)
  // The cap counts this research version's spend only: the first, costlier version's spend on the same day does not hold it back.
  const spent = await prisma.workforceInitiativeScan.aggregate({ where: { scannedAt: { gte: dayStart }, version: { gte: RESEARCH_VERSION } }, _sum: { costUsd: true } })
  const res: InitiativesRunResult = { areas: 0, found: 0, signals: 0, unsourcedDropped: 0, opportunitiesCreated: 0, peopleCreated: 0, combined: 0, retired: 0, costUsd: 0, spentToday: spent._sum.costUsd ?? 0, remaining: 0, totalAreas: 0, stoppedFor: null, errors: [] }

  const { due, total } = await areasDue(now)
  res.totalAreas = total
  const queue = due.slice(0, opts.maxAreas ?? 8)
  const touched = new Set<string>()
  const worker = async () => {
    for (;;) {
      if (opts.deadlineMs && Date.now() - started > opts.deadlineMs) { res.stoppedFor ??= 'time'; return }
      if (res.spentToday >= budget) { res.stoppedFor ??= 'budget'; return }
      const a = queue.shift()
      if (!a) return
      try {
        const f = await factsFor(a, now)
        const known = (await prisma.workforceInitiative.findMany({ where: { state: a.state, supersededAt: null }, orderBy: { score: 'desc' }, take: 60, select: { name: true } })).map((k) => k.name)
        const r = await research(a, promptFor(a, f, known))
        res.costUsd += r.costUsd
        res.spentToday += r.costUsd
        if (r.error) res.errors.push(`${a.key}: ${r.error}`)
        res.unsourcedDropped += r.dropped
        const rows = await store(a, r.initiatives, f, r.signals, now)
        for (const row of rows) {
          const fr = await fileToCrm(row, pipeline).catch((e: unknown) => { res.errors.push(`${row.name}: ${e instanceof Error ? e.message.slice(0, 120) : 'CRM filing failed'}`); return null })
          if (fr?.opportunityCreated) res.opportunitiesCreated++
          res.peopleCreated += fr?.peopleCreated ?? 0
        }
        // A state's statewide rows from the first research pass that this pass did not find again are retired.
        if (a.kind === 'state' && (!r.error || r.initiatives.length)) {
          const stale = await prisma.workforceInitiative.findMany({ where: { state: a.state, level: 'STATE', version: { lt: RESEARCH_VERSION }, supersededAt: null }, select: { id: true, crmOpportunityId: true } })
          for (const s of stale) { await retire(s.id, s.crmOpportunityId, 'Not found again by the newer research (who runs it, money we can reach): dormant.', pipeline); res.retired++ }
        }
        touched.add(a.state)
        res.found += rows.length
        res.signals += r.signals.length
        res.areas++
        if (!r.error || r.initiatives.length) {
          await prisma.workforceInitiativeScan.upsert({
            where: { scopeKey: a.key },
            create: { scopeKey: a.key, scannedAt: new Date(), found: rows.length, costUsd: r.costUsd, error: r.error, version: RESEARCH_VERSION },
            update: { scannedAt: new Date(), found: rows.length, costUsd: r.costUsd, error: r.error, version: RESEARCH_VERSION },
          })
        } else {
          // Count the spend even when the area failed, so the daily cap holds.
          const failedKey = `failed:${a.key}:${Date.now()}`
          await prisma.workforceInitiativeScan.upsert({ where: { scopeKey: failedKey }, create: { scopeKey: failedKey, scannedAt: new Date(), costUsd: r.costUsd, error: r.error, version: RESEARCH_VERSION }, update: {} })
        }
      } catch (e) {
        res.errors.push(`${a.key}: ${e instanceof Error ? e.message.slice(0, 200) : 'failed'}`)
      }
    }
  }
  await Promise.all(Array.from({ length: opts.concurrency ?? 4 }, worker))
  // Duplicates: the states touched now, and every state with rows from the first pass (cheap: a few narrow rows a state).
  const firstPass = (await prisma.workforceInitiative.findMany({ where: { supersededAt: null, version: { lt: RESEARCH_VERSION } }, distinct: ['state'], select: { state: true } })).map((s) => s.state)
  res.combined = await combineDuplicates([...new Set([...touched, ...firstPass])], pipeline)
  res.remaining = (await areasDue(now)).due.length
  res.stoppedFor ??= res.remaining ? null : 'done'
  res.costUsd = Math.round(res.costUsd * 100) / 100
  res.spentToday = Math.round(res.spentToday * 100) / 100
  return res
}

// ── Reading, for the pages ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The initiatives that reach a board: its own and its state's, best first. */
export async function initiativesForBoard(board: { id: string; state: string }) {
  return prisma.workforceInitiative.findMany({
    where: { supersededAt: null, OR: [{ boardIds: { has: board.id }, level: { not: 'STATE' } }, { state: board.state, level: 'STATE' }] },
    orderBy: { score: 'desc' },
    take: 40,
    select: { id: true, kind: true, name: true, sponsor: true, level: true, moneyKind: true, nextDeadline: true, dollars: true, status: true, contacts: true, score: true, communityName: true },
  })
}

// ── Re-ranking stored initiatives ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The area figures each live initiative is scored on, read fresh each night: people laid off and how many layoffs (WARN notices by
 * notice date, as the research step counts them) in 12 months and in 90 days at its boards, or its state's for a statewide one;
 * local signals (data centers, worry about AI); the state's workers for a statewide one; and how many other live initiatives share
 * its sponsor. Grouped queries only: ~560 board rows, ~50 state rows, ~1.3k signal groups, ~50 labor rows.
 */
async function initiativeAreas(rows: { id: string; level: string; state: string; boardIds: string[]; communityLaborForce: number | null; sponsor: string }[], now: Date) {
  const y = new Date(now.getTime() - 365 * 86_400_000), q = new Date(now.getTime() - 90 * 86_400_000)
  type L = { k: string; people: number | null; events: number; recent: number | null }
  const byBoard = new Map((await prisma.$queryRaw<L[]>`
    select "workforceBoardId" as k, sum(employees)::int as people, count(*)::int as events,
      sum(employees) filter (where "noticeDate" >= ${q})::int as recent
    from "WarnNotice" where "workforceBoardId" is not null and "dismissedAt" is null and "noticeDate" >= ${y} group by 1`).map((r) => [r.k, r]))
  const byState = new Map((await prisma.$queryRaw<L[]>`
    select state as k, sum(employees)::int as people, count(*)::int as events,
      sum(employees) filter (where "noticeDate" >= ${q})::int as recent
    from "WarnNotice" where state is not null and "dismissedAt" is null and "noticeDate" >= ${y} group by 1`).map((r) => [r.k, r]))
  type S = { k: string; kind: string; n: number }
  const sigBoard = await prisma.$queryRaw<S[]>`select "boardId" as k, kind, count(*)::int as n from "WorkforceAreaSignal" where "boardId" is not null group by 1, 2`
  const sigState = await prisma.$queryRaw<S[]>`select state as k, kind, count(*)::int as n from "WorkforceAreaSignal" group by 1, 2`
  const sig = (list: S[]) => { const m = new Map<string, { ai: number; dc: number }>(); for (const r of list) { const v = m.get(r.k) ?? { ai: 0, dc: 0 }; if (r.kind === 'AI_CONCERN') v.ai += r.n; if (r.kind === 'DATA_CENTER') v.dc += r.n; m.set(r.k, v) } return m }
  const sb = sig(sigBoard), ss = sig(sigState)
  const stateWorkers = new Map((await prisma.$queryRaw<{ k: string; lf: number | null }[]>`select state as k, sum("laborForce")::int as lf from "CountyLabor" group by 1`).map((r) => [r.k, r.lf]))
  const sponsors = new Map<string, number>()
  for (const r of rows) { const k = normalizeOrgName(r.sponsor); if (k) sponsors.set(k, (sponsors.get(k) ?? 0) + 1) }

  return (r: (typeof rows)[number]): AreaContext => {
    const statewide = r.level === 'STATE' || r.boardIds.length === 0
    const ls = statewide ? [byState.get(r.state)].filter((x): x is L => !!x) : r.boardIds.map((b) => byBoard.get(b)).filter((x): x is L => !!x)
    const sg = statewide ? [ss.get(r.state)].filter(Boolean) : r.boardIds.map((b) => sb.get(b)).filter(Boolean)
    return {
      laborForce: statewide ? stateWorkers.get(r.state) ?? null : r.communityLaborForce,
      layoffs12mo: ls.reduce((s, x) => s + (x.people ?? 0), 0),
      layoffEvents12mo: ls.reduce((s, x) => s + x.events, 0),
      layoffs90d: ls.reduce((s, x) => s + (x.recent ?? 0), 0),
      dataCenters: sg.reduce((s, x) => s + x!.dc, 0),
      aiConcern: sg.reduce((s, x) => s + x!.ai, 0),
      sameSponsor: Math.max(0, (sponsors.get(normalizeOrgName(r.sponsor)) ?? 1) - 1),
      now,
    }
  }
}

/**
 * Re-ranks every live initiative from what is stored and the area figures read fresh (initiativeAreas), so a scoring change or a
 * new layoff reaches all of them without new research. Also writes the rank and the pitch (what we sell, what stands in the way)
 * on each one's lead. Nightly, from the crm-scores cron. Data: ~1k rows with their contacts and summary plus the grouped area
 * figures, ~3 MB a run.
 */
export async function rescoreStoredInitiatives(now = new Date()): Promise<{ rescored: number }> {
  const rows = await prisma.workforceInitiative.findMany({
    where: { supersededAt: null, mergedIntoId: null },
    select: {
      id: true, audience: true, status: true, level: true, sourceDate: true, contacts: true, funders: true, moneyKind: true,
      nextDeadline: true, servesDisplaced: true, summary: true, name: true, sponsor: true, pitch: true, crmOpportunityId: true,
      dollars: true, state: true, boardIds: true, communityLaborForce: true,
    },
  })
  const areaFor = await initiativeAreas(rows, now)
  const pitches: { id: string; offers: string[]; constraints: string[] }[] = []
  let rescored = 0
  for (const r of rows) {
    const contacts = asContacts(r.contacts)
    const i = {
      audience: r.audience, status: r.status, level: r.level, sourceDate: r.sourceDate, contacts,
      funders: (Array.isArray(r.funders) ? r.funders : []) as unknown as Initiative['funders'],
      moneyKind: (r.moneyKind ?? 'NONE'), nextDeadline: r.nextDeadline, servesDisplaced: r.servesDisplaced,
      name: r.name, sponsor: r.sponsor, summary: r.summary, dollars: r.dollars == null ? null : Number(r.dollars),
    } as Parameters<typeof scoreInitiative>[0]
    const { parts, score } = scoreInitiative(i, areaFor(r))
    const why = scoreWhy(parts)
    await prisma.workforceInitiative.update({ where: { id: r.id }, data: { score, scoreWhy: why, scoreParts: parts as unknown as Prisma.InputJsonValue } })
    if (r.crmOpportunityId) {
      await prisma.crmOpportunity.updateMany({
        where: { id: r.crmOpportunityId, priorityOverride: null },
        data: { priorityScore: score, priorityWhy: why, priorityComputedAt: now },
      })
      const ask = r.pitch && typeof r.pitch === 'object' && !Array.isArray(r.pitch) ? String((r.pitch as { ask?: unknown }).ask ?? '') : ''
      const people = contacts.filter((c) => c.role !== 'FUNDER').length
      const pitchIn = {
        pipelineKey: PIPELINE_KEY, text: `${r.name} ${r.summary} ${ask}`, audience: r.audience, moneyKind: r.moneyKind, level: r.level,
        deadline: r.nextDeadline, contactCount: people, now,
      }
      pitches.push({ id: r.crmOpportunityId, offers: pitchOffers(pitchIn), constraints: pitchConstraints(pitchIn) })
    }
    rescored++
  }
  await writePitches(pitches)
  return { rescored }
}
