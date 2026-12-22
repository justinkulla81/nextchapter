import 'server-only'
import { prisma } from '@/lib/prisma'
import { countyKey } from '@/lib/workforce/places'
import { contactsFromText, fileRfpContact } from '@/lib/crm/rfp-contacts'
import { chamberKey } from './classify'
import { latestFilings } from './contacts'
import { parse990 } from './form990'
import { baseDomain, SITE_USER_AGENT } from './site-read'
import { readChamberSite, type Board } from './site-fetch'

/**
 * What the chamber lead score v2 needs from outside the database (owner, 2026-12-22), read by the chamber-prospects cron within a
 * deadline, oldest first, so each run picks up where the last stopped:
 *
 * 1. Form 990 (yearly per chamber): the website and "doing business as" name on its latest e-filed 990 (the IRS e-file index, then
 *    the XML from the GivingTuesday 990 data lake, a public AWS bucket). This is how "Louisville Chamber of Commerce Inc" is found
 *    to be Greater Louisville Inc, whose site redirects to One Louisville. Only chambers that e-file (revenue $50,000 and up).
 * 2. Federal grants (monthly): USAspending.gov's award search (keyless), grants to recipients named "chamber", matched by state and name.
 * 3. The chamber's own website (monthly): the home page, then at most three more of its own pages (membership or about; workforce,
 *    initiatives, policy or news; an RFP page when it has one). robots.txt is obeyed for every host, a block (403, captcha, login)
 *    is recorded and never worked around, one honest user agent, six sites at a time, 12 s per page. Never a member directory.
 *    A related RFP on its own page that names a person is filed in the CRM with fileRfpContact (only for a chamber with a CRM org).
 *
 * Templates and keyword lists only (site-read.ts); no AI calls.
 */

const GT_XML = (objectId: string) => `https://gt990datalake-rawdata.s3.amazonaws.com/EfileData/XmlFiles/${objectId}_public.xml`
const USASPENDING = 'https://api.usaspending.gov/api/v2/search/spending_by_award/'
const SITE_EVERY_DAYS = 28
const AWARDS_EVERY_DAYS = 28
const SITE_CONCURRENCY = 6

export interface EnrichSummary {
  form990: { candidates: number; read: number; websites: number; dba: number }
  awards: { read: boolean; grants: number; matched: number }
  sites: { candidates: number; read: number; ok: number; blocked: number; robots: number; error: number; pages: number; rfpContactsFiled: number }
  ms: number
}

// ── 1. Form 990 ─────────────────────────────────────────────────────────────────────────────────────────────────────

async function read990s(deadline: number, now: Date): Promise<EnrichSummary['form990']> {
  const rows = await prisma.$queryRaw<{ id: string; ein: string; website: string | null; leaderSource: string | null }[]>`
    select id, ein, website, "leaderSource" from "ChamberProspect"
    where "dismissedAt" is null and source = 'IRS' and ein is not null and greatest(coalesce(revenue, 0), coalesce(income, 0)) >= 50000
      and ("form990ReadAt" is null or "form990ReadAt" < ${new Date(now.getTime() - 330 * 86_400_000)})
    order by revenue desc nulls last limit 2500`
  const sum = { candidates: rows.length, read: 0, websites: 0, dba: 0 }
  if (!rows.length || Date.now() > deadline - 60_000) return sum
  const filings = await latestFilings(new Set(rows.map((r) => r.ein)), now)
  const done: { id: string; website: string | null; dba: string | null; leader: string | null; title: string | null; src: string | null }[] = []
  const queue = [...rows]
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let r = queue.shift(); r && Date.now() < deadline; r = queue.shift()) {
      const oid = filings.get(r.ein)
      let parsed: ReturnType<typeof parse990> | null = null
      if (oid) {
        const res = await fetch(GT_XML(oid), { headers: { 'User-Agent': SITE_USER_AGENT }, signal: AbortSignal.timeout(30_000) }).catch(() => null)
        if (res?.ok) parsed = parse990(await res.text())
      }
      const website = parsed?.website ? `https://${parsed.website}` : null
      if (website && !r.website) sum.websites++
      if (parsed?.dba) sum.dba++
      const leaderNew = !r.leaderSource && parsed?.leader
      done.push({
        id: r.id, website, dba: parsed?.dba ?? null,
        leader: leaderNew ? parsed!.leader!.name : null, title: leaderNew ? parsed!.leader!.title : null,
        src: leaderNew ? (parsed!.leader!.firstLast ? 'form990' : 'form990-order-unknown') : null,
      })
      sum.read++
    }
  }))
  for (let i = 0; i < done.length; i += 500) {
    const c = done.slice(i, i + 500)
    await prisma.$executeRaw`
      update "ChamberProspect" t set website = coalesce(t.website, u.web), "dbaName" = u.dba, "form990ReadAt" = now(),
        "leaderName" = coalesce(t."leaderName", u.ln), "leaderTitle" = coalesce(t."leaderTitle", u.lt), "leaderSource" = coalesce(t."leaderSource", u.ls)
      from unnest(${c.map((x) => x.id)}::text[], ${c.map((x) => x.website)}::text[], ${c.map((x) => x.dba)}::text[], ${c.map((x) => x.leader)}::text[],
        ${c.map((x) => x.title)}::text[], ${c.map((x) => x.src)}::text[]) as u(id, web, dba, ln, lt, ls)
      where t.id = u.id`
  }
  return sum
}

// ── 2. Federal grants (USAspending.gov) ─────────────────────────────────────────────────────────────────────────────

export interface ChamberAward { title: string; amount: number | null; date: string | null; agency: string | null; cfda: string | null; url: string; related: boolean }

const AWARD_RELATED = /\b(workforce|talent|training|apprentice|career|reskill|upskill|wioa|artificial intelligence|tech hub|job|employment|attraction|good jobs)\b/i
/** A grant about jobs, workforce or talent: the Department of Labor (17.x), EDA (11.3x) or the description says so. */
export function awardRelated(cfda: string | null, description: string): boolean {
  return /^17\./.test(cfda ?? '') || /^11\.3/.test(cfda ?? '') || AWARD_RELATED.test(description)
}

async function readAwards(now: Date): Promise<EnrichSummary['awards']> {
  const [last] = await prisma.$queryRaw<{ at: Date | null }[]>`select max("awardsReadAt") at from "ChamberProspect"`
  if (last?.at && now.getTime() - last.at.getTime() < AWARDS_EVERY_DAYS * 86_400_000) return { read: false, grants: 0, matched: 0 }
  type R = { 'Recipient Name': string; 'Award Amount': number | null; 'Start Date': string | null; Description: string | null; 'Awarding Agency': string | null;
    'CFDA Number': string | null; generated_internal_id: string; recipient_location_state_code: string | null }
  const grants: R[] = []
  const start = `${now.getUTCFullYear() - 6}-01-01`
  for (let page = 1; page <= 15; page++) {
    const res = await fetch(USASPENDING, {
      method: 'POST', headers: { 'content-type': 'application/json', 'User-Agent': SITE_USER_AGENT }, signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({
        filters: { recipient_search_text: ['CHAMBER'], award_type_codes: ['02', '03', '04', '05'], time_period: [{ start_date: start, end_date: now.toISOString().slice(0, 10) }] },
        fields: ['Recipient Name', 'Award Amount', 'Start Date', 'Description', 'Awarding Agency', 'CFDA Number', 'generated_internal_id', 'recipient_location_state_code'],
        limit: 100, page, sort: 'Award Amount', order: 'desc',
      }),
    }).catch(() => null)
    if (!res?.ok) { if (page === 1) return { read: false, grants: 0, matched: 0 }; break }
    const d = (await res.json()) as { results: R[]; page_metadata?: { hasNext?: boolean } }
    grants.push(...d.results)
    if (!d.page_metadata?.hasNext) break
  }
  const prospects = await prisma.$queryRaw<{ id: string; state: string; nameKey: string; city: string | null }[]>`
    select id, state, "nameKey", city from "ChamberProspect" where "dismissedAt" is null`
  const byKey = new Map<string, string[]>()
  for (const p of prospects) if (p.nameKey) (byKey.get(`${p.state}|${p.nameKey}`) ?? byKey.set(`${p.state}|${p.nameKey}`, []).get(`${p.state}|${p.nameKey}`)!).push(p.id)
  const awards = new Map<string, ChamberAward[]>()
  for (const g of grants) {
    const st = g.recipient_location_state_code
    const ids = st ? byKey.get(`${st}|${chamberKey(g['Recipient Name'])}`) : undefined
    if (!ids || ids.length !== 1) continue // two chambers with one key in a state: not guessed
    const desc = (g.Description ?? '').replace(/\s+/g, ' ').trim()
    const a: ChamberAward = {
      title: desc.length > 160 ? `${desc.slice(0, 157)}…` : desc || 'Federal grant', amount: g['Award Amount'], date: g['Start Date'], agency: g['Awarding Agency'],
      cfda: g['CFDA Number'], url: `https://www.usaspending.gov/award/${g.generated_internal_id}`, related: awardRelated(g['CFDA Number'], desc),
    }
    const list = awards.get(ids[0]) ?? awards.set(ids[0], []).get(ids[0])!
    if (list.length < 10) list.push(a)
  }
  await prisma.$executeRaw`update "ChamberProspect" set awards = null, "awardsReadAt" = now() where "dismissedAt" is null`
  const rows = [...awards]
  for (let i = 0; i < rows.length; i += 500) {
    const c = rows.slice(i, i + 500)
    await prisma.$executeRaw`update "ChamberProspect" t set awards = u.a::jsonb from unnest(${c.map(([id]) => id)}::text[], ${c.map(([, a]) => JSON.stringify(a))}::text[]) as u(id, a) where t.id = u.id`
  }
  return { read: true, grants: grants.length, matched: awards.size }
}

// ── 3. The chamber's own website ────────────────────────────────────────────────────────────────────────────────────

async function readSites(deadline: number, now: Date): Promise<EnrichSummary['sites']> {
  const rows = await prisma.$queryRaw<{ id: string; name: string; website: string; state: string; countyFips: string | null; crmOrganizationId: string | null }[]>`
    select id, name, website, state, "countyFips", "crmOrganizationId" from "ChamberProspect"
    where "dismissedAt" is null and website is not null and ("siteReadAt" is null or "siteReadAt" < ${new Date(now.getTime() - SITE_EVERY_DAYS * 86_400_000)})
    order by "leadScore" desc nulls last, revenue desc nulls last limit 1500`
  const sum = { candidates: rows.length, read: 0, ok: 0, blocked: 0, robots: 0, error: 0, pages: 0, rfpContactsFiled: 0 }
  if (!rows.length) return sum
  const boards = await prisma.$queryRaw<{ name: string; knownAs: string | null; website: string | null; state: string; counties: string[]; statewide: boolean }[]>`
    select name, "knownAs", website, state, counties, statewide from "WorkforceBoard"`
  const countyNames = await prisma.$queryRaw<{ id: string; name: string }[]>`select id, name from "GeoArea" where level = 'COUNTY' and id = any(${[...new Set(rows.map((r) => r.countyFips).filter((x): x is string => !!x))]})`
  const countyName = new Map(countyNames.map((c) => [c.id, countyKey(c.name).replace(/[^a-z]/g, '')]))
  const dom = (w: string | null) => { if (!w) return null; try { return baseDomain(new URL(/^https?:/i.test(w) ? w : `https://${w}`).hostname) } catch { return null } }
  const boardsFor = (state: string, fips: string | null): Board[] => {
    const ck = fips ? countyName.get(fips) : undefined
    return boards.filter((b) => b.state === state && (b.statewide || (ck && b.counties.some((c) => c.replace(/[^a-z]/g, '') === ck))))
      .map((b) => ({ name: b.name, knownAs: b.knownAs, domain: dom(b.website) }))
  }
  const robotsCache = new Map<string, string | null>()
  const queue = [...rows]
  await Promise.all(Array.from({ length: SITE_CONCURRENCY }, async () => {
    for (let r = queue.shift(); r && Date.now() < deadline; r = queue.shift()) {
      const res = await readChamberSite(r.website, boardsFor(r.state, r.countyFips), robotsCache).catch(() => ({ status: 'error' as const, domain: null, signals: null, rfpText: null }))
      sum.read++
      sum[res.status === 'no-site' ? 'error' : res.status]++
      sum.pages += res.signals?.pages.length ?? (res.status === 'error' ? 0 : 1)
      await prisma.$executeRaw`update "ChamberProspect" set "siteReadAt" = now(), "siteStatus" = ${res.status}, "siteDomain" = coalesce(${res.domain}, "siteDomain"),
        "siteSignals" = ${res.signals ? JSON.stringify(res.signals) : null}::jsonb where id = ${r.id}`
      // A related RFP the chamber put out, with a named contact on its RFP page: filed in the CRM (CLAUDE.md, RFP contacts).
      const related = res.signals?.rfps.filter((x) => x.related) ?? []
      if (r.crmOrganizationId && related.length && res.rfpText) {
        for (const c of contactsFromText(res.rfpText, 2)) {
          const out = await fileRfpContact({ orgId: r.crmOrganizationId, contact: c, rfp: { title: related[0].title, url: related[0].url, source: `${r.name} website` } }).catch(() => null)
          if (out?.personId) sum.rfpContactsFiled++
        }
      }
    }
  }))
  return sum
}

/** Runs the three reads until the deadline (ms since epoch); each takes up where the last run stopped. */
export async function enrichChambers(opts: { deadline: number; now?: Date }): Promise<EnrichSummary> {
  const started = Date.now()
  const now = opts.now ?? new Date()
  // The 990s first (they give most chambers their website), with up to 40% of the time; then the grants; then the websites.
  const form990 = await read990s(started + (opts.deadline - started) * 0.4, now).catch(() => ({ candidates: 0, read: 0, websites: 0, dba: 0 }))
  const awards = await readAwards(now).catch(() => ({ read: false, grants: 0, matched: 0 }))
  const sites = await readSites(opts.deadline, now)
  return { form990, awards, sites, ms: Date.now() - started }
}
