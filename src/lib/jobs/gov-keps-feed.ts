import 'server-only'
import { runBoardFeed, type BoardFeedResult } from '@/lib/jobs/gov-board-feed'
import { kepsAdapter } from '@/lib/jobs/gov-keps-core'

// Weekly run for the keps government job source. See runBoardFeed. The Louisville region's districts are read under the
// regional screen (teachers, counselors; gov-keps-core kepsWorth), about 250 more jobs to fetch on the first run.
export async function runGovKepsFeed(): Promise<BoardFeedResult> {
  return runBoardFeed(kepsAdapter, { listBudgetMs: 40_000, totalBudgetMs: 120_000, maxNew: 600 })
}
