import 'server-only'
import { alertNewLayoff, withAlertRun } from './layoff-alert'
import { confirmNewsRecord } from './layoff-official'
import { readDivision } from './division'
import { prisma } from '@/lib/prisma'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { oneLine } from '@/lib/text/one-line'
import { findOrgByStrictKey } from '@/lib/crm/org-lookup'
import { strictOrgKey } from '@/lib/crm/normalize'
import { matchOrCreateCompanyForEmployer, loadCompanyIndex, type CompanyIndex } from './company-match'
import { WARN_SOURCES, WARN_USER_AGENT, RENDERED_STATES, FILE_STATES, SCRAPED_STATES, parseScrapedNotices, sourceUrl, isKnowledgeSector, type WarnRow, type ScrapedNotice } from './sources'
import { toWarnRows, type LayoffsFyiRow } from './layoffs'
import { TABLE_SPECS, makeTableParser, enrichGeorgia, parseGeorgiaGrid } from './states'
import { cleanEmployer } from './public-tracker'
import { sameEmployer } from './news-headline'
import { noticeCounty, noticeTowns, townKeys } from './notice-county'
import { noticeSector } from './industry-sector'
import { readFilingStatus, retiredFilings, withoutFilingStatus } from './filing-status'

/** Recorded as the "state" on sync runs so the tracker shows up in history. */
export const LAYOFFS_FYI_SOURCE = 'layoffs.fyi'
export const LAYOFFS_FYI_URL = 'https://layoffs.fyi/'

export interface WarnSyncResult {
  state: string
  fetched: number
  created: number
  promoted: number
  skippedSector: number
  skippedSmall: number
  skippedOld: number
  /** Staged but not auto-promoted, because the source has no sector field. */
  needsReview: number
  error?: string
}

/** Below this a filing is a small closure, not an outplacement opportunity. */
const MIN_EMPLOYEES = 40

/**
 * How far back a notice is worth storing at all.
 *
 * Several states publish their entire history on one page — Alabama lists a
 * thousand notices back to 2019, the Geographic Solutions portals go to 1999.
 * Someone laid off two years ago has already landed somewhere, so those rows
 * are not leads; they are just a slower sync and a review queue nobody can
 * face. Notices with no date at all are kept, since there is nothing to judge.
 */
const MAX_AGE_DAYS = 540

/**
 * Fetches a state's WARN notices, stages them, and promotes the ones worth
 * pursuing into outplacement leads.
 *
 * Staging first is the point: WARN covers every industry above the threshold,
 * so most filings are real layoffs and bad leads. Everything is kept, and only
 * knowledge-sector filings above the size floor become opportunities — which
 * means the promotion rule can be changed later without re-fetching, and a bad
 * rule cannot quietly fill the pipeline with restaurant closures.
 */
export const syncWarnState = (stateCode: string, promote = true): Promise<WarnSyncResult> => withAlertRun(() => syncWarnStateRun(stateCode, promote))

async function syncWarnStateRun(stateCode: string, promote = true): Promise<WarnSyncResult> {
  const source = WARN_SOURCES.find((s) => s.state === stateCode)
  if (!source) return { state: stateCode, fetched: 0, created: 0, promoted: 0, skippedSector: 0, skippedSmall: 0, skippedOld: 0, needsReview: 0, error: 'no_source' }

  const run = await prisma.warnSyncRun.create({ data: { state: stateCode } })
  const result: WarnSyncResult = { state: stateCode, fetched: 0, created: 0, promoted: 0, skippedSector: 0, skippedSmall: 0, skippedOld: 0, needsReview: 0 }

  try {
    let url: string
    let rows: WarnRow[]
    if (source.custom) {
      // A source read by its own code (Washington's grid is posted page by page).
      url = sourceUrl(source)
      rows = await source.custom()
    } else {
      // A source that only links to its data resolves that link first.
      url = source.resolve ? await source.resolve() : sourceUrl(source)

      const res = await fetch(url, {
        signal: AbortSignal.timeout(60_000),
        // Several state sites reject an unfamiliar user agent outright, so this
        // identifies as a browser rather than failing on half the country.
        headers: { 'User-Agent': WARN_USER_AGENT },
      })
      if (!res.ok) throw new Error(`${source.state} WARN returned ${res.status}`)
      const buf = Buffer.from(await res.arrayBuffer())
      rows = await source.parse(buf, url)
      // A state that files a PDF a year is read for last year too; a file that will not load is skipped.
      for (const extra of source.alsoUrls ? await source.alsoUrls(url) : []) {
        try {
          const r = await fetch(extra, { signal: AbortSignal.timeout(60_000), headers: { 'User-Agent': WARN_USER_AGENT } })
          if (r.ok) rows = [...rows, ...(await source.parse(Buffer.from(await r.arrayBuffer()), extra))]
        } catch (e) {
          // The primary file loaded; the extra one is only a wider window. Say so in the log, so a changed layout is not silent.
          console.error(`${stateCode}: extra WARN file ${extra} was skipped: ${e instanceof Error ? e.message : String(e)}`)
        }
      }
    }
    // A list shown a page at a time is read page by page, newest first, until a page is empty or older than the age limit.
    if (source.paginate) {
      const oldest = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000)
      for (let page = 2; page <= source.paginate.maxPages; page++) {
        const pageUrl = `${url}${url.includes('?') ? '&' : '?'}page=${page}`
        let more: WarnRow[]
        try {
          const r = await fetch(pageUrl, { signal: AbortSignal.timeout(60_000), headers: { 'User-Agent': WARN_USER_AGENT } })
          if (!r.ok) break
          more = await source.parse(Buffer.from(await r.arrayBuffer()), pageUrl)
        } catch (e) {
          console.error(`${stateCode}: page ${page} of the WARN list could not be read: ${e instanceof Error ? e.message : String(e)}`)
          break
        }
        if (!more.length) break
        rows = [...rows, ...more]
        const dated = more.filter((r) => r.noticeDate)
        if (dated.length && dated.every((r) => r.noticeDate! < oldest)) break
        await new Promise((r) => setTimeout(r, 300))
      }
    }
    // Sources that publish the headcount on a separate page fill it in here.
    if (source.enrich) rows = await source.enrich(rows)
    result.fetched = rows.length

    const staleBefore = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000)
    const [companies, known] = await Promise.all([loadCompanyIndex(), loadNoticeIndex()])

    for (const row of rows) {
      if (row.noticeDate && row.noticeDate < staleBefore) { result.skippedOld++; continue }

      const created = await stageNotice(row, url, companies, known)
      if (created) result.created++
      if (!promote) continue

      // A source with no sector cannot be triaged automatically: there is no
      // way to tell a software reduction from a cannery closure, and promoting
      // on size alone fills the pipeline with leads nobody will call. Those
      // notices stage and wait for a human.
      if (!source.hasIndustry) { result.needsReview++; continue }

      if (!isKnowledgeSector(row.industry)) { result.skippedSector++; continue }
      if (!row.employees || row.employees < MIN_EMPLOYEES) { result.skippedSmall++; continue }
      if (await promoteNotice(row, url)) result.promoted++
    }

    if (result.created) await retireReplacedNotices(stateCode)

    await prisma.warnSyncRun.update({
      where: { id: run.id },
      data: { finishedAt: new Date(), fetched: result.fetched, created: result.created, promoted: result.promoted },
    })
    return result
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await prisma.warnSyncRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), error: message } })
    return { ...result, error: message }
  }
}

/**
 * Dismisses the state's filings that a later revision replaced or the employer withdrew (filing-status.ts), so one layoff counts once.
 * A dismissed row stays on file, so the next sync does not add it again. Runs after new notices are filed; a failure costs the sync nothing.
 */
async function retireReplacedNotices(state: string): Promise<void> {
  try {
    const rows = await prisma.warnNotice.findMany({
      where: { state, source: 'WARN_FILING', noticeDate: { gte: new Date(Date.now() - 2 * 366 * 86_400_000) } },
      select: { id: true, state: true, employer: true, noticeDate: true, effectiveDate: true, employees: true, county: true, address: true, fetchedAt: true, dismissedAt: true },
    })
    const live = new Set(rows.filter((r) => !r.dismissedAt).map((r) => r.id))
    // A withdrawn notice is dismissed as it is filed, and still has to retire the notice it withdrew; no other dismissed row counts.
    const input = rows.filter((r) => !r.dismissedAt || readFilingStatus(r.employer).kind === 'rescinded')
    for (const r of retiredFilings(input)) {
      if (live.has(r.id)) await prisma.warnNotice.update({ where: { id: r.id }, data: { dismissedAt: new Date(), dismissReason: r.reason } })
    }
  } catch (e) {
    console.error(`${state}: replaced notices were not retired: ${e instanceof Error ? e.message : String(e)}`)
  }
}

/**
 * Strips characters Postgres will not accept in a text column.
 *
 * PDF-derived text is the reason this exists — a single NUL byte fails the
 * insert for the whole row — but it guards every source.
 */
function clean<T extends string | null>(value: T): T {
  if (typeof value !== 'string') return value
  return (value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim() || null) as T
}

/**
 * What is already on file, read once, so a notice seen before costs no query.
 *
 * Most of what a state publishes each week was there last week. Asking the
 * database about each row — a thousand questions for Indiana alone — was the
 * other half of why the weekly sync ran out of time.
 *
 * Keyed by state, employer and notice date, holding the headcounts on file
 * for that notice. The headcount is deliberately not part of the key: six
 * states publish it on a separate page per notice, and when that page fails
 * to load the same notice arrives without one. Matching on the count as well
 * stored it a second time — once as "75 workers", once as "unknown".
 */
type NoticeIndex = Map<string, Set<number | null>>
const noticeKey = (r: { state: string | null; normalizedEmployer: string; noticeDate: Date | null }) =>
  `${r.state ?? ''}|${r.normalizedEmployer}|${r.noticeDate ? r.noticeDate.toISOString().slice(0, 10) : ''}`
async function loadNoticeIndex(): Promise<NoticeIndex> {
  const rows = await prisma.warnNotice.findMany({ select: { state: true, normalizedEmployer: true, noticeDate: true, employees: true } })
  const index: NoticeIndex = new Map()
  for (const r of rows) {
    const key = noticeKey(r)
    if (!index.has(key)) index.set(key, new Set())
    index.get(key)!.add(r.employees)
  }
  return index
}

/** A news-reported layoff this close to a tracker row covers it. */
const NEWS_COVERS_DAYS = 45

async function coveredByNewsAnnouncement(row: WarnRow): Promise<boolean> {
  if (!row.noticeDate) return false
  const span = NEWS_COVERS_DAYS * 86_400_000
  const news = await prisma.warnNotice.findMany({
    where: {
      source: 'MANUAL_ANNOUNCEMENT', dismissedAt: null,
      noticeDate: { gte: new Date(row.noticeDate.getTime() - span), lte: new Date(row.noticeDate.getTime() + span) },
    },
    select: { id: true, normalizedEmployer: true, employees: true },
  })
  const hit = news.find((n) => sameEmployer(n.normalizedEmployer, row.normalizedEmployer))
  if (!hit) return false
  if (hit.employees == null && row.employees != null) {
    await prisma.warnNotice.update({ where: { id: hit.id }, data: { employees: row.employees } })
  }
  return true
}

/** Records the filing. Returns true when it is new. */
async function stageNotice(filed: WarnRow, sourceUrl: string, companies?: CompanyIndex, known?: NoticeIndex): Promise<boolean> {
  // A spreadsheet cell can wrap the name over two lines (Texas, 2026-12-15).
  const row = { ...filed, employer: oneLine(filed.employer) }
  const key = noticeKey(row)
  const onFile = known?.get(key)
  if (onFile) {
    if (onFile.has(row.employees)) return false
    // Same notice, headcount missing this time: nothing new to record.
    if (row.employees == null) return false
    // Same notice, and now we have the headcount it was stored without.
    if (onFile.has(null)) {
      const blank = await prisma.warnNotice.findFirst({
        where: { state: row.state, normalizedEmployer: row.normalizedEmployer, noticeDate: row.noticeDate, employees: null },
        select: { id: true },
      })
      if (blank) {
        await prisma.warnNotice.update({ where: { id: blank.id }, data: { employees: row.employees } })
        onFile.delete(null)
        onFile.add(row.employees)
        return false
      }
    }
  }

  const existing = await prisma.warnNotice.findFirst({
    where: {
      state: row.state, normalizedEmployer: row.normalizedEmployer,
      noticeDate: row.noticeDate, employees: row.employees,
    },
    select: { id: true },
  })
  if (existing) return false
  // A layoffs.fyi row (no state) for a layoff the news check already filed is
  // the same layoff: keep the news row, fill its headcount if it had none.
  if (row.state == null && await coveredByNewsAnnouncement(row)) return false
  // A withdrawn notice is kept on file, dismissed: it is not a layoff, so no company, no alert and no outreach.
  if (row.state && readFilingStatus(row.employer).kind === 'rescinded') {
    await prisma.warnNotice.create({
      data: {
        state: row.state, employer: clean(row.employer), normalizedEmployer: row.normalizedEmployer,
        noticeDate: row.noticeDate, effectiveDate: row.effectiveDate, employees: row.employees,
        layoffType: clean(row.layoffType), county: clean(row.county), address: clean(row.address), industry: clean(row.industry), sourceUrl,
        dismissedAt: new Date(), dismissReason: 'Rescinded by the employer (state filing)',
      },
    })
    if (known) known.set(key, new Set([...(known.get(key) ?? []), row.employees]))
    return true
  }
  const match = await matchOrCreateCompanyForEmployer(withoutFilingStatus(row.employer), companies)
  const placed = await placeNewNotice(row, match.companyId)
  const created = await prisma.warnNotice.create({
    select: { id: true },
    data: {
      state: row.state, employer: clean(row.employer), normalizedEmployer: row.normalizedEmployer,
      noticeDate: row.noticeDate, effectiveDate: row.effectiveDate, employees: row.employees,
      layoffType: clean(row.layoffType), county: placed.county, address: clean(row.address),
      industry: clean(row.industry), sourceUrl,
      ...placed.sector,
      division: readDivision(withoutFilingStatus(row.employer)),
      companyId: match.companyId,
      companyMatchStatus: match.status,
      ...(match.candidates ? { companyMatchCandidates: match.candidates } : {}),
    },
  })
  if (known) {
    if (!known.has(key)) known.set(key, new Set())
    known.get(key)!.add(row.employees)
  }
  // A layoff we already hold from news gets this filing on the same record, and Justin hears it is official. A layoffs.fyi row is a report, not a filing.
  if (row.state && row.noticeDate && !/layoffs\.fyi/i.test(sourceUrl)) {
    await confirmNewsRecord({
      kind: 'warn', employer: clean(row.employer) ?? row.employer, normalizedEmployer: row.normalizedEmployer, state: row.state,
      county: clean(row.county), noticeDate: row.noticeDate, effectiveDate: row.effectiveDate ?? null, employees: row.employees, sourceUrl,
    })
  }
  // A state filing is official, so it is confirmed. Alerts only on 250+ jobs or
  // an employer already in the CRM, and never throws.
  await alertNewLayoff({
    noticeId: created.id, employer: clean(row.employer) ?? row.employer, normalizedEmployer: row.normalizedEmployer,
    employees: row.employees, percent: null, ...(sourceUrl === LAYOFFS_FYI_URL ? { kind: 'news' as const, confirmed: false } : { kind: 'warn' as const, confirmed: true }), sourceUrl,
  })
  return true
}

type OrgIndex = { id: string; name: string; orgTypes: string[]; goals?: string[] }[]

/** Turns a staged notice into an organization, a profile and an opportunity. */
async function promoteNotice(filed: WarnRow, sourceUrl: string, orgs?: OrgIndex): Promise<boolean> {
  const row = { ...filed, employer: oneLine(filed.employer) }
  const notice = await prisma.warnNotice.findFirst({
    where: {
      state: row.state, normalizedEmployer: row.normalizedEmployer,
      noticeDate: row.noticeDate, employees: row.employees,
    },
  })
  if (!notice || notice.promotedAt || notice.dismissedAt) return false

  // Match an existing organization before creating one, using the same strict
  // key the importer and dedupe share — otherwise a WARN filing for "Genentech,
  // Inc." creates a second Genentech next to the one already on file.
  // A run that already holds every organization (orgs) matches in memory; a single promotion asks the database for this name only.
  const match = orgs
    ? orgs.find((o) => strictOrgKey(o.name, normalizeOrgName) === strictOrgKey(row.employer, normalizeOrgName))
    : await findOrgByStrictKey(row.employer)

  // A layoff the owner or the news filed is an announcement, not a state WARN filing, and the CRM text must not say it was filed.
  const announced = notice.source === 'MANUAL_ANNOUNCEMENT' || /layoffs\.fyi/i.test(sourceUrl)

  const org = match
    ? await prisma.crmOrganization.update({
        where: { id: match.id },
        data: {
          usState: row.state,
          ...(match.orgTypes.includes('OUTPLACEMENT_LEAD') ? {} : { orgTypes: { push: 'OUTPLACEMENT_LEAD' } }),
          // Pushed only when missing: every promotion used to add another
          // "SALES" to an organization that already had it.
          ...(match.goals?.includes('SALES') ? {} : { goals: { push: 'SALES' } }),
        },
      })
    : await prisma.crmOrganization.create({
        data: {
          name: row.employer,
          canonicalNameNormalized: normalizeOrgName(row.employer),
          orgTypes: ['OUTPLACEMENT_LEAD', 'EMPLOYER'],
          goals: ['SALES'],
          usState: row.state,
          industry: row.industry,
          hqRegion: row.county,
        },
      })

  await prisma.crmOutplacementProfile.upsert({
    where: { orgId: org.id },
    create: {
      orgId: org.id, headcountAffected: row.employees,
      announcedAt: row.noticeDate, sourceUrl,
      outreachAngle: `${announced ? 'Press report, no WARN filing' : 'WARN filing'}${notice.division ? ` (${notice.division} division)` : ''}${row.effectiveDate ? `, effective ${row.effectiveDate.toISOString().slice(0, 10)}` : ''}${row.layoffType ? ` — ${row.layoffType}` : ''}`,
    },
    update: {
      headcountAffected: row.employees ?? undefined,
      announcedAt: row.noticeDate ?? undefined,
      sourceUrl,
    },
  })

  // The effective date is the deadline that matters: outreach lands best
  // before people have already left, so it is stored as a real date rather
  // than buried in a note.
  if (row.effectiveDate) {
    const existing = await prisma.crmDeadline.findFirst({ where: { orgId: org.id, label: 'Layoff effective' } })
    if (!existing) {
      await prisma.crmDeadline.create({
        data: { orgId: org.id, label: 'Layoff effective', dueAt: row.effectiveDate, kind: 'EVENT', sourceUrl },
      })
    }
  }

  const pipeline = await prisma.crmPipeline.findUnique({
    where: { key: 'outplacement' },
    include: { stages: { where: { key: 'identified' }, take: 1 } },
  })
  if (pipeline?.stages[0]) {
    const dupe = await prisma.crmOpportunity.findFirst({ where: { pipelineId: pipeline.id, orgId: org.id } })
    if (!dupe) {
      await prisma.crmOpportunity.create({
        data: {
          pipelineId: pipeline.id, stageId: pipeline.stages[0].id, orgId: org.id,
          title: `${row.employer}${notice.division ? ` (${notice.division})` : ''} — ${row.employees ?? '?'} roles`,
          leadQuality: (row.employees ?? 0) >= 200 ? 'A' : 'B',
          eligibility: 'NOT_APPLICABLE',
          nextStep: `${announced ? 'Layoff announced' : 'WARN filed'} ${row.noticeDate?.toISOString().slice(0, 10) ?? 'recently'}${notice.division ? `, ${notice.division} division` : ''}${row.county ? ` in ${row.county}` : ''}. Find the CHRO or VP People.`,
        },
      })
    }
  }

  await prisma.warnNotice.update({
    where: { id: notice.id },
    data: { promotedAt: new Date(), promotedOrgId: org.id },
  })
  return true
}

/** How many states are fetched at once, and when to stop starting new ones. */
const STATE_CONCURRENCY = 3
const SYNC_BUDGET_MS = 240_000

/**
 * Syncs every state, the longest-unsynced first, several at a time.
 *
 * It used to walk the list in a fixed order, one state at a time, inside a
 * function that is stopped at 300 seconds. The first few states used the
 * whole budget, so the rest — twenty of twenty-five — were never reached and
 * had not synced since someone last ran them by hand. Nothing recorded an
 * error, because a run that is killed never gets to write one.
 *
 * Now the states that have waited longest go first, three run at once, and no
 * new state is started once the budget is nearly spent — so if a week does
 * run long, it is a different state that waits each time, and the one cut
 * short says so.
 */
export const syncAllWarnStates = (promote = true): Promise<WarnSyncResult[]> => withAlertRun(() => syncAllWarnStatesRun(promote))

async function syncAllWarnStatesRun(promote = true): Promise<WarnSyncResult[]> {
  const started = Date.now()
  const lastRuns = await prisma.warnSyncRun.groupBy({
    by: ['state'], where: { finishedAt: { not: null }, error: null }, _max: { startedAt: true },
  })
  const lastOk = new Map(lastRuns.map((r) => [r.state, r._max.startedAt?.getTime() ?? 0]))
  const queue = [...WARN_SOURCES].sort((a, b) => (lastOk.get(a.state) ?? 0) - (lastOk.get(b.state) ?? 0))

  const out: WarnSyncResult[] = []
  async function worker() {
    for (;;) {
      const source = queue.shift()
      if (!source) return
      if (Date.now() - started > SYNC_BUDGET_MS) {
        out.push({ state: source.state, fetched: 0, created: 0, promoted: 0, skippedSector: 0, skippedSmall: 0, skippedOld: 0, needsReview: 0, error: 'not_reached_this_run' })
        continue
      }
      // One state failing must not cost the others their results.
      out.push(await syncWarnState(source.state, promote))
    }
  }
  await Promise.all(Array.from({ length: STATE_CONCURRENCY }, worker))
  return out
}


/**
 * A new notice's county and sector, set as it is filed. County: the filing's own, else the county its place text names when every
 * town in it is in one county (Indiana gives only a city; src/lib/warn/notice-county.ts), from the Census places with those names (one
 * indexed GeoPlace read, a few short rows). Sector: the filing's NAICS code, else the matched Company's industry (industry-sector.ts), so the industry tracker does
 * not wait for its daily pass. Each read only when needed; a failed one leaves the field empty.
 */
async function placeNewNotice(row: WarnRow, companyId: string | null): Promise<{ county: string | null; sector: { naicsSector?: string | null; sectorSource?: string | null; sectorCheckedAt?: Date } }> {
  let county = clean(row.county)
  const towns = county ? null : noticeTowns(row.state, row.address)
  if (towns && row.state) {
    const rows = await prisma.geoPlace
      .findMany({ where: { state: row.state.toUpperCase(), nameKey: { in: townKeys(towns) } }, select: { nameKey: true, name: true, county: true }, take: 60 })
      .catch(() => [])
    county = noticeCounty(row.state, row.address, rows)
  }
  let sector: { naicsSector?: string | null; sectorSource?: string | null; sectorCheckedAt?: Date } = {}
  try {
    const companyIndustry = companyId ? (await prisma.company.findUnique({ where: { id: companyId }, select: { industry: true } }))?.industry ?? null : null
    const s = noticeSector({ industry: row.industry, companyIndustry })
    if (s) sector = { naicsSector: s.sector, sectorSource: s.source, sectorCheckedAt: new Date() }
  } catch {
    // The daily industry pass (industry-sector-run.ts) fills it.
  }
  return { county, sector }
}

/** Promotes one staged notice by id, from the review page. */
export async function promoteWarnNoticeById(noticeId: string): Promise<boolean> {
  const n = await prisma.warnNotice.findUnique({ where: { id: noticeId } })
  if (!n || n.promotedAt || n.dismissedAt) return false
  return promoteNotice(
    {
      state: n.state, employer: n.employer, normalizedEmployer: n.normalizedEmployer,
      noticeDate: n.noticeDate, effectiveDate: n.effectiveDate, employees: n.employees,
      layoffType: n.layoffType, county: n.county, address: n.address, industry: n.industry,
    },
    n.sourceUrl ?? ''
  )
}

/**
 * Imports layoffs.fyi rows posted by the weekly browser job.
 *
 * These are promoted on size alone, without the sector test the state sources
 * get. That is not a relaxation of the rule but the same rule applied a step
 * earlier: layoffs.fyi tracks only technology companies, so the filtering a
 * state source needs — telling a software reduction from a cannery closure —
 * has already been done by the source. A "Retail" row here is a retail
 * *technology* company.
 *
 * The tracker publishes no effective date, so these leads say when a layoff
 * was reported, not when it lands. Outreach timing has to come from elsewhere.
 */
export async function importLayoffsFyi(rows: LayoffsFyiRow[]): Promise<WarnSyncResult> {
  const result: WarnSyncResult = {
    state: LAYOFFS_FYI_SOURCE, fetched: 0, created: 0, promoted: 0,
    skippedSector: 0, skippedSmall: 0, skippedOld: 0, needsReview: 0,
  }

  const mapped = toWarnRows(rows)
  result.fetched = mapped.length
  const staleBefore = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000)
  const [companies, known] = await Promise.all([loadCompanyIndex(), loadNoticeIndex()])

  for (const row of mapped) {
    if (row.noticeDate && row.noticeDate < staleBefore) { result.skippedOld++; continue }

    if (await stageNotice(row, LAYOFFS_FYI_URL, companies, known)) result.created++
    if (!row.employees || row.employees < MIN_EMPLOYEES) { result.skippedSmall++; continue }
    if (await promoteNotice(row, LAYOFFS_FYI_URL)) result.promoted++
  }
  return result
}

/**
 * Records one sync-history row for a whole import.
 *
 * The rows arrive in chunks because a single request covering the table runs
 * past both the client's header timeout and the serverless function limit, but
 * the history should still read as one weekly sync rather than four.
 */
export async function recordLayoffsRun(totals: {
  fetched: number
  created: number
  promoted: number
  error?: string
}): Promise<void> {
  await prisma.warnSyncRun.create({
    data: {
      state: LAYOFFS_FYI_SOURCE,
      finishedAt: new Date(),
      fetched: totals.fetched,
      created: totals.created,
      promoted: totals.promoted,
      error: totals.error ?? null,
    },
  })
}

/**
 * Imports a WARN page that the weekly browser job rendered.
 *
 * Identical to a server-fetched state once the HTML is in hand — same column
 * mapping, same recency cutoff, same promotion rule. Only the fetching differs,
 * because these states either build their list client-side or refuse scripted
 * requests outright.
 */
export const importRenderedState = (state: string, html: string): Promise<WarnSyncResult> => withAlertRun(() => importRenderedStateRun(state, html))

async function importRenderedStateRun(state: string, html: string): Promise<WarnSyncResult> {
  const spec = TABLE_SPECS.find((s) => s.state === state)
  const result: WarnSyncResult = {
    state, fetched: 0, created: 0, promoted: 0,
    skippedSector: 0, skippedSmall: 0, skippedOld: 0, needsReview: 0,
  }
  if (!spec) return { ...result, error: 'no_spec' }

  const run = await prisma.warnSyncRun.create({ data: { state } })
  const url = RENDERED_STATES[state] ?? ''

  try {
    // Georgia's list has no county; each entry's page does (see enrichGeorgia).
    const rows = state === 'GA' ? await enrichGeorgia(parseGeorgiaGrid(html)) : makeTableParser(spec)(Buffer.from(html, 'utf8'), url)
    result.fetched = rows.length
    if (!rows.length) throw new Error(`${state}: rendered page produced no rows — its table has changed`)

    const staleBefore = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000)
    const [companies, known] = await Promise.all([loadCompanyIndex(), loadNoticeIndex()])
    for (const row of rows) {
      if (row.noticeDate && row.noticeDate < staleBefore) { result.skippedOld++; continue }
      if (await stageNotice(row, url, companies, known)) result.created++
      // Neither rendered state publishes a sector code, so both wait for review.
      result.needsReview++
    }

    await prisma.warnSyncRun.update({
      where: { id: run.id },
      data: { finishedAt: new Date(), fetched: result.fetched, created: result.created, promoted: result.promoted },
    })
    return result
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await prisma.warnSyncRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), error: message } })
    return { ...result, error: message }
  }
}

/**
 * Imports a WARN file that the weekly browser job downloaded.
 *
 * For states whose notices are a workbook on a site that refuses scripted
 * requests (Texas). Same recency cutoff and staging as every other state;
 * only the fetching differs.
 */
/**
 * Stores one state's notices from the daily scraper job (see
 * SCRAPED_STATES): the same staging, duplicate checks and age limit as every
 * other state. None of these publishes a sector, so all wait for review.
 */
export const importScrapedState = (state: string, notices: ScrapedNotice[]): Promise<WarnSyncResult> => withAlertRun(() => importScrapedStateRun(state, notices))

async function importScrapedStateRun(state: string, notices: ScrapedNotice[]): Promise<WarnSyncResult> {
  const url = SCRAPED_STATES[state]
  const result: WarnSyncResult = {
    state, fetched: 0, created: 0, promoted: 0,
    skippedSector: 0, skippedSmall: 0, skippedOld: 0, needsReview: 0,
  }
  if (!url) return { ...result, error: 'not_a_scraped_state' }

  const run = await prisma.warnSyncRun.create({ data: { state } })
  try {
    const rows = parseScrapedNotices(state, notices)
    result.fetched = rows.length
    if (!rows.length) throw new Error(`${state}: the scraper produced no notices — its source has changed`)

    const staleBefore = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000)
    const [companies, known] = await Promise.all([loadCompanyIndex(), loadNoticeIndex()])
    for (const row of rows) {
      if (row.noticeDate && row.noticeDate < staleBefore) { result.skippedOld++; continue }
      // Undated notices from a whole-history file cannot be placed in time; only dated ones are kept.
      if (!row.noticeDate && !row.effectiveDate) { result.skippedOld++; continue }
      if (await stageNotice(row, url, companies, known)) result.created++
      result.needsReview++
    }

    await prisma.warnSyncRun.update({
      where: { id: run.id },
      data: { finishedAt: new Date(), fetched: result.fetched, created: result.created, promoted: result.promoted },
    })
    return result
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await prisma.warnSyncRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), error: message } })
    return { ...result, error: message }
  }
}

export const importFileState = (state: string, file: Buffer, fileUrl: string): Promise<WarnSyncResult> => withAlertRun(() => importFileStateRun(state, file, fileUrl))

async function importFileStateRun(state: string, file: Buffer, fileUrl: string): Promise<WarnSyncResult> {
  const spec = FILE_STATES[state]
  const result: WarnSyncResult = {
    state, fetched: 0, created: 0, promoted: 0,
    skippedSector: 0, skippedSmall: 0, skippedOld: 0, needsReview: 0,
  }
  if (!spec) return { ...result, error: 'no_spec' }

  const run = await prisma.warnSyncRun.create({ data: { state } })
  try {
    const rows = await spec.parse(file)
    result.fetched = rows.length
    if (!rows.length) throw new Error(`${state}: the downloaded file produced no rows — its layout has changed`)

    const staleBefore = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000)
    const [companies, known] = await Promise.all([loadCompanyIndex(), loadNoticeIndex()])
    for (const row of rows) {
      if (row.noticeDate && row.noticeDate < staleBefore) { result.skippedOld++; continue }
      if (await stageNotice(row, fileUrl, companies, known)) result.created++
      // No sector published, so these wait for a person, like the other
      // headcount-only states.
      if (!spec.hasIndustry) result.needsReview++
    }

    await prisma.warnSyncRun.update({
      where: { id: run.id },
      data: { finishedAt: new Date(), fetched: result.fetched, created: result.created, promoted: result.promoted },
    })
    return result
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await prisma.warnSyncRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), error: message } })
    return { ...result, error: message }
  }
}

/**
 * Promotes waiting notices whose employer is already an organization in the
 * Ecosystem — the layoff is attached to a company you already track, and
 * nothing new is created.
 *
 * Most states publish no sector, so their filings cannot be sorted into
 * leads and non-leads automatically and wait for review. For an employer you
 * already have, that question is answered: it is someone you chose to know.
 * Runs after every daily sync, so a notice also gets attached when its
 * employer is added to the Ecosystem later.
 */
export async function promoteNoticesForKnownOrgs(budgetMs = 120_000): Promise<{ checked: number; promoted: number; unfinished?: boolean }> {
  const started = Date.now()
  const orgs = await prisma.crmOrganization.findMany({ select: { id: true, name: true, orgTypes: true, goals: true } })
  // An organization whose name carries a bracketed note ("Polaris (formerly
  // Polaris Project)") is matched on its whole name only. The loose key drops
  // the bracket, and attached a Polaris Inc. layoff to a non-profit.
  const known = new Set(
    orgs.filter((o) => !o.name.includes('(')).map((o) => strictOrgKey(o.name, normalizeOrgName)).filter(Boolean)
  )
  const waiting = await prisma.warnNotice.findMany({
    where: {
      promotedAt: null, dismissedAt: null,
      noticeDate: { gte: new Date(Date.now() - MAX_AGE_DAYS * 86_400_000) },
    },
  })
  let promoted = 0
  for (const n of waiting) {
    // Each promotion is several writes. A first run over a year of waiting
    // notices took eight minutes, past the daily job's limit, so a long run
    // stops here and the next day carries on where it left off.
    if (Date.now() - started > budgetMs) return { checked: waiting.length, promoted, unfinished: true }
    // Florida writes the site's street address into the name ("Grunt Style,
    // LLC 2300 Grand Cypress Dr …"); the name without it is tried too, and
    // used for the match so the address never becomes an organization.
    const employer = [n.employer, cleanEmployer(n.employer, null)]
      .find((name) => known.has(strictOrgKey(name, normalizeOrgName)))
    if (!employer) continue
    const key = strictOrgKey(employer, normalizeOrgName)
    const row: WarnRow = {
      state: n.state, employer, normalizedEmployer: n.normalizedEmployer,
      noticeDate: n.noticeDate, effectiveDate: n.effectiveDate, employees: n.employees,
      layoffType: n.layoffType, county: n.county, address: n.address, industry: n.industry,
    }
    if (await promoteNotice(row, n.sourceUrl ?? '', orgs.filter((o) => !o.name.includes('(')))) {
      promoted++
      // promoteNotice may have added the lead type and goal; keep the index current.
      const o = orgs.find((x) => strictOrgKey(x.name, normalizeOrgName) === key)
      if (o) {
        if (!o.orgTypes.includes('OUTPLACEMENT_LEAD')) o.orgTypes.push('OUTPLACEMENT_LEAD')
        if (!o.goals.includes('SALES')) o.goals.push('SALES')
      }
    }
  }
  return { checked: waiting.length, promoted }
}
