import 'server-only'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { memoTtl } from '@/lib/db/heavy'
import type { MetroStat } from '@/lib/rankings/metro-places'
import type { PlaceProgram } from '@/lib/workforce/peer-compare'
import placesFile from '@/lib/workforce/data/place-programs.json'

// Data use: the place programs are a bundled file (no database read). The metric lists and the workforce board pages read the
// one 'metro-stats' BoardFigure row (~0.4 MB), held 6 hours per instance: 4 reads a day × a few instances × 0.4 MB, under 0.02 GB a day.

const FILE = placesFile as unknown as { checked: string; metros: string[]; metroNames: Record<string, string>; programs: PlaceProgram[] }
export const PLACE_PROGRAMS = FILE.programs
export const PLACES_CHECKED = FILE.checked
export const RESEARCHED_METROS = FILE.metros.length
/** "Louisville/Jefferson County, KY-IN" from the research list. */
export const metroName = (cbsa: string) => FILE.metroNames[cbsa] ?? null

// Held 6 hours per server instance: the figure is rebuilt monthly, and the workforce board pages read it too.
const load = memoTtl(6 * 60 * 60_000, () => 'all', () => readBoardFigure<{ builtAt: string; metros: MetroStat[] }>('metro-stats'))
export const loadMetroStats = (): Promise<{ builtAt: string; metros: MetroStat[] } | null> => load().catch(() => null)
