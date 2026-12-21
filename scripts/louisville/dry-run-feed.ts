// Lists the regional employer boards (no database) and prints, per board, how many local jobs it lists and how many of
// those the feed would fetch (worth): the upper bound of what one run adds. Workday may answer 429 from a cloud host.
//   NODE_OPTIONS='--conditions=react-server' npx tsx scripts/louisville/dry-run-feed.ts [system] [employer substring]
// Systems: workday, ukg, oracle, greenhouse, ashby, jibe, phenom, amazon, breezy, bamboohr, bamboohrPublic, neogov, adp,
// adpPublic, workable, jazzhr, rippling, dayforce, applicantpro, isolved.
// Candidate boards not yet in regional-employer-boards.ts: BOARDS=/path/to/boards.json (a RegionBoards object, e.g.
// {"workday":[{"host":"abbott.wd5","site":"abbottcareers","employer":"Abbott","place":"United States","searchText":"Louisville"}]}).
import { readFileSync } from 'node:fs'
import type { BoardAdapter } from '@/lib/jobs/gov-board-core'
import { LOUISVILLE, REGIONAL_ADAPTERS, regionAdapters, type RegionBoards } from '@/lib/jobs/regional-employer-feed'
import type { RegionalBoard } from '@/lib/jobs/regional-employer-boards'

async function main() {
  const [only, employer] = process.argv.slice(2)
  const adapters = process.env.BOARDS
    ? (regionAdapters(LOUISVILLE, JSON.parse(readFileSync(process.env.BOARDS, 'utf8')) as RegionBoards) as unknown as Record<string, BoardAdapter<RegionalBoard>>)
    : REGIONAL_ADAPTERS
  for (const [name, a] of Object.entries(adapters)) {
    if (only && name !== only) continue
    for (const b of a.boards) {
      if (employer && !b.employer.toLowerCase().includes(employer.toLowerCase())) continue
      const { posts, complete } = await a.list(b, Date.now() + 90_000)
      const worth = posts.filter((p) => a.worth(p.title, b, p))
      console.log(JSON.stringify({ system: name, employer: b.employer, local: posts.length, worth: worth.length, complete, sample: worth.slice(0, 3).map((p) => p.title), urls: process.env.URLS ? worth.map((p) => a.urlOf(b, p)) : undefined }))
    }
  }
}

main()
