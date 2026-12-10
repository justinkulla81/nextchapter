// Lists the regional employer boards (no database) and prints, per board, how many local jobs it lists and how many of
// those the feed would fetch (worth): the upper bound of what one run adds. Workday may answer 429 from a cloud host.
//   NODE_OPTIONS='--conditions=react-server' npx tsx scripts/louisville/dry-run-feed.ts [workday|ukg|oracle|greenhouse|ashby]
import {
  regionalAshbyAdapter,
  regionalGreenhouseAdapter,
  regionalOracleAdapter,
  regionalUkgAdapter,
  regionalWorkdayAdapter,
} from '@/lib/jobs/regional-employer-feed'
import type { BoardAdapter } from '@/lib/jobs/gov-board-core'

const ADAPTERS: Record<string, BoardAdapter<{ employer: string }>> = {
  ukg: regionalUkgAdapter as never,
  oracle: regionalOracleAdapter as never,
  greenhouse: regionalGreenhouseAdapter as never,
  ashby: regionalAshbyAdapter as never,
  workday: regionalWorkdayAdapter as never,
}

async function main() {
  const only = process.argv[2]
  for (const [name, a] of Object.entries(ADAPTERS)) {
    if (only && name !== only) continue
    for (const b of a.boards) {
      const { posts, complete } = await a.list(b, Date.now() + 60_000)
      const worth = posts.filter((p) => a.worth(p.title))
      console.log(JSON.stringify({ system: name, employer: b.employer, local: posts.length, worth: worth.length, complete, sample: worth.slice(0, 3).map((p) => p.title), urls: process.env.URLS ? worth.map((p) => a.urlOf(b, p)) : undefined }))
    }
  }
}

main()
