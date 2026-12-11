// Lists the regional employer boards (no database) and prints, per board, how many local jobs it lists and how many of
// those the feed would fetch (worth): the upper bound of what one run adds. Workday may answer 429 from a cloud host.
//   NODE_OPTIONS='--conditions=react-server' npx tsx scripts/louisville/dry-run-feed.ts [system] [employer substring]
// Systems: workday, ukg, oracle, greenhouse, ashby, jibe, phenom, amazon, breezy, bamboohr, bamboohrPublic, neogov.
import { REGIONAL_ADAPTERS } from '@/lib/jobs/regional-employer-feed'

async function main() {
  const [only, employer] = process.argv.slice(2)
  for (const [name, a] of Object.entries(REGIONAL_ADAPTERS)) {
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
