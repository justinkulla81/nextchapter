import 'server-only'
import { prisma } from '@/lib/prisma'
import { fetchOpportunityText } from '@/lib/bid-evaluator/fetch-doc'
import { contactsFromText, fileRfpContact } from '@/lib/crm/rfp-contacts'
import { bidFitsUs } from './relevance'
import { orgForBoard } from './crm-filing'

export interface BidContactsResult { read: number; withContact: number; peopleCreated: number; unreadable: number; stoppedEarly: boolean }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Reads the document of each workforce-board bid that fits us and files the named contact it publishes (a person, with their
 * own address only) in the CRM, on the board's organization, with the bid on their notes. No model, no paid API: the document
 * text and a name-matches-mailbox rule (contactsFromText). Each bid is read once (contactsReadAt), found or not, one request
 * at a time with a pause between.
 *
 * Data: per bid one narrow BoardBid row (~300 B) and a handful of CRM lookups; at most ~25 bids a day from the cron
 * (well under 1 MB a day). The backfill (scripts/crm/backfill-rfp-contacts.ts) runs it once over the bids already stored.
 */
export async function readBidContacts(opts: { max?: number; deadlineMs?: number; includeClosed?: boolean; pauseMs?: number } = {}): Promise<BidContactsResult> {
  const started = Date.now()
  const res: BidContactsResult = { read: 0, withContact: 0, peopleCreated: 0, unreadable: 0, stoppedEarly: false }
  const bids = await prisma.boardBid.findMany({
    where: { contactsReadAt: null, status: { in: opts.includeClosed ? ['OPEN', 'CLOSED'] : ['OPEN'] } },
    select: { id: true, boardId: true, title: true, url: true, deadline: true, orgId: true },
    orderBy: { firstSeenAt: 'desc' },
    take: 2000,
  })
  const fit = bids.filter((b) => bidFitsUs(b.title))
  const boards = new Map((await prisma.workforceBoard.findMany({ where: { id: { in: [...new Set(fit.map((b) => b.boardId))] } }, select: { id: true, name: true, state: true, website: true } })).map((b) => [b.id, b]))

  for (const b of fit) {
    if (res.read >= (opts.max ?? 25)) break
    if (opts.deadlineMs && Date.now() - started > opts.deadlineMs) { res.stoppedEarly = true; break }
    const board = boards.get(b.boardId)
    if (!board) continue
    res.read++
    const doc = await fetchOpportunityText(b.url, b.title).catch(() => ({ text: '', docUrls: [], error: 'unreachable' }))
    const contacts = doc.text ? contactsFromText(doc.text) : []
    if (!doc.text.trim()) res.unreadable++
    let personId: string | null = null
    if (contacts.length) {
      const orgId = b.orgId ?? await orgForBoard(board)
      if (orgId) {
        for (const c of contacts) {
          const r = await fileRfpContact({ orgId, contact: c, rfp: { title: `${board.name}: ${b.title}`, url: b.url, deadline: b.deadline, source: 'workforce board bid' }, role: 'WORKFORCE_STAFF' })
          personId ??= r.personId
          if (r.created) res.peopleCreated++
        }
        res.withContact++
      }
    }
    const first = contacts[0]
    await prisma.boardBid.update({
      where: { id: b.id },
      data: { contactsReadAt: new Date(), contactName: first?.fullName ?? null, contactTitle: first?.title ?? null, contactEmail: first?.email ?? null, contactPhone: first?.phone ?? null, contactPersonId: personId },
    })
    await sleep(opts.pauseMs ?? 1000)
  }
  return res
}
