// Lists the regional employer boards (no database) and writes every regional job title with the reasons the feed would
// skip it before fetching: the government title list (isRelevantTitle, the feed's `worth`) and the import screen
// (screenImportedJob), so the screen's effect on a region can be measured. One JSON line per job.
//   NODE_OPTIONS='--conditions=react-server' npx tsx scripts/louisville/screen-drops.ts [system] > drops.jsonl
import { REGIONAL_ADAPTERS } from '@/lib/jobs/regional-employer-feed'
import { isRelevantTitle } from '@/lib/jobs/gov-titles'
import { screenImportedJob } from '@/lib/jobs/import-screen'

async function main() {
  const only = process.argv[2]
  for (const [name, a] of Object.entries(REGIONAL_ADAPTERS)) {
    if (only && name !== only) continue
    await Promise.all(a.boards.map(async (b) => {
      const { posts, complete } = await a.list(b, Date.now() + 90_000)
      for (const p of posts) {
        const s = screenImportedJob(p.title, 'United States')
        console.log(JSON.stringify({ system: name, employer: b.employer, complete, title: p.title, relevant: isRelevantTitle(p.title), screen: s.keep ? 'keep' : s.reason, level: s.keep ? s.level : null }))
      }
    }))
  }
}

main()
