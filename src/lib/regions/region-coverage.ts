// How much of a region's hiring the board carries, said as jobs and named employers, never a percentage (owner, 2026-12-21):
// "2,800 open jobs today across every occupation, from Norton Healthcare, Humana, Jefferson County Public Schools and 1,400 more employers". Worked out from
// the region board's snapshot (region-board-server.ts loadRegionView), so it costs no read of its own. Pure, no database.

import { employerKey } from './board-owner'

export interface RegionCoverage {
  /** Open jobs on the board today (internships left out, as the board's own total does). */
  jobs: number
  /** Distinct employers behind them. */
  employers: number
  /** The employers named in the line: the most open jobs first. */
  named: string[]
  /** Employers not named. */
  more: number
}

/** The coverage of one board view. `name` employers are named, by open jobs (ties by name, so the line is stable). */
export function regionCoverage(jobs: { company: string; intern?: boolean }[], name = 3): RegionCoverage {
  const by = new Map<string, { label: string; n: number }>()
  let open = 0
  for (const j of jobs) {
    if (j.intern || !j.company?.trim()) continue
    open++
    const k = employerKey(j.company)
    const cur = by.get(k)
    if (cur) cur.n++
    else by.set(k, { label: j.company.trim(), n: 1 })
  }
  const ranked = [...by.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
  const named = ranked.slice(0, name).map((e) => e.label)
  return { jobs: open, employers: ranked.length, named, more: Math.max(0, ranked.length - named.length) }
}

const n0 = (n: number) => n.toLocaleString('en-US')

/** "2,800 open jobs today across every occupation, from Norton Healthcare, Humana, JCPS and 1,400 more employers." Null with no jobs. */
export function coverageLine(c: RegionCoverage): string | null {
  if (!c.jobs || !c.named.length) return null
  const jobs = `${n0(c.jobs)} open job${c.jobs === 1 ? '' : 's'} today across every occupation,`
  if (!c.more) {
    const list = c.named.length === 1 ? c.named[0] : `${c.named.slice(0, -1).join(', ')} and ${c.named[c.named.length - 1]}`
    return `${jobs} from ${list}.`
  }
  return `${jobs} from ${c.named.join(', ')} and ${n0(c.more)} more employer${c.more === 1 ? '' : 's'}.`
}

/** The "How we count" text that goes with the line, in a disclosure. */
export function coverageHowWeCount(regionName: string): string {
  return `Open jobs are the jobs on the ${regionName} board right now: postings read from employers’ own career sites and job systems, and jobs employers post with us, in the region’s counties. A job is counted once, and leaves the count when the employer’s posting closes. Internships are counted separately. This counts every occupation; white-collar figures (management, business, financial and professional jobs only) are a smaller, separate count. Employers are counted once each, under the name on their postings, and named by how many jobs they have open. We don’t give a share of all the region’s jobs: no source counts every opening, so a percentage would be a guess.`
}
