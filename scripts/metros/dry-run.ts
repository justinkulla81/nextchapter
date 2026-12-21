// Dry run of the multi-metro employer feed for a few metros: no database reads or writes. Per metro and job system, how many
// jobs the boards list in the metro and how many the feed would fetch (worth); the national Phenom sites are read once for
// all the metros' states and split by metro. With FETCH=n, also reads up to n job pages per metro and system and reports
// how many the regional screen keeps (an estimate of rows added).
//   NODE_OPTIONS='--conditions=react-server' npx tsx scripts/metros/dry-run.ts 18140 39580 28140 41620 40060
import { metroBoards, metroStates, NATIONAL_PHENOM } from '@/lib/jobs/metro-boards'
import { metroByCbsa, metroFeedRegion, splitByMetro } from '@/lib/jobs/metro-region'
import { regionAdapters, withRegionPlace } from '@/lib/jobs/regional-employer-feed'
import { listPhenom, phenomLocation, type PhenomJob } from '@/lib/jobs/regional-ats-core'
import { regionalWorthPrivateNoInterns as regionalWorthPrivate } from '@/lib/jobs/regional-screen'
import type { BoardAdapter, BoardPost } from '@/lib/jobs/gov-board-core'

const FETCH = Number(process.env.FETCH ?? 0)

async function judged<B>(a: BoardAdapter<B>, b: B, posts: BoardPost[]): Promise<{ fetched: number; kept: number }> {
  let fetched = 0, kept = 0
  for (const p of posts.slice(0, FETCH)) {
    const d = await a.detail(b, p)
    if (!d) continue
    fetched++
    if ((a.judge ?? (() => ({ keep: false })))(d, new Date()).keep) kept++
  }
  return { fetched, kept }
}

async function main() {
  const cbsas = process.argv.slice(2)
  const out: Record<string, Record<string, unknown>> = {}
  for (const cbsa of cbsas) {
    const m = metroByCbsa(cbsa)
    if (!m) { console.error('not a covered metro', cbsa); continue }
    const region = metroFeedRegion(cbsa)
    const adapters = regionAdapters(region, metroBoards(cbsa), 'metro_employer_feed')
    const row: Record<string, unknown> = { name: m.name, degreeOpenings: m.degreeOpenings, boardWcOpenings: m.boardWcOpenings }
    for (const [system, raw] of Object.entries(adapters)) {
      const a = withRegionPlace(raw as BoardAdapter<unknown>, region)
      if (a.boards.length === 0) continue
      let local = 0, worth = 0, fetched = 0, kept = 0
      for (const b of a.boards) {
        const { posts } = await a.list(b, Date.now() + 60_000)
        const w = posts.filter((p) => a.worth(p.title, b, p))
        local += posts.length; worth += w.length
        if (FETCH) { const j = await judged(a, b, w); fetched += j.fetched; kept += j.kept }
      }
      row[system] = FETCH ? { local, worth, fetched, kept } : { local, worth }
    }
    out[cbsa] = row
    console.error(cbsa, JSON.stringify(row))
  }
  // National Phenom sites: one read per state for all the metros, split by metro.
  const states = [...new Set(cbsas.flatMap((c) => { const m = metroByCbsa(c); return m ? metroStates(m) : [] }))]
  for (const b of NATIONAL_PHENOM) {
    const { posts } = await listPhenom({ ...b, place: 'United States', states }, Date.now() + 120_000, () => true)
    const split = splitByMetro(posts, (p) => phenomLocation(p.data as PhenomJob))
    for (const cbsa of cbsas) {
      const mine = split.get(cbsa) ?? []
      if (out[cbsa]) out[cbsa][`phenom:${b.employer}`] = { local: mine.length, worth: mine.filter((p) => regionalWorthPrivate(p.title)).length }
    }
  }
  console.log(JSON.stringify(out, null, 1))
}

main()
