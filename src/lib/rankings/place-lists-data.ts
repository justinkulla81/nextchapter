import 'server-only'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import type { MetroStat } from '@/lib/rankings/metro-places'
import type { PlaceProgram } from '@/lib/workforce/peer-compare'
import placesFile from '@/lib/workforce/data/place-programs.json'

// Data use: the place programs are a bundled file (no database read). The metric lists read the one 'metro-stats' BoardFigure
// row (~0.4 MB); the pages revalidate every 6 hours, so 3 pages × 4 a day × 0.4 MB is under 0.01 GB a day.

const FILE = placesFile as unknown as { checked: string; metros: string[]; metroNames: Record<string, string>; programs: PlaceProgram[] }
export const PLACE_PROGRAMS = FILE.programs
export const PLACES_CHECKED = FILE.checked
export const RESEARCHED_METROS = FILE.metros.length
/** "Louisville/Jefferson County, KY-IN" from the research list. */
export const metroName = (cbsa: string) => FILE.metroNames[cbsa] ?? null

export async function loadMetroStats(): Promise<{ builtAt: string; metros: MetroStat[] } | null> {
  return readBoardFigure<{ builtAt: string; metros: MetroStat[] }>('metro-stats').catch(() => null)
}
