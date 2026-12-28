/**
 * Fills WarnNotice.naicsSector for the last 180 days (industry tracking, 2026-12-21), after
 * prisma/manual/2026-12-21_warn-notice-sector.sql is applied. The daily industry-layoffs job keeps it filled after that.
 *
 *   node --env-file=.env.local --conditions=react-server --import tsx scripts/warn/backfill-notice-sectors.ts
 *
 * Paged: 500 notices a pass, each pass reading only notices not yet checked (id, the filing's industry and the Company's
 * industry, ~120 B a row) and writing them back in one UPDATE per sector. The last 180 days held 2,927 notices on 2026-12-21:
 * 6 passes, ~0.35 MB read in all. Safe to run again: a checked notice is not read twice.
 */
import { mapNoticeSectors } from '@/lib/warn/industry-sector-run'
import { prisma } from '@/lib/prisma'

async function main() {
  const since = new Date(Date.now() - 180 * 86_400_000)
  let read = 0, mapped = 0
  for (let pass = 1; pass <= 40; pass++) {
    const r = await mapNoticeSectors({ limit: 500, since })
    read += r.read
    mapped += r.mapped
    console.log(`pass ${pass}: ${r.read} read, ${r.mapped} placed in a sector, ${r.unmapped} left unmapped`)
    if (r.done) break
  }
  console.log(`done: ${read} notices checked, ${mapped} placed (${read ? Math.round((mapped / read) * 100) : 0}%)`)
  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
