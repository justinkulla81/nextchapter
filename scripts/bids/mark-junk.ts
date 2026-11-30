/**
 * One-time (and re-runnable) clean-up: marks OPEN board bids that are not live solicitations as JUNK, with the reason,
 * using the same rules as the weekly crawl (bidJunkReason in src/lib/bids/relevance.ts). Owner approved 2026-11-30.
 *
 *   npx tsx scripts/bids/mark-junk.ts            dry run: prints what would change
 *   npx tsx scripts/bids/mark-junk.ts --commit   writes
 *
 * Undo: UPDATE "BoardBid" SET status = 'OPEN', "junkReason" = NULL WHERE status = 'JUNK';
 * Reads ~200 narrow rows (OPEN only).
 */
import { PrismaClient } from '@prisma/client'
import { bidJunkReason } from '../../src/lib/bids/relevance'

const COMMIT = process.argv.includes('--commit')

async function main() {
  const prisma = new PrismaClient()
  const now = new Date()
  const rows = await prisma.boardBid.findMany({ where: { status: 'OPEN' }, select: { id: true, boardId: true, title: true, url: true, deadline: true }, take: 5000 })
  const marks = rows.map((r) => ({ r, reason: bidJunkReason(r, now) })).filter((x) => x.reason)
  const counts: Record<string, number> = {}
  for (const m of marks) counts[m.reason!] = (counts[m.reason!] ?? 0) + 1
  console.log(`OPEN ${rows.length}  junk ${marks.length}  ${JSON.stringify(counts)}  ${COMMIT ? 'COMMIT' : 'DRY RUN'}`)
  for (const m of marks) console.log(`  ${m.reason!.padEnd(10)} ${m.r.boardId}  ${m.r.title.slice(0, 100)}`)
  if (COMMIT) {
    for (const m of marks) await prisma.boardBid.update({ where: { id: m.r.id }, data: { status: 'JUNK', junkReason: m.reason } })
    console.log('Done.')
  }
  await prisma.$disconnect()
}
main()
