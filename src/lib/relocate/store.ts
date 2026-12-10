import 'server-only'
import { memoTtl } from '@/lib/db/heavy'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import type { RelocateSnapshot } from '@/lib/relocate/score'

// The stored snapshot (one BoardFigure row, ~60 KB), held per instance for an hour. A failed read gives null: the pages still list
// every program, with the area figures marked as not yet available.
const load = memoTtl(60 * 60_000, () => 'all', () => readBoardFigure<RelocateSnapshot>('relocate-places'))
export const getRelocateSnapshot = (): Promise<RelocateSnapshot | null> => load().catch(() => null)
