import 'server-only'
import { prisma } from '@/lib/prisma'
import { fetchGrantDetail } from '@/lib/funding-opportunities/grants-gov'
import { cleanContact, fileRfpContact, parseContactLine, type RfpContact } from '@/lib/crm/rfp-contacts'
import { readBidContacts } from '@/lib/bids/bid-contacts'

/**
 * Backfill (owner, 2026-12-02): the named contacts of the RFPs, grants and bids already in the database go into the CRM as
 * people, with the RFP on their notes and as the lead's primary person where it is a CRM lead. People only, with their own
 * address only (rfp-contacts-core). Idempotent: a re-run adds nothing twice. Run by /api/cron/rfp-contacts-backfill (on demand,
 * not scheduled) or scripts/crm/backfill-rfp-contacts.ts.
 *
 * Sources: (1) funding and RFP leads whose next step names a contact (CrmOpportunity, ~225 rows); (2) Grants.gov notices in
 * FundingOpportunity (one detail request each); (3) RFP notes filed by the daily digest that name a contact; (4) bid evaluations;
 * (5) workforce-board bids that fit us, open and closed (one document read each, paced, until the time budget runs out; each bid
 * is read once, so calling again carries on). Data: a few thousand narrow rows in all, well under 50 MB, once.
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Tally = Record<string, { seen: number; people: number; created: number; linked: number }>

async function file(tally: Tally, added: string[], commit: boolean, src: string, orgId: string | null, contacts: RfpContact[], rfp: { title: string; url: string; deadline?: Date | null; source: string }, role: 'GRANTS' | 'WORKFORCE_STAFF', opportunityId?: string) {
  const t = (tally[src] ??= { seen: 0, people: 0, created: 0, linked: 0 })
  t.seen++
  if (!orgId) return
  for (const c of contacts) {
    const r = await fileRfpContact({ orgId, contact: c, rfp, role, opportunityId, dryRun: !commit })
    t.people++
    if (r.created) { t.created++; added.push(`${c.fullName}${c.title ? `, ${c.title}` : ''} — ${rfp.title.slice(0, 80)}`) }
    if (r.linked) t.linked++
  }
}

export async function backfillRfpContacts(opts: { commit: boolean; bids: boolean; sources?: boolean; bidDeadlineMs?: number }) {
  const { commit } = opts
  const tally: Tally = {}
  const added: string[] = []
  // Sources 1 to 4 are small and are re-read at most once a day (sources: false skips them on the hourly bid runs).
  if (opts.sources !== false) {
    // (1) Leads whose next step names a contact.
    const opps = await prisma.crmOpportunity.findMany({
      where: { nextStep: { contains: 'Contact: ' }, orgId: { not: null } },
      select: { id: true, title: true, url: true, orgId: true, nextStep: true, pipeline: { select: { key: true } }, deadlines: { select: { dueAt: true }, orderBy: { dueAt: 'desc' }, take: 1 } },
    })
    for (const o of opps) {
      const contacts = (o.nextStep ?? '').split('\n').filter((l) => /^Contact:/.test(l.trim())).flatMap(parseContactLine)
      const board = /board|workforce/i.test(o.title) && o.pipeline?.key !== 'grants'
      await file(tally, added, commit, 'funding and RFP leads', o.orgId, contacts, { title: o.title, url: o.url ?? '', deadline: o.deadlines[0]?.dueAt ?? null, source: board ? 'workforce board RFP' : 'funding lead' }, board ? 'WORKFORCE_STAFF' : 'GRANTS', o.id)
    }

    // (2) Grants.gov notices: the grantor named on each.
    const grants = await prisma.fundingOpportunity.findMany({ where: { source: 'grants.gov' }, select: { externalId: true, title: true, url: true, orgId: true, closesAt: true } })
    for (const g of grants) {
      const d = await fetchGrantDetail(g.externalId).catch(() => null)
      await file(tally, added, commit, 'Grants.gov notices', g.orgId, d?.contact ? [d.contact] : [], { title: g.title, url: g.url, deadline: g.closesAt, source: 'Grants.gov' }, 'GRANTS')
      await sleep(800)
    }

    // (3) RFP notes from the daily digest that name a contact ("Contact: Name, Title" in the body; the link is a line of its own).
    const notes = await prisma.crmActivity.findMany({
      where: { sourceRef: { startsWith: 'p0lead:' }, subject: { contains: 'rfp:', mode: 'insensitive' }, body: { contains: 'Contact: ' } },
      select: { orgId: true, subject: true, body: true, occurredAt: true },
    })
    for (const n of notes) {
      const lines = (n.body ?? '').split('\n')
      const url = lines.find((l) => /^https?:\/\//.test(l.trim()))?.trim() ?? ''
      const contacts = lines.filter((l) => /^Contact:/.test(l)).flatMap(parseContactLine)
      await file(tally, added, commit, 'digest RFP notes', n.orgId, contacts, { title: (n.subject ?? '').replace(/^.*?rfp:\s*/i, ''), url, source: 'RFP' }, 'GRANTS')
    }

    // (4) Bid evaluations: the contact the model read off the document.
    const evals = await prisma.bidEvaluation.findMany({ where: { profile: { not: undefined } }, select: { sourceKind: true, sourceId: true, title: true, url: true, dueAt: true, profile: true } })
    for (const e of evals) {
      const p = (e.profile ?? {}) as { contact?: { name?: string | null; email?: string | null; phone?: string | null } }
      const c = p.contact ? cleanContact(p.contact) : null
      const orgId = e.sourceKind === 'BOARD_BID'
        ? (await prisma.boardBid.findUnique({ where: { id: e.sourceId }, select: { orgId: true } }))?.orgId ?? null
        : (await prisma.fundingOpportunity.findFirst({ where: { id: e.sourceId }, select: { orgId: true } }))?.orgId ?? null
      await file(tally, added, commit, 'bid evaluations', orgId, c ? [c] : [], { title: e.title, url: e.url, deadline: e.dueAt, source: e.sourceKind === 'BOARD_BID' ? 'workforce board bid' : 'federal notice' }, e.sourceKind === 'BOARD_BID' ? 'WORKFORCE_STAFF' : 'GRANTS')
    }
  }

  // (5) Workforce-board bids: read each document once (open and closed, the ones that fit us).
  const bids = commit && opts.bids ? await readBidContacts({ includeClosed: true, max: 5000, pauseMs: 700, deadlineMs: opts.bidDeadlineMs }) : 'not run (dry run, or bids=0)'
  return { commit, tally, boardBids: bids, newPeople: added }
}

