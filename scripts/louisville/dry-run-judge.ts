// Dry run of one regional system with the job pages read (no database): per worth-fetching job, whether the screen keeps it.
//   NODE_OPTIONS='--conditions=react-server' npx tsx scripts/louisville/dry-run-judge.ts <system> [max jobs]
import { REGIONAL_ADAPTERS, withRegionPlace } from '@/lib/jobs/regional-employer-feed'
const a = withRegionPlace(REGIONAL_ADAPTERS[process.argv[2] ?? 'neogov'])
async function main() {
  const now = new Date()
  for (const b of a.boards) {
    const { posts } = await a.list(b, Date.now() + 60_000)
    const worth = posts.filter((p) => a.worth(p.title, b, p)).slice(0, Number(process.argv[3] ?? 40))
    let kept = 0
    for (const p of worth) {
      const d = await a.detail(b, p)
      const v = d ? (a.judge!)(d, now) : null
      if (v?.keep) kept++
      console.log(v?.keep ? 'KEEP' : 'drop', v && !v.keep ? v.reason : v?.keep ? v.level : 'no detail', '|', p.title.slice(0, 60), '|', d?.city, d?.employmentType)
    }
    console.log({ worth: worth.length, kept })
  }
}
main()
