import 'server-only'
import { readBoardFigure, writeBoardFigure } from '@/lib/jobs/stored-board-figures'
import { CLAIMS_CSV_URL, claimsSummary, parseAr539, type ClaimsFigure, type ClaimsSummary } from './ui-claims'

// Weekly initial claims by state (ETA 539), stored as one BoardFigure row ('ui-claims', ~100 KB: 53 states and territories x ~60
// weeks). Refreshed Mondays by the ui-claims cron (in bundle-monday): one ~13 MB download from the Department of Labor (no key; it
// is not database egress) and one row written. Pages read the stored row through readBoardFigure (a primary-key read held five
// minutes per instance and six hours in the shared cache): a few portal views a day, well under 0.01 GB a day.

export async function refreshClaims(): Promise<{ latestWeek: string | null; states: number; bytes: number }> {
  // The DOL server answers 403 to a user agent of plain words ('NextChapter data refresh', also 'node') and serves the file to a
  // standard product/version token with a contact URL (checked 2026-12-22; owner approved the change).
  const res = await fetch(CLAIMS_CSV_URL, { headers: { 'user-agent': 'NextChapter/1.0 (+https://launchyournextchapter.com)' }, signal: AbortSignal.timeout(90_000) })
  if (!res.ok) throw new Error(`DOL claims download failed: ${res.status}`)
  const csv = await res.text()
  const parsed = parseAr539(csv)
  if (!parsed.latestWeek || Object.keys(parsed.states).length < 40) throw new Error('DOL claims file did not parse: no states or weeks found')
  const figure: ClaimsFigure = { builtAt: new Date().toISOString(), ...parsed }
  await writeBoardFigure('ui-claims', figure)
  return { latestWeek: parsed.latestWeek, states: Object.keys(parsed.states).length, bytes: csv.length }
}

/** "Initial claims, last 4 weeks against a year ago" for each state given, in the order given. Empty before the first refresh. */
export async function claimsForStates(states: string[]): Promise<ClaimsSummary[]> {
  const fig = await readBoardFigure<ClaimsFigure>('ui-claims').catch(() => null)
  if (!fig) return []
  return [...new Set(states)].map((st) => claimsSummary(st, fig.states[st])).filter((s): s is ClaimsSummary => !!s)
}
