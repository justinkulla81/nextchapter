import 'server-only'
import { prisma } from '@/lib/prisma'
import { chamberKey, dedupeChambers, isChamberRow, isLocalChamberName, toChamber, type IrsChamber, type IrsRow } from './classify'
import { scoreChamber, type ChamberAwardSignal, type ChamberDistributions, type ChamberSignals, type CrmRfpSignal } from './score'
import type { SiteSignals } from './site-read'
import { domainOf, orderPartners, ownDomain, SHARED_HOST } from './link'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { claimsSummary, type ClaimsFigure } from '@/lib/workforce/ui-claims'
import wioaState from '@/lib/workforce/data/wioa-state.json'
import { countyKey, placeKeys } from '@/lib/workforce/places'
import { STATE_FIPS } from '@/lib/rankings/regions'
import { areaContext, type CountyContextData } from '@/lib/workforce/county-context'
import metroCompare from '@/lib/workforce/data/metro-compare.json'

/**
 * The national chamber of commerce prospect list (owner-approved 2026-12-21), kept by the weekly chamber-prospects cron:
 *
 * 1. Monthly (when the last IRS read is 28+ days old): the IRS Exempt Organizations Business Master File, the four regional
 *    CSVs (~345 MB, streamed and never held whole), filtered to local chambers (classify.ts), each tied to its county by ZIP
 *    (the Census ZCTA-to-county file). The same run reads the Census county population estimates when a newer year is out.
 * 2. Weekly: links each chamber to its CRM organization, the GeoOrgLead row, the local economic development orgs in its
 *    metro (or county), a competitor job board it runs, and flags one org that is both chamber and economic development.
 * 3. Weekly: the 0-100 lead score (score.ts), written to the row and to the linked CRM organization's priorityScore.
 *
 * Reads per weekly run: ~6.5k prospects (narrow), 3.2k counties, 1.8k local EDOs, ~1k chamber-named CRM orgs, 3.5k chamber
 * GeoOrgLead rows, one 0.4 MB BoardFigure row and a ~350-row WarnNotice aggregate: about 6 MB.
 */

const IRS_FILES = ['eo1', 'eo2', 'eo3', 'eo4'].map((f) => `https://www.irs.gov/pub/irs-soi/${f}.csv`)
const ZCTA_COUNTY = 'https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt'
const popestUrl = (y: number) => `https://www2.census.gov/programs-surveys/popest/datasets/2020-${y}/counties/totals/co-est${y}-alldata.csv`
const IRS_EVERY_DAYS = 28
const UA = 'NextChapter chamber list (launchyournextchapter.com)'
const FIPS_STATE = Object.fromEntries(Object.entries(STATE_FIPS).map(([st, f]) => [f, st]))

type MetroDef = { c: string; n: string; f: string[] }
const METROS = (metroCompare as unknown as { metros: MetroDef[] }).metros
const CBSA_OF_COUNTY = new Map(METROS.flatMap((m) => m.f.map((f) => [f, m.c] as const)))
const METRO_BY_CBSA = new Map(METROS.map((m) => [m.c, m]))

/** One CSV line into fields (the IRS and Census files quote fields that hold commas). */
export function csvFields(line: string): string[] {
  const out: string[] = []
  let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (ch === '"') q = false
      else cur += ch
    } else if (ch === '"') q = true
    else if (ch === ',') { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out
}

/** Streams a text file line by line, so a 170 MB download is never held in memory. */
async function eachLine(url: string, encoding: string, onLine: (line: string) => void): Promise<void> {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(240_000) })
  if (!res.ok || !res.body) throw new Error(`${url} answered ${res.status}`)
  const decoder = new TextDecoder(encoding)
  let rest = ''
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const text = rest + decoder.decode(value, { stream: true })
    const lines = text.split(/\r?\n/)
    rest = lines.pop() ?? ''
    for (const l of lines) if (l) onLine(l)
  }
  rest += decoder.decode()
  if (rest) onLine(rest)
}

async function readIrsChambers(): Promise<IrsChamber[]> {
  const rows: IrsChamber[] = []
  for (const url of IRS_FILES) {
    let head: string[] | null = null
    await eachLine(url, 'latin1', (line) => {
      if (!head) { head = csvFields(line); return }
      // Cheap pre-filter before the CSV parse: every kept row says CHAMBER, TRADE, COMMERCE, PARTNERSHIP or BUSINESS.
      if (!/CHAMBER|TRADE|COMMERCE|PARTNERSHIP|BUSINESS/.test(line)) return
      const f = csvFields(line)
      const r = Object.fromEntries(head.map((h, i) => [h, f[i] ?? ''])) as unknown as IrsRow
      if (isChamberRow(r)) rows.push(toChamber(r))
    })
  }
  return dedupeChambers(rows)
}

async function readZipCounty(): Promise<Map<string, string>> {
  const best = new Map<string, { area: number; county: string }>()
  let head: string[] | null = null
  await eachLine(ZCTA_COUNTY, 'utf-8', (line) => {
    const f = line.replace(/^\uFEFF/, '').split('|')
    if (!head) { head = f; return }
    const z = f[head.indexOf('GEOID_ZCTA5_20')], c = f[head.indexOf('GEOID_COUNTY_20')], a = Number(f[head.indexOf('AREALAND_PART')]) || 0
    if (z && c && a >= (best.get(z)?.area ?? 0)) best.set(z, { area: a, county: c })
  })
  return new Map([...best].map(([z, v]) => [z, v.county]))
}

/** The newest Census county estimates file after `have` (tries this year back two), or null when none is newer. */
async function refreshMigration(have: number | null, now: Date): Promise<number | null> {
  for (let y = now.getUTCFullYear(); y >= now.getUTCFullYear() - 2 && y > (have ?? 0); y--) {
    const head = await fetch(popestUrl(y), { method: 'HEAD', headers: { 'User-Agent': UA } }).catch(() => null)
    if (!head?.ok) continue
    const rows: { fips: string; state: string; population: number | null; dom: number | null; intl: number | null }[] = []
    let h: string[] | null = null
    await eachLine(popestUrl(y), 'latin1', (line) => {
      const f = csvFields(line)
      if (!h) { h = f; return }
      const r = Object.fromEntries(h.map((k, i) => [k, f[i]]))
      if (r.SUMLEV !== '050') return
      const st = FIPS_STATE[r.STATE]
      if (!st) return
      const n = (k: string) => (r[k] != null && r[k] !== '' && Number.isFinite(Number(r[k])) ? Number(r[k]) : null)
      rows.push({ fips: `${r.STATE}${r.COUNTY}`, state: st, population: n(`POPESTIMATE${y}`), dom: n(`DOMESTICMIG${y}`), intl: n(`INTERNATIONALMIG${y}`) })
    })
    for (let i = 0; i < rows.length; i += 1000) {
      const c = rows.slice(i, i + 1000)
      await prisma.$executeRaw`
        insert into "CountyMigration" (fips, state, year, population, "domesticMig", "internationalMig", "updatedAt")
        select * , now() from unnest(${c.map((r) => r.fips)}::text[], ${c.map((r) => r.state)}::text[], ${c.map(() => y)}::int[],
          ${c.map((r) => r.population)}::int[], ${c.map((r) => r.dom)}::int[], ${c.map((r) => r.intl)}::int[])
        on conflict (fips) do update set state = excluded.state, year = excluded.year, population = excluded.population,
          "domesticMig" = excluded."domesticMig", "internationalMig" = excluded."internationalMig", "updatedAt" = now()`
    }
    return y
  }
  return null
}

async function upsertIrs(chambers: IrsChamber[], zipCounty: Map<string, string>): Promise<void> {
  for (let i = 0; i < chambers.length; i += 500) {
    const c = chambers.slice(i, i + 500)
    await prisma.$executeRaw`
      insert into "ChamberProspect" (id, source, ein, name, "nameKey", city, state, zip, scope, ntee, subsection, revenue, income, assets,
        "rulingDate", "taxPeriod", "countyFips", "irsSeenAt", "updatedAt")
      select 'irs-' || u.ein, 'IRS', u.ein, u.name, u.k, u.city, u.state, u.zip, u.scope, u.ntee, u.sub, u.rev, u.inc, u.ast, u.rul, u.tp, u.cf, now(), now()
      from unnest(${c.map((x) => x.ein)}::text[], ${c.map((x) => x.name)}::text[], ${c.map((x) => chamberKey(x.name))}::text[],
        ${c.map((x) => x.city)}::text[], ${c.map((x) => x.state)}::text[], ${c.map((x) => x.zip)}::text[], ${c.map((x) => x.scope)}::text[],
        ${c.map((x) => x.ntee)}::text[], ${c.map((x) => x.subsection)}::text[], ${c.map((x) => x.revenue)}::float8[], ${c.map((x) => x.income)}::float8[],
        ${c.map((x) => x.assets)}::float8[], ${c.map((x) => x.rulingDate)}::text[], ${c.map((x) => x.taxPeriod)}::text[],
        ${c.map((x) => (x.zip ? zipCounty.get(x.zip) ?? null : null))}::text[])
        as u(ein, name, k, city, state, zip, scope, ntee, sub, rev, inc, ast, rul, tp, cf)
      on conflict (id) do update set name = excluded.name, "nameKey" = excluded."nameKey", city = excluded.city, state = excluded.state,
        zip = excluded.zip, scope = excluded.scope, ntee = excluded.ntee, subsection = excluded.subsection, revenue = excluded.revenue,
        income = excluded.income, assets = excluded.assets, "rulingDate" = excluded."rulingDate", "taxPeriod" = excluded."taxPeriod",
        "countyFips" = coalesce(excluded."countyFips", "ChamberProspect"."countyFips"), "irsSeenAt" = now(), "updatedAt" = now()`
  }
}

type Prospect = {
  id: string; source: string; ein: string | null; name: string; nameKey: string; city: string | null; state: string; scope: string
  revenue: number | null; income: number | null; countyFips: string | null; website: string | null; crmOrganizationId: string | null
  dismissedAt: Date | null; dbaName: string | null; siteDomain: string | null; siteStatus: string | null; siteSignals: SiteSignals | null
  awards: ChamberAwardSignal[] | null; awardsReadAt: Date | null
}


export interface ChamberRefreshSummary {
  irsRead: number | null
  migrationYear: number | null
  prospects: number
  fromIrs: number
  addedFromCrm: number
  addedFromLocalEdo: number
  matchedCrm: number
  matchedLocalEdo: number
  combined: number
  linked: number
  standalone: number
  scored: number
  ms: number
}

/** Whether this run reads the IRS file (the last read is 28+ days old). */
export async function irsReadDue(now = new Date()): Promise<boolean> {
  const [last] = await prisma.$queryRaw<{ lastAt: Date | null }[]>`select max("irsSeenAt") as "lastAt" from "ChamberProspect"`
  return !last?.lastAt || now.getTime() - last.lastAt.getTime() > IRS_EVERY_DAYS * 86_400_000
}

/** The refresh: IRS and Census reads when due (or forced), then linking and scoring. */
export async function refreshChamberProspects(opts: { now?: Date; forceIrs?: boolean } = {}): Promise<ChamberRefreshSummary> {
  const started = Date.now()
  const now = opts.now ?? new Date()
  const [last] = await prisma.$queryRaw<{ lastAt: Date | null; mig: number | null }[]>`
    select (select max("irsSeenAt") from "ChamberProspect") as "lastAt", (select max(year) from "CountyMigration") as mig`
  const irsDue = opts.forceIrs || !last?.lastAt || now.getTime() - last.lastAt.getTime() > IRS_EVERY_DAYS * 86_400_000
  let irsRead: number | null = null
  let migrationYear = last?.mig ?? null
  if (irsDue) {
    const [chambers, zipCounty] = await Promise.all([readIrsChambers(), readZipCounty()])
    // A short read (a truncated download) would make most chambers look gone: only a full read is written.
    if (chambers.length < 3000) throw new Error(`IRS file gave only ${chambers.length} chambers; not written`)
    const readAt = new Date()
    await upsertIrs(chambers, zipCounty)
    // A chamber the IRS file no longer lists (or the classifier no longer keeps) leaves the list; its CRM records stay.
    await prisma.$executeRaw`update "ChamberProspect" set "dismissedAt" = now() where source = 'IRS' and "dismissedAt" is null and "irsSeenAt" < ${readAt}`
    irsRead = chambers.length
    migrationYear = (await refreshMigration(migrationYear, now).catch(() => null)) ?? migrationYear
  }

  // ── reference data ──────────────────────────────────────────────────────────────────────────────────────────────
  const counties = await prisma.$queryRaw<{ id: string; level: string; state: string; name: string; laborForce: number | null; population: number | null; unemploymentRate: number | null }[]>`
    select id, level, state, name, "laborForce", population, "unemploymentRate" from "GeoArea"`
  const countyByKey = new Map(counties.filter((c) => c.level === 'COUNTY').map((c) => [`${c.state}|${countyKey(c.name)}`, c.id]))
  const countyById = new Map(counties.filter((c) => c.level === 'COUNTY').map((c) => [c.id, c]))
  const stateArea = new Map(counties.filter((c) => c.level === 'STATE').map((c) => [c.state, c]))
  const { default: placeCounty } = (await import('@/lib/workforce/data/place-county.json')) as unknown as { default: Record<string, string> }
  const countyOfCity = (state: string, city: string | null): string | null => {
    if (!city) return null
    for (const k of placeKeys(city)) { const f = placeCounty[`${state}|${k}`]; if (f) return f }
    return null
  }

  const edos = await prisma.$queryRaw<{ id: string; name: string; state: string; city: string | null; counties: string[]; website: string | null }[]>`
    select id, name, state, city, counties, website from "LocalPartnerOrg" where kind = 'LOCAL_EDO'`
  const edoCounties = (e: (typeof edos)[number]) => {
    const fips = e.counties.map((k) => countyByKey.get(`${e.state}|${k}`)).filter((f): f is string => !!f)
    if (!fips.length) { const c = countyOfCity(e.state, e.city); if (c) fips.push(c) }
    return fips
  }

  const crmOrgs = await prisma.$queryRaw<{ id: string; name: string; usState: string | null; hqCity: string | null; website: string | null; emailDomain: string | null }[]>`
    select id, name, "usState", "hqCity", website, "emailDomain" from "CrmOrganization"
    where name ~* '(chamber|board of trade|partnership|business alliance|business council)'`

  // ── add chambers the IRS file does not name the same way: CRM chamber orgs and chamber-named local EDOs ──────────
  let prospects = await loadProspects()
  // By name key, and by the key of the name it does business as on its Form 990 ("Greater Louisville Inc").
  const keyIndex = () => {
    const m = new Map<string, Prospect[]>()
    const add = (k: string, p: Prospect) => { const l = m.get(k) ?? m.set(k, []).get(k)!; if (!l.includes(p)) l.push(p) }
    for (const p of prospects) {
      add(`${p.state}|${p.nameKey}`, p)
      const dk = p.dbaName ? chamberKey(p.dbaName) : ''
      if (dk.length > 3 && dk !== p.nameKey) add(`${p.state}|${dk}`, p)
    }
    return m
  }
  const pick = (cands: Prospect[] | undefined, city: string | null): Prospect | null => {
    if (!cands?.length) return null
    if (cands.length === 1) return cands[0]
    const c = (city ?? '').toLowerCase()
    return cands.find((p) => (p.city ?? '').toLowerCase() === c) ?? [...cands].sort((a, b) => (b.revenue ?? 0) - (a.revenue ?? 0))[0]
  }
  let byKey = keyIndex()
  const crmMatch = new Map<string, string>() // prospect id -> CRM org id
  const extra: { id: string; source: string; name: string; city: string | null; state: string; website: string | null; crm: string | null; county: string | null }[] = []
  for (const o of crmOrgs) {
    const st = o.usState && /^[A-Z]{2}$/.test(o.usState) ? o.usState : null
    if (!st || !isLocalChamberName(o.name, o.hqCity ?? '', st)) continue
    const p = pick(byKey.get(`${st}|${chamberKey(o.name)}`), o.hqCity)
    if (p) { if (!crmMatch.has(p.id)) crmMatch.set(p.id, o.id) }
    else extra.push({ id: `crm-${o.id}`, source: 'CRM', name: o.name, city: o.hqCity, state: st, website: o.website, crm: o.id, county: countyOfCity(st, o.hqCity) })
  }
  const edoMatch = new Map<string, string>() // prospect id -> LocalPartnerOrg id (one org: chamber and economic development)
  for (const e of edos) {
    if (!isLocalChamberName(e.name, e.city ?? '', e.state)) continue
    const p = pick(byKey.get(`${e.state}|${chamberKey(e.name)}`), e.city)
    if (p) { if (!edoMatch.has(p.id)) edoMatch.set(p.id, e.id) }
    else if (!extra.some((x) => x.state === e.state && chamberKey(x.name) === chamberKey(e.name))) {
      extra.push({ id: `lpo-${e.id}`, source: 'LOCAL_EDO', name: e.name, city: e.city, state: e.state, website: e.website, crm: null, county: edoCounties(e)[0] ?? null })
    }
  }
  if (extra.length) {
    await prisma.$executeRaw`
      insert into "ChamberProspect" (id, source, name, "nameKey", city, state, website, "crmOrganizationId", "countyFips", "updatedAt")
      select u.id, u.src, u.name, u.k, u.city, u.state, u.web, u.crm, u.cf, now()
      from unnest(${extra.map((x) => x.id)}::text[], ${extra.map((x) => x.source)}::text[], ${extra.map((x) => x.name)}::text[],
        ${extra.map((x) => chamberKey(x.name))}::text[], ${extra.map((x) => x.city)}::text[], ${extra.map((x) => x.state)}::text[],
        ${extra.map((x) => x.website)}::text[], ${extra.map((x) => x.crm)}::text[], ${extra.map((x) => x.county)}::text[])
        as u(id, src, name, k, city, state, web, crm, cf)
      on conflict (id) do update set name = excluded.name, "nameKey" = excluded."nameKey", city = excluded.city, state = excluded.state,
        website = coalesce("ChamberProspect".website, excluded.website), "countyFips" = coalesce("ChamberProspect"."countyFips", excluded."countyFips"), "updatedAt" = now()`
    for (const x of extra) if (x.source === 'LOCAL_EDO') edoMatch.set(x.id, x.id.slice(4))
    prospects = await loadProspects()
    byKey = keyIndex()
  }

  // ── links ──────────────────────────────────────────────────────────────────────────────────────────────────────────
  const leads = await prisma.$queryRaw<{ id: string; ein: string; website: string | null; geoAreaId: string | null; crmOrganizationId: string | null }[]>`
    select id, ein, website, "geoAreaId", "crmOrganizationId" from "GeoOrgLead" where kind = 'CHAMBER'`
  const leadByEin = new Map(leads.map((l) => [l.ein, l]))
  const crmById = new Map(crmOrgs.map((o) => [o.id, o]))
  const boards = await prisma.$queryRaw<{ id: string; organization: string; url: string; states: string[]; crmOrgId: string | null }[]>`
    select id, organization, url, states, "crmOrgId" from "CompetitorJobBoard" where "isProspect" = true`
  const edoById = new Map(edos.map((e) => [e.id, e]))
  const edoByDomain = new Map<string, string>()
  for (const e of edos) { const d = ownDomain(e.website); if (d) edoByDomain.set(d, e.id) }
  const edoByKey = new Map<string, string>()
  for (const e of edos) { const k = chamberKey(e.name); if (k.length > 3) edoByKey.set(`${e.state}|${k}`, e.id) }
  // CRM organizations by the chamber's own domain (its website, or where it lands after redirects): One Louisville's CRM record is
  // found from greaterlouisville.com -> onelouisville.org. Shared hosts (social pages, site builders, .gov) never match.
  const siteDom = (p: Prospect) => (p.siteDomain && !SHARED_HOST.test(p.siteDomain) ? p.siteDomain : null)
  const chamberDomains = [...new Set(prospects.flatMap((p) => [ownDomain(p.website), siteDom(p)]).filter((d): d is string => !!d))]
  const crmDomainRows = chamberDomains.length ? await prisma.$queryRaw<{ id: string; name: string; d: string | null; e: string | null; employerOnly: boolean }[]>`
    select id, name, lower(substring(website from '^(?:https?://)?(?:www[0-9]?[.])?([^/:?#]+)')) d, lower("emailDomain") e,
      ("orgTypes" = array['EMPLOYER']::"CrmOrgType"[]) "employerOnly"
    from "CrmOrganization" where lower("emailDomain") = any(${chamberDomains})
      or lower(substring(website from '^(?:https?://)?(?:www[0-9]?[.])?([^/:?#]+)')) = any(${chamberDomains})` : []
  const crmByDomain = new Map<string, string>()
  // Several CRM orgs on one domain: the one named like a chamber or metro partnership first, never an employer-only record first.
  const chamberish = (n: string) => (/chamber|partnership|alliance|board of trade/i.test(n) ? 0 : 1)
  for (const r of [...crmDomainRows].sort((a, b) => Number(a.employerOnly) - Number(b.employerOnly) || chamberish(a.name) - chamberish(b.name) || a.name.length - b.name.length)) {
    for (const d of [r.d, r.e]) if (d && !crmByDomain.has(d)) crmByDomain.set(d, r.id)
  }
  const countyOfEdo = new Map(edos.map((e) => [e.id, new Set(edoCounties(e))]))
  // Local EDOs by metro, else by county.
  const edosByArea = new Map<string, string[]>()
  for (const e of edos) {
    const areas = new Set(edoCounties(e).map((f) => (CBSA_OF_COUNTY.has(f) ? `m${CBSA_OF_COUNTY.get(f)}` : `c${f}`)))
    for (const a of areas) (edosByArea.get(a) ?? edosByArea.set(a, []).get(a)!).push(e.id)
  }

  type Linked = Prospect & { fips: string | null; cbsa: string | null; regionName: string | null; lead: string | null; crm: string | null; web: string | null
    board: { id: string; url: string } | null; relation: string; combinedEdo: string | null; related: string[]; relatedName: string | null }
  const linked: Linked[] = prospects.map((p) => {
    const lead = p.ein ? leadByEin.get(p.ein) ?? null : null
    const web = p.website ?? lead?.website ?? (p.crmOrganizationId ? crmById.get(p.crmOrganizationId)?.website ?? null : null)
    const d = ownDomain(web)
    const sd = siteDom(p)
    const dk = p.dbaName ? chamberKey(p.dbaName) : ''
    // One org that is chamber and economic development: an EDO record with its name, its DBA name or its website, or its own site says so.
    const combinedEdo = edoMatch.get(p.id) ?? (d ? edoByDomain.get(d) : undefined) ?? (sd ? edoByDomain.get(sd) : undefined)
      ?? (dk.length > 3 ? edoByKey.get(`${p.state}|${dk}`) : undefined) ?? null
    const runsEdo = !!p.siteSignals?.runsEdo && p.siteStatus === 'ok'
    const crm = p.crmOrganizationId ?? crmMatch.get(p.id) ?? lead?.crmOrganizationId ?? (sd ? crmByDomain.get(sd) : undefined) ?? (d ? crmByDomain.get(d) : undefined)
      ?? (combinedEdo ? crmByDomain.get(ownDomain(edoById.get(combinedEdo)?.website) ?? '') : undefined) ?? null
    const fips = p.countyFips ?? (lead?.geoAreaId && countyById.has(lead.geoAreaId) ? lead.geoAreaId : null) ?? countyOfCity(p.state, p.city)
    const cbsa = p.scope === 'STATE' ? null : fips ? CBSA_OF_COUNTY.get(fips) ?? null : null
    const regionName = p.scope === 'STATE' ? stateArea.get(p.state)?.name ?? p.state : cbsa ? METRO_BY_CBSA.get(cbsa)?.n ?? null : fips ? `${countyById.get(fips)?.name ?? fips}, ${p.state}` : null
    const related = p.scope === 'STATE' ? [] : (cbsa ? edosByArea.get(`m${cbsa}`) : fips ? edosByArea.get(`c${fips}`) : undefined) ?? []
    // The partner to show: the EDO for the chamber's own county first, then one in its own state, then one across a state line
    // (a Louisville chamber's partner is Louisville's, not southern Indiana's).
    const others = orderPartners(related.filter((id) => id !== combinedEdo), { fips, state: p.state, city: p.city }, (id) => {
      const e = edoById.get(id)
      return e ? { state: e.state, name: e.name, city: e.city, counties: countyOfEdo.get(id) ?? new Set() } : undefined
    })
    const relation = combinedEdo || runsEdo ? 'COMBINED' : others.length ? 'LINKED' : 'STANDALONE'
    const k = p.nameKey
    const board = boards.find((b) => (crm && b.crmOrgId === crm) || (b.states.includes(p.state) && k.length > 3 && chamberKey(b.organization) === k)
      || (d && domainOf(b.url)?.endsWith(d)) || (sd && domainOf(b.url)?.endsWith(sd))) ?? null
    const relatedName = combinedEdo ? edoById.get(combinedEdo)?.name ?? null : runsEdo ? 'Runs economic development itself' : others.length ? edoById.get(others[0])?.name ?? null : null
    return { ...p, fips, cbsa, regionName, lead: lead?.id ?? null, crm, web, board: board ? { id: board.id, url: board.url } : null, relation, combinedEdo,
      related: [combinedEdo, ...others].filter((x): x is string => !!x), relatedName }
  })

  // ── area signals ───────────────────────────────────────────────────────────────────────────────────────────────────
  const [metroFig] = await prisma.$queryRaw<{ m: { cbsa: string; openingsPer1k: number | null; aiSectorShare: number | null }[] | null }[]>`
    select (select jsonb_agg(jsonb_build_object('cbsa', e->>'cbsa', 'openingsPer1k', (e->>'openingsPer1k')::float8, 'aiSectorShare', (e->>'aiSectorShare')::float8))
      from jsonb_array_elements(payload->'metros') e) m from "BoardFigure" where key = 'metro-stats'`
  const metroStats = new Map((metroFig?.m ?? []).map((m) => [m.cbsa, m]))
  const warn = await prisma.$queryRaw<{ state: string; county: string | null; workers: number }[]>`
    select state, county, sum(coalesce(employees, 0))::int workers from "WarnNotice"
    where "dismissedAt" is null and "noticeDate" > ${new Date(now.getTime() - 365 * 86_400_000)} and (country is null or country = 'US')
    group by 1, 2`
  // Layoffs by county: notices that name a county go to it; the rest of a state's are shared across its counties by labor force.
  const layoffsByCounty = new Map<string, number>()
  const unplaced = new Map<string, number>()
  for (const w of warn) {
    const f = w.county ? countyByKey.get(`${w.state}|${countyKey(w.county.split(/[,;/]/)[0])}`) : undefined
    if (f) layoffsByCounty.set(f, (layoffsByCounty.get(f) ?? 0) + w.workers)
    else unplaced.set(w.state, (unplaced.get(w.state) ?? 0) + w.workers)
  }
  const stateLf = new Map<string, number>()
  for (const c of countyById.values()) stateLf.set(c.state, (stateLf.get(c.state) ?? 0) + (c.laborForce ?? 0))
  const countyLayoffs = (f: string) => {
    const c = countyById.get(f)
    if (!c) return null
    const share = c.laborForce && stateLf.get(c.state) ? (c.laborForce / stateLf.get(c.state)!) * (unplaced.get(c.state) ?? 0) : 0
    return (layoffsByCounty.get(f) ?? 0) + share
  }
  const mig = await prisma.$queryRaw<{ fips: string; population: number | null; domesticMig: number | null; year: number }[]>`
    select fips, population, "domesticMig", year from "CountyMigration"`
  const migBy = new Map(mig.map((m) => [m.fips, m]))
  const { loadCountyContext } = await import('@/lib/workforce/county-context-data')
  const { context } = (await loadCountyContext()) as { context: CountyContextData }
  // Money in the state: open bids from workforce boards (board-bids cron), open state grants (funding-opportunities cron), and
  // the AI, workforce and retraining grant programs filed in the CRM from report research ("Retraining: ..." / "Funding: ..." notes).
  const grants = await prisma.$queryRaw<{ title: string; state: string | null; states: string[] }[]>`
    select title, state, states from "FundingOpportunity" where ("closesAt" is null or "closesAt" > ${now})
    and (kind ilike '%grant%' or kind = 'FORECAST') and (state is not null or cardinality(states) > 0)`
  const bids = await prisma.$queryRaw<{ title: string; state: string; counties: string[]; statewide: boolean; board: string }[]>`
    select b.title, w.state, w.counties, w.statewide, coalesce(w."knownAs", w.name) board from "BoardBid" b join "WorkforceBoard" w on w.id = b."boardId"
    where b.status = 'OPEN' and (b.deadline is null or b.deadline > ${now})`
  const grantNotes = await prisma.$queryRaw<{ st: string; subject: string; ai: boolean }[]>`
    select o."usState" st, a.subject, (a.subject ~* '([[:<:]]AI[[:>:]]|artificial intelligence)' or coalesce(a.body, '') ~* '([[:<:]]AI[[:>:]]|artificial intelligence)') ai
    from "CrmActivity" a join "CrmOrganization" o on o.id = a."orgId"
    where a.type = 'NOTE' and a.direction = 'INTERNAL' and a.subject ~* '^(Retraining|Funding):' and o."usState" is not null`
  const notesByState = new Map<string, { count: number; ai: number; example: string | null }>()
  for (const g of grantNotes) {
    const x = notesByState.get(g.st) ?? notesByState.set(g.st, { count: 0, ai: 0, example: null }).get(g.st)!
    x.count++
    if (g.ai) x.ai++
    if (!x.example || g.ai) x.example = g.subject.replace(/^(Retraining|Funding):\s*/i, '').slice(0, 80)
  }
  // RFPs a chamber put out, from the CRM: the "RFP contact (<source>): <title> — <url>" lines fileRfpContact writes on people at its org.
  const crmIds = [...new Set(linked.map((l) => l.crm).filter((x): x is string => !!x))]
  const rfpLines = crmIds.length ? await prisma.$queryRaw<{ orgId: string; title: string; url: string | null }[]>`
    select a."orgId", m[1] title, m[2] url from "CrmAffiliation" a join "CrmPerson" p on p.id = a."personId",
      lateral regexp_matches(coalesce(p.notes, ''), 'RFP contact [(][^)]*[)]: ([^—]*?) — ([^[:space:]]+)', 'g') m
    where a."orgId" = any(${crmIds}) and p."deletedAt" is null and p.notes like '%RFP contact (%'` : []
  const rfpsByOrg = new Map<string, CrmRfpSignal[]>()
  for (const r of rfpLines) (rfpsByOrg.get(r.orgId) ?? rfpsByOrg.set(r.orgId, []).get(r.orgId)!).push({ title: r.title, url: r.url })
  const claimsFig = await readBoardFigure<ClaimsFigure>('ui-claims').catch(() => null)
  const W = wioaState as unknown as { programYearAllotments: string; states: Record<string, { allot?: { adult?: number; dw?: number; youth?: number } }> }
  const wioaFor = (st: string): ChamberSignals['wioa'] => {
    const a = W.states[st]?.allot
    const lf = stateArea.get(st)?.laborForce ?? stateLf.get(st) ?? 0
    const dollars = a ? (a.adult ?? 0) + (a.dw ?? 0) + (a.youth ?? 0) : 0
    return dollars > 0 && lf > 0 ? { state: st, dollars, perWorker: dollars / lf, year: W.programYearAllotments } : null
  }
  const wioaDist = Object.keys(W.states).map(wioaFor).filter((x): x is NonNullable<typeof x> => !!x).map((x) => x.perWorker).sort((a, b) => a - b)
  const countyNameKey = (f: string | null) => (f ? countyKey(countyById.get(f)?.name ?? '').replace(/[^a-z]/g, '') : '')

  const regionCounties = (l: Linked): string[] =>
    l.scope === 'STATE' ? [...countyById.values()].filter((c) => c.state === l.state).map((c) => c.id) : l.cbsa ? METRO_BY_CBSA.get(l.cbsa)?.f ?? [] : l.fips ? [l.fips] : []
  type Area = Pick<ChamberSignals, 'layoffs' | 'hiringPer1k' | 'aiShare' | 'migrationPer1k' | 'migrationYear' | 'laborForce' | 'unemploymentRate'>
  const areaCache = new Map<string, Area>()
  const signalsFor = (l: Linked): ChamberSignals => {
    const key = l.scope === 'STATE' ? `s${l.state}` : l.cbsa ? `m${l.cbsa}` : l.fips ? `c${l.fips}` : 'none'
    let a = areaCache.get(key)
    if (!a) {
      const fs = regionCounties(l)
      const lf = fs.reduce((s, f) => s + (countyById.get(f)?.laborForce ?? 0), 0)
      const lay = fs.reduce((s, f) => s + (countyLayoffs(f) ?? 0), 0)
      const ms = fs.map((f) => migBy.get(f)).filter((m): m is NonNullable<typeof m> => !!m && m.population != null && m.domesticMig != null)
      const pop = ms.reduce((s, m) => s + (m.population ?? 0), 0)
      const exposed = fs.length ? areaContext(context, fs).exposed : null
      const metro = l.cbsa && l.scope !== 'STATE' ? metroStats.get(l.cbsa) : undefined
      const ur = fs.map((f) => countyById.get(f)).filter((c): c is NonNullable<typeof c> => !!c && c.unemploymentRate != null && !!c.laborForce)
      const urLf = ur.reduce((s, c) => s + (c.laborForce ?? 0), 0)
      a = {
        layoffs: fs.length && lf > 0 ? { workers: Math.round(lay), per1k: (lay / lf) * 1000 } : null,
        hiringPer1k: metro?.openingsPer1k ?? null,
        aiShare: exposed ? exposed.share / 100 : null,
        migrationPer1k: pop > 0 ? (ms.reduce((s, m) => s + (m.domesticMig ?? 0), 0) / pop) * 1000 : null,
        migrationYear: ms[0]?.year ?? null,
        laborForce: lf > 0 ? lf : null,
        unemploymentRate: urLf > 0 ? ur.reduce((s, c) => s + (c.unemploymentRate ?? 0) * (c.laborForce ?? 0), 0) / urLf : null,
      }
      areaCache.set(key, a)
    }
    const ck = countyNameKey(l.fips)
    const stBids = bids.filter((b) => b.state === l.state)
    const local = stBids.find((b) => !b.statewide && ck && b.counties.some((c) => c.replace(/[^a-z]/g, '') === ck))
    const stGrants = grants.filter((g) => g.state === l.state || g.states.includes(l.state))
    const claims = claimsFig ? (() => { const c = claimsSummary(l.state, claimsFig.states[l.state]); return c ? { state: l.state, change: c.change, last4: c.last4 } : null })() : undefined
    const rev = l.source === 'IRS' ? Math.max(l.revenue ?? 0, l.income ?? 0) : null
    return {
      ...a, regionLabel: l.regionName, revenue: rev, claims, wioa: wioaFor(l.state),
      openBids: { count: stBids.length + stGrants.length, local: local ? `${local.title.slice(0, 90)} (${local.board})` : null, example: (stBids[0]?.title ?? stGrants[0]?.title ?? '').slice(0, 90) || null },
      stateGrants: notesByState.get(l.state) ?? { count: 0, ai: 0, example: null },
      ownBoard: l.board,
      site: { status: l.siteStatus ? (l.siteStatus as ChamberSignals['site']['status']) : l.web ? 'not-read' : 'no-website', signals: l.siteStatus === 'ok' ? l.siteSignals : null },
      combined: !!l.combinedEdo || l.relation === 'COMBINED',
      awards: l.awardsReadAt ? (l.awards ?? []) : undefined,
      crmRfps: l.crm ? rfpsByOrg.get(l.crm) ?? [] : [],
    }
  }
  const signals = linked.map((l) => ({ l, s: signalsFor(l) }))
  const sorted = (xs: (number | null)[]) => xs.filter((x): x is number => x != null).sort((a, b) => a - b)
  const areas = [...areaCache.values()]
  const dist: ChamberDistributions = {
    layoffs: sorted(areas.map((a) => (a.layoffs && a.layoffs.workers ? a.layoffs.per1k : null))),
    hiring: sorted(areas.map((a) => a.hiringPer1k)),
    ai: sorted(areas.map((a) => a.aiShare)),
    relocation: sorted(areas.map((a) => a.migrationPer1k)),
    unemployment: sorted(areas.map((a) => a.unemploymentRate)),
    wioa: wioaDist,
  }
  const scored = signals.map(({ l, s }) => ({ l, score: scoreChamber(s, dist) }))

  // ── write ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  for (let i = 0; i < scored.length; i += 500) {
    const c = scored.slice(i, i + 500)
    await prisma.$executeRaw`
      update "ChamberProspect" t set "countyFips" = u.cf, cbsa = u.cbsa, "regionName" = u.rn, "geoOrgLeadId" = u.lead, "crmOrganizationId" = u.crm,
        website = u.web, "competitorBoardId" = u.board, relation = u.rel, "combinedEdoId" = u.ce, "relatedEdoIds" = coalesce(u.rel_txt::text[], '{}'),
        "relatedEdoName" = u.rname, "leadScore" = u.s, "leadBreakdown" = u.b::jsonb, "scoredAt" = now(), "updatedAt" = now()
      from (select unnest(${c.map((x) => x.l.id)}::text[]) id, unnest(${c.map((x) => x.l.fips)}::text[]) cf, unnest(${c.map((x) => x.l.cbsa)}::text[]) cbsa,
        unnest(${c.map((x) => x.l.regionName)}::text[]) rn, unnest(${c.map((x) => x.l.lead)}::text[]) lead, unnest(${c.map((x) => x.l.crm)}::text[]) crm,
        unnest(${c.map((x) => x.l.web)}::text[]) web, unnest(${c.map((x) => x.l.board?.id ?? null)}::text[]) board, unnest(${c.map((x) => x.l.relation)}::text[]) rel,
        unnest(${c.map((x) => x.l.combinedEdo)}::text[]) ce, unnest(${c.map((x) => `{${x.l.related.map((r) => `"${r}"`).join(',')}}`)}::text[]) rel_txt,
        unnest(${c.map((x) => x.l.relatedName)}::text[]) rname, unnest(${c.map((x) => x.score.total)}::float8[]) s,
        unnest(${c.map((x) => JSON.stringify({ coverage: x.score.coverage, parts: x.score.parts }))}::text[]) b) u
      where t.id = u.id`
  }
  // The CRM lead list ranks organizations by priorityScore: a linked chamber's is its lead score (a hand-set override still wins).
  const toCrm = new Map<string, number>()
  for (const { l, score } of scored) if (l.crm && !l.dismissedAt) toCrm.set(l.crm, Math.max(toCrm.get(l.crm) ?? 0, score.total))
  const crmRows = [...toCrm]
  for (let i = 0; i < crmRows.length; i += 500) {
    const c = crmRows.slice(i, i + 500)
    await prisma.$executeRaw`
      update "CrmOrganization" t set "priorityScore" = u.s, "priorityComputedAt" = now()
      from unnest(${c.map(([id]) => id)}::text[], ${c.map(([, s]) => s)}::float8[]) as u(id, s) where t.id = u.id and t."priorityScore" is distinct from u.s`
  }

  const count = (r: string) => linked.filter((l) => l.relation === r).length
  return {
    irsRead, migrationYear, prospects: linked.length, fromIrs: linked.filter((l) => l.source === 'IRS').length,
    addedFromCrm: linked.filter((l) => l.source === 'CRM').length, addedFromLocalEdo: linked.filter((l) => l.source === 'LOCAL_EDO').length,
    matchedCrm: crmMatch.size, matchedLocalEdo: [...edoMatch.keys()].filter((id) => id.startsWith('irs-')).length,
    combined: count('COMBINED'), linked: count('LINKED'), standalone: count('STANDALONE'), scored: scored.length, ms: Date.now() - started,
  }
}

async function loadProspects(): Promise<Prospect[]> {
  return prisma.$queryRaw<Prospect[]>`
    select id, source, ein, name, "nameKey", city, state, scope, revenue, income, "countyFips", website, "crmOrganizationId", "dismissedAt",
      "dbaName", "siteDomain", "siteStatus", "siteSignals", awards, "awardsReadAt"
    from "ChamberProspect"`
}
