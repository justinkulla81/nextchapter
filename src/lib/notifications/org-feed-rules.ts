// Pure rules behind the org feed's writers (src/lib/notifications/org-feed-sources.ts): which region a notice belongs to (the
// organization's own region, or a market it tracks), the campaign milestones, and the words of each item. No database here.

import { countyKey, noticeInRegion, type RegionArea } from '@/lib/warn/region-export-rules'

/** A tracked market (CBSA) as WARN regions: its counties by state, from the Census county list (fips → "ST|countykey"). */
export function metroAreas(cbsa: string, metros: { c: string; f: string[] }[], countyNames: Record<string, string>): RegionArea[] {
  const m = metros.find((x) => x.c === cbsa)
  if (!m) return []
  const byState = new Map<string, Set<string>>()
  for (const fips of m.f) {
    const v = countyNames[fips]
    if (!v) continue
    const [st, key] = v.split('|')
    if (!st || !key) continue
    if (!byState.has(st)) byState.set(st, new Set())
    byState.get(st)!.add(key)
  }
  // A metro always names its counties, so an area here is never "the whole state".
  return [...byState.entries()].filter(([, c]) => c.size > 0).map(([state, c]) => ({ state, counties: [...c] }))
}

export interface OrgRegions {
  /** The organization's own region (Admin › region, as Rapid response uses). */
  own: RegionArea[]
  /** Each tracked market with its name and counties. */
  tracked: { cbsa: string; name: string; areas: RegionArea[] }[]
}

/** Where a notice falls for one organization: its own region first, then the first tracked market that holds it. */
export function noticeMatch(n: { state: string | null; county: string | null }, r: OrgRegions): { via: 'region' } | { via: 'market'; cbsa: string; name: string } | null {
  if (r.own.length && noticeInRegion(n, r.own)) return { via: 'region' }
  for (const t of r.tracked) if (t.areas.length && noticeInRegion(n, t.areas)) return { via: 'market', cbsa: t.cbsa, name: t.name }
  return null
}

/** Every state a set of organizations needs notices from (for one bounded read). */
export function statesOf(regions: OrgRegions[]): string[] {
  return [...new Set(regions.flatMap((r) => [...r.own, ...r.tracked.flatMap((t) => t.areas)].map((a) => a.state.toUpperCase())))].sort()
}

/** The counts that get an item: the first, then 10, 50, 100 and every 100 after. */
export function isMilestone(n: number): boolean {
  return n === 1 || n === 10 || n === 50 || (n >= 100 && n % 100 === 0)
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

export function layoffText(n: { employer: string; employees: number | null; county: string | null; state: string | null; noticeDate: Date | null }, match: NonNullable<ReturnType<typeof noticeMatch>>): { title: string; body: string } {
  const where = [n.county ? `${n.county.replace(/\s+county$/i, '')} County` : null, n.state].filter(Boolean).join(', ')
  const jobs = n.employees ? `${plural(n.employees, 'job')} cut` : 'Job cuts'
  const why = match.via === 'region' ? 'In your region.' : `In ${match.name}, a market you track.`
  const when = n.noticeDate ? ` Filed ${n.noticeDate.toISOString().slice(0, 10)}.` : ''
  return { title: `${n.employer}: ${jobs}${where ? ` in ${where}` : ''}`, body: `${why}${when} Plan the rapid response and reach the people affected.` }
}

export function campaignText(kind: 'visit' | 'signup', label: string, n: number): { title: string; body: string } {
  if (kind === 'visit') {
    return n === 1
      ? { title: `First visit on “${label}”`, body: 'Your campaign link is working: someone opened it.' }
      : { title: `“${label}” reached ${plural(n, 'visit')}`, body: 'Visits counted on your campaign link (crawlers and link previews are not counted).' }
  }
  return n === 1
    ? { title: `First sign-up from “${label}”`, body: 'Someone joined through your campaign link.' }
    : { title: `“${label}” reached ${plural(n, 'sign-up')}`, body: 'People who joined through your campaign link.' }
}

/** The day-over-day change in the region's open jobs, or null when it is too small to mention (under 1% and under 25 jobs). */
export function jobsCountText(now: number, previous: number | null, place: string): { title: string; body: string } | null {
  if (previous === null) return { title: `${plural(now, 'open job')} in ${place}`, body: 'On the job board today, from employers’ own career sites. We will tell you how it moves each day.' }
  const d = now - previous
  if (Math.abs(d) < 25 && Math.abs(d) < previous * 0.01) return null
  const pct = previous > 0 ? Math.round((Math.abs(d) / previous) * 1000) / 10 : null
  return {
    title: `${plural(now, 'open job')} in ${place}, ${d >= 0 ? 'up' : 'down'} ${Math.abs(d).toLocaleString('en-US')} since yesterday`,
    body: `${d >= 0 ? 'More' : 'Fewer'} live postings than yesterday${pct !== null ? ` (${pct}%)` : ''}, from employers’ own career sites.`,
  }
}

/** The county keys of a region area set, for summing per-county counts. */
export function regionCountyKeys(areas: RegionArea[]): { state: string; county: string }[] {
  return areas.flatMap((a) => a.counties.map((c) => ({ state: a.state.toUpperCase(), county: countyKey(c) })))
}

/** Sums county job counts (by FIPS) over a region's counties, through the Census county list. Whole-state areas are skipped. */
export function regionJobCount(areas: RegionArea[], byFips: Map<string, number>, countyNames: Record<string, string>): number | null {
  const want = new Set(regionCountyKeys(areas).map((k) => `${k.state}|${k.county}`))
  if (!want.size) return null
  let total = 0
  for (const [fips, name] of Object.entries(countyNames)) if (want.has(name)) total += byFips.get(fips) ?? 0
  return total
}
