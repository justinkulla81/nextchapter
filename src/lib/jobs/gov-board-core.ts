import type { FeedPosting, judge } from '@/lib/jobs/gov-feed-core'

// What a government job system needs to provide to the weekly board feed (gov-board-feed.ts): Workday, Oracle Recruiting
// Cloud and any other system with a public job list and job detail. No database access.

export interface BoardPost { key: string; title: string; data?: unknown }

export interface BoardAdapter<B> {
  /** Stored on the row: who added it. Never 'ncrawl'. */
  addedBy: string
  sourceName: string
  /** Stored on the row; default 'public_sector'. */
  sourceCategory?: string
  /**
   * When true, a job already on the board under any source (an ncrawl import of the same url) counts as known, so its
   * detail is not fetched again. Rows are still confirmed and archived only for this adapter's own rows.
   */
  knownFromAnySource?: boolean
  boards: B[]
  /** Rows of this board start with this url prefix. */
  prefix: (b: B) => string
  urlOf: (b: B, post: BoardPost) => string
  /** Every open job of the board; complete is false when the list could not be read to the end. */
  list: (b: B, deadline: number) => Promise<{ posts: BoardPost[]; complete: boolean }>
  detail: (b: B, post: BoardPost) => Promise<FeedPosting | null>
  /** Titles worth fetching (the board is passed for adapters whose boards differ, e.g. public and private; the post for a list row's own fields, e.g. its district). */
  worth: (title: string, board: B, post?: BoardPost) => boolean
  /** The screen a fetched job passes; default the feeds' judge (gov-feed-core). */
  judge?: typeof judge
}
