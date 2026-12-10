/**
 * Runs the weekly competitor job board read by hand (src/lib/vision/competitor-boards.ts), e.g. for the first pass after boards
 * are added, with a longer budget than the cron's. Add --feed to also run the employer feed (competitor-board-employer-feed.ts).
 *
 *   node --conditions=react-server --import tsx scripts/vision/competitor-boards-run.ts [minutes=10] [--feed]
 */
import { refreshAllCompetitorBoards } from '@/lib/vision/competitor-boards'
import { runCompetitorBoardEmployerFeed } from '@/lib/jobs/competitor-board-employer-feed'
import { prisma } from '@/lib/prisma'

async function main() {
  const minutes = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 10)
  const r = await refreshAllCompetitorBoards(minutes * 60_000)
  for (const x of r.results) console.log(x.ok ? 'ok  ' : 'FAIL', x.url, x.jobCount ?? '', x.employers ?? '', `traced ${x.identified}`, x.error ?? '')
  console.log(`boards ${r.boards}, read ${r.read}, failed ${r.failed}, employers traced ${r.identified}`)
  if (process.argv.includes('--feed')) console.log(JSON.stringify(await runCompetitorBoardEmployerFeed(), null, 1))
  await prisma.$disconnect()
}
main().catch((e) => { console.error(e); process.exit(1) })
