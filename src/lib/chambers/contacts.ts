import 'server-only'
import { prisma } from '@/lib/prisma'
import { hunterConfigured, hunterDomainSearch, hunterFindEmail } from '@/lib/crm/hunter'
import { addContactToCrm } from '@/lib/crm/add-contact'
import { goalsForRoles } from '@/lib/crm/goals'
import { isRoleAddress } from '@/lib/email/generic-address'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { parse990, splitName } from './form990'
import { csvFields } from './refresh'

/**
 * A named contact at each of the 200 highest-scoring chambers (owner-approved 2026-12-21, at most 200 Hunter lookups in all).
 *
 * 1. The president / CEO from the chamber's latest e-filed Form 990 (free): the IRS e-file index gives the filing, the
 *    GivingTuesday 990 data lake (a public AWS open-data bucket) serves its XML. The 990 also gives the website.
 * 2. A contact Hunter already found for the chamber (GeoOrgLead, an earlier pass) is filed without a new lookup.
 * 3. Hunter: the email finder for the named leader at the chamber's domain; else a domain search for an executive,
 *    membership or economic development role. Never twice for one domain, and never past HUNTER_BUDGET calls in total
 *    (the sum of ChamberProspect.hunterCalls), so the weekly cron cannot spend more than the owner approved.
 * 4. The person is filed in the CRM under the chamber's organization (created when missing), emailSource Hunter. Only a
 *    Hunter "valid" address is deliverable; anything else is kept on the person as risky (never emailed). Generic mailboxes
 *    are never stored (generic-email-extension). Nobody is emailed.
 */

export const HUNTER_BUDGET = 200
export const CONTACT_TOP_N = 200
const GT_XML = (objectId: string) => `https://gt990datalake-rawdata.s3.amazonaws.com/EfileData/XmlFiles/${objectId}_public.xml`
const IRS_INDEX = (y: number) => `https://apps.irs.gov/pub/epostcard/990/xml/${y}/index_${y}.csv`
const UA = 'NextChapter chamber list (launchyournextchapter.com)'
const TITLE_RANK = (t: string) =>
  /president|ceo|chief executive|executive director/i.test(t) && !/vice|vp\b|board|chair/i.test(t) ? 0
    : /economic|workforce|talent|business (development|retention)|membership|member/i.test(t) ? 1
      : /director|vice president|\bvp\b|chief/i.test(t) ? 2 : 9

const domainOf = (url: string | null | undefined): string | null => {
  if (!url) return null
  try {
    const h = new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^(www\d?|home|web)\./, '')
    return /\./.test(h) && !/(facebook|linkedin|instagram|twitter|google|wix|weebly|godaddy|yahoo|gmail)\./.test(h) ? h : null
  } catch { return null }
}
const hunterStatus = (s: string | null | undefined) => (s === 'valid' || s === 'deliverable' ? 'deliverable' : s === 'invalid' ? 'invalid' : 'risky')

/** The latest e-filed 990 / 990-EZ object id for each EIN, from this year's and last year's IRS e-file index (streamed). */
export async function latestFilings(eins: Set<string>, now: Date): Promise<Map<string, string>> {
  const best = new Map<string, { period: string; id: string }>()
  for (const y of [now.getUTCFullYear(), now.getUTCFullYear() - 1]) {
    const res = await fetch(IRS_INDEX(y), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(180_000) }).catch(() => null)
    if (!res?.ok || !res.body) continue
    const reader = res.body.getReader()
    const dec = new TextDecoder('latin1')
    let rest = ''
    const take = (line: string) => {
      const f = csvFields(line)
      // RETURN_ID,FILING_TYPE,EIN,TAX_PERIOD,SUB_DATE,TAXPAYER_NAME,RETURN_TYPE,DLN,OBJECT_ID,XML_BATCH_ID
      const [ein, period, type, id] = [f[2], f[3], f[6], f[8]]
      if (!ein || !eins.has(ein) || !/^990(EZ)?$/.test(type ?? '') || !id) return
      if (!best.has(ein) || (period ?? '') > best.get(ein)!.period) best.set(ein, { period: period ?? '', id })
    }
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      const lines = (rest + dec.decode(value, { stream: true })).split(/\r?\n/)
      rest = lines.pop() ?? ''
      for (const l of lines) if (l) take(l)
    }
    if (rest) take(rest)
  }
  return new Map([...best].map(([e, v]) => [e, v.id]))
}

type Row = {
  id: string; ein: string | null; name: string; city: string | null; state: string; website: string | null; crmOrganizationId: string | null
  geoOrgLeadId: string | null; leaderName: string | null; leaderTitle: string | null; leaderSource: string | null; contactSearchedAt: Date | null
  leadScore: number | null
}

export interface ChamberContactsSummary {
  considered: number; leadersFound: number; reusedEarlierHunter: number; hunterCalls: number; budgetLeft: number
  deliverable: number; risky: number; none: number; noDomain: number; alreadyHadContact: number
}

/** Runs until done, out of budget, or past the deadline (ms since epoch). */
/** `allowHunter: false` (a manual run) files Form 990 leaders and earlier finds but makes no new Hunter lookup. */
export async function findChamberContacts(opts: { deadline: number; now?: Date; allowHunter?: boolean }): Promise<ChamberContactsSummary> {
  const now = opts.now ?? new Date()
  const [{ spent }] = await prisma.$queryRaw<{ spent: number }[]>`select coalesce(sum("hunterCalls"), 0)::int spent from "ChamberProspect"`
  let budget = HUNTER_BUDGET - spent
  const sum: ChamberContactsSummary = { considered: 0, leadersFound: 0, reusedEarlierHunter: 0, hunterCalls: 0, budgetLeft: budget, deliverable: 0, risky: 0, none: 0, noDomain: 0, alreadyHadContact: 0 }
  const rows = await prisma.$queryRaw<Row[]>`
    select id, ein, name, city, state, website, "crmOrganizationId", "geoOrgLeadId", "leaderName", "leaderTitle", "leaderSource", "contactSearchedAt", "leadScore"
    from "ChamberProspect" where "dismissedAt" is null and "leadScore" is not null order by "leadScore" desc, revenue desc nulls last limit ${CONTACT_TOP_N}`
  const todo = rows.filter((r) => !r.contactSearchedAt)
  sum.considered = todo.length
  if (!todo.length) return sum

  // 1. Leaders and websites from the latest 990.
  const needLeader = todo.filter((r) => r.ein && !r.leaderSource)
  if (needLeader.length && Date.now() < opts.deadline - 120_000) {
    const filings = await latestFilings(new Set(needLeader.map((r) => r.ein!)), now)
    const queue = [...needLeader]
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        const oid = filings.get(r.ein!)
        let leader: ReturnType<typeof parse990> | null = null
        if (oid) {
          const res = await fetch(GT_XML(oid), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30_000) }).catch(() => null)
          if (res?.ok) leader = parse990(await res.text())
        }
        r.leaderName = leader?.leader?.name ?? null
        r.leaderTitle = leader?.leader?.title ?? null
        r.leaderSource = leader?.leader ? (leader.leader.firstLast ? 'form990' : 'form990-order-unknown') : oid ? 'form990-none' : 'no-efile'
        if (!r.website && leader?.website) r.website = `https://${leader.website}`
        if (leader?.leader) sum.leadersFound++
        await prisma.$executeRaw`update "ChamberProspect" set "leaderName" = ${r.leaderName}, "leaderTitle" = ${r.leaderTitle}, "leaderSource" = ${r.leaderSource},
          website = coalesce(website, ${r.website}), "updatedAt" = now() where id = ${r.id}`
      }
    }))
  }

  // Reference for the rest: earlier Hunter finds on the chamber lead rows, CRM org websites, domains already searched,
  // and CRM orgs that already have a person with a deliverable address.
  const leadIds = todo.map((r) => r.geoOrgLeadId).filter((x): x is string => !!x)
  const leads = leadIds.length ? await prisma.$queryRaw<{ id: string; contactName: string | null; contactTitle: string | null; contactEmail: string | null; contactConfidence: string | null; contactSource: string | null }[]>`
    select id, "contactName", "contactTitle", "contactEmail", "contactConfidence", "contactSource" from "GeoOrgLead" where id = any(${leadIds})` : []
  const leadById = new Map(leads.map((l) => [l.id, l]))
  const orgIds = todo.map((r) => r.crmOrganizationId).filter((x): x is string => !!x)
  const orgs = orgIds.length ? await prisma.$queryRaw<{ id: string; website: string | null; emailDomain: string | null; hasDeliverable: boolean }[]>`
    select o.id, o.website, o."emailDomain", exists (select 1 from "CrmAffiliation" a join "CrmPerson" p on p.id = a."personId"
      where a."orgId" = o.id and a."isCurrent" and p."deletedAt" is null and p.email is not null and p."emailVerifiedStatus" in ('deliverable', 'valid')) "hasDeliverable"
    from "CrmOrganization" o where o.id = any(${orgIds})` : []
  const orgById = new Map(orgs.map((o) => [o.id, o]))
  const searched = new Set((await prisma.$queryRaw<{ d: string }[]>`select distinct "contactDomain" d from "ChamberProspect" where "contactDomain" is not null`).map((x) => x.d))

  const ensureOrg = async (r: Row, website: string | null): Promise<string> => {
    if (r.crmOrganizationId) return r.crmOrganizationId
    const canonical = normalizeOrgName(r.name)
    const found = await prisma.crmOrganization.findUnique({ where: { canonicalNameNormalized: canonical }, select: { id: true, orgTypes: true } })
    const id = found
      ? found.id
      : (await prisma.crmOrganization.create({
          data: { name: r.name, canonicalNameNormalized: canonical, orgTypes: ['NONPROFIT'], website, hqCity: r.city, hqRegion: r.state, usState: r.state, industry: 'Chamber of commerce' },
          select: { id: true },
        })).id
    if (found && !found.orgTypes.includes('NONPROFIT')) await prisma.crmOrganization.update({ where: { id }, data: { orgTypes: { push: 'NONPROFIT' } } })
    r.crmOrganizationId = id
    await prisma.$executeRaw`update "ChamberProspect" set "crmOrganizationId" = ${id} where id = ${r.id}`
    return id
  }

  const file = async (r: Row, p: { name: string; title: string | null; email: string; status: string; score: number | null; source: string; note: string }) => {
    const orgId = await ensureOrg(r, r.website)
    const res = await addContactToCrm({
      fullName: p.name, title: p.title, email: p.email.toLowerCase(), orgId, orgName: r.name, roles: ['BD_PARTNER'], goals: goalsForRoles(['BD_PARTNER']),
      priority: null, note: p.note,
    })
    if (res.outcome === 'removed') return null
    // Hunter's verdict is about this address: recorded only on a person whose email it is (a name match may hold another).
    await prisma.crmPerson.updateMany({
      where: { id: res.personId, email: { equals: p.email, mode: 'insensitive' } },
      data: { emailVerifiedStatus: p.status, emailVerifiedAt: now, emailVerifyScore: p.score, emailSource: p.source },
    }).catch(() => null)
    return res.personId
  }

  for (const r of todo) {
    if (Date.now() > opts.deadline) break
    const mark = (outcome: string, domain: string | null, calls: number, personId: string | null) => prisma.$executeRaw`
      update "ChamberProspect" set "contactSearchedAt" = now(), "contactOutcome" = ${outcome}, "contactDomain" = ${domain},
        "contactPersonId" = ${personId}, "hunterCalls" = "hunterCalls" + ${calls}, "updatedAt" = now() where id = ${r.id}`
    const org = r.crmOrganizationId ? orgById.get(r.crmOrganizationId) : undefined
    if (org?.hasDeliverable) { sum.alreadyHadContact++; await mark('has-contact', null, 0, null); continue }

    // An earlier Hunter pass already found someone here: file them, no new lookup.
    const lead = r.geoOrgLeadId ? leadById.get(r.geoOrgLeadId) : undefined
    if (lead?.contactEmail && lead.contactName && /hunter/i.test(lead.contactSource ?? '') && !isRoleAddress(lead.contactEmail) && lead.contactName.trim().includes(' ')) {
      const status = hunterStatus(lead.contactConfidence)
      if (status !== 'invalid') {
        const pid = await file(r, { name: lead.contactName, title: lead.contactTitle, email: lead.contactEmail, status, score: null, source: 'hunter-domain-search',
          note: `Chamber prospect list: found earlier by Hunter Domain Search (${lead.contactConfidence ?? 'unverified'}).${status === 'deliverable' ? '' : ' Not deliverable: never emailed.'}` })
        sum.reusedEarlierHunter++
        if (status === 'deliverable') sum.deliverable++
        else sum.risky++
        await mark(status, lead.contactEmail.split('@')[1]?.toLowerCase() ?? null, 0, pid)
        continue
      }
    }

    const domain = domainOf(r.website) ?? domainOf(org?.website) ?? (org?.emailDomain ? org.emailDomain.toLowerCase() : null)
    if (!domain) { sum.noDomain++; await mark('no-domain', null, 0, null); continue }
    if (searched.has(domain)) { await mark('domain-already-searched', domain, 0, null); continue }
    if (budget <= 0 || !hunterConfigured() || opts.allowHunter === false) break
    searched.add(domain)

    let calls = 0
    let hit: { name: string; title: string | null; email: string; status: string; score: number | null; source: string } | null = null
    const nm = r.leaderName && r.leaderSource === 'form990' ? splitName(r.leaderName) : null
    if (nm && budget > 0) {
      const f = await hunterFindEmail(domain, nm.first, nm.last).catch(() => null)
      calls++; budget--
      if (f?.email && !isRoleAddress(f.email) && hunterStatus(f.status) !== 'invalid') {
        hit = { name: r.leaderName!, title: r.leaderTitle ?? f.position ?? null, email: f.email, status: hunterStatus(f.status), score: f.score, source: 'hunter-finder' }
      }
    }
    if (!hit && budget > 0) {
      const d = await hunterDomainSearch(domain, 10).catch(() => null)
      calls++; budget--
      const best = (d?.people ?? [])
        .filter((p) => p.firstName && p.lastName && p.position && !isRoleAddress(p.email) && (p.confidence ?? 0) >= 70 && TITLE_RANK(p.position) < 9 && hunterStatus(p.status) !== 'invalid')
        .sort((a, b) => TITLE_RANK(a.position!) - TITLE_RANK(b.position!) || (b.confidence ?? 0) - (a.confidence ?? 0))[0]
      if (best) hit = { name: `${best.firstName} ${best.lastName}`, title: best.position, email: best.email, status: hunterStatus(best.status), score: best.confidence, source: 'hunter-domain-search' }
    }
    sum.hunterCalls += calls
    if (!hit) { sum.none++; await mark('none', domain, calls, null); continue }
    const pid = await file(r, { ...hit, note: `Chamber prospect list: ${hit.source === 'hunter-finder' ? `the leader named on the chamber's latest Form 990, address from Hunter Email Finder` : 'found by Hunter Domain Search'} at ${domain} (${hit.status}${hit.score != null ? `, score ${hit.score}` : ''}, ${now.toISOString().slice(0, 10)}).${hit.status === 'deliverable' ? '' : ' Not deliverable: never emailed.'}` })
    if (hit.status === 'deliverable') sum.deliverable++
    else sum.risky++
    await mark(hit.status, domain, calls, pid)
  }
  sum.budgetLeft = budget
  return sum
}
