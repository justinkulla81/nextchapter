import { RefreshSection } from '@/components/marketing/refresh/parts'
import { NumberTiles } from '@/components/organizations/NumberTiles'
import { WorkforceStatsTracker } from '@/components/organizations/WorkforceStatsTracker'
import { loadEntryLevelLine, loadWorkforceNumbers } from '@/lib/marketing/workforce-numbers'

// What a workforce board asks about, out of everything workforce-numbers.ts counts: six, not seventeen.
const SHOWN = ['live_jobs', 'employers', 'public_mission', 'ai_skill_jobs', 'courses', 'job_centers']

/**
 * The live counts on https://launchyournextchapter.com/government-workforce (src/lib/marketing/workforce-numbers.ts). A figure that
 * fails to load drops its tile; if nothing loads, the section is not rendered.
 */
export async function WorkforceNumbers({ page }: { page: string }) {
  const [groups, entryLine] = await Promise.all([loadWorkforceNumbers(), loadEntryLevelLine()])
  const all = groups.flatMap((g) => g.tiles)
  const tiles = SHOWN.flatMap((k) => all.find((t) => t.key === k) ?? [])
  if (tiles.length === 0) return null
  return (
    <RefreshSection id="by-the-numbers" title="What your job seekers get today">
      <WorkforceStatsTracker page={page} tiles={tiles.map((t) => t.key)}>
        <NumberTiles tiles={tiles} />
        {entryLine && <p className="mx-auto mt-8 max-w-3xl text-center text-base text-ink">{entryLine}</p>}
        <p className="mx-auto mt-6 max-w-3xl text-center text-sm text-muted-foreground">
          <span className="font-semibold text-ink">How we count:</span> from our live database, refreshed daily and rounded down. Internships and closed
          postings are left out, and a job listed more than once counts once.
        </p>
      </WorkforceStatsTracker>
    </RefreshSection>
  )
}
