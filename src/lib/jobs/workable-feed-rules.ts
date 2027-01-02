// The Workable feed's pure half (no database, no network). The job is src/lib/jobs/workable-feed.ts.
import { htmlToText } from '@/lib/jobs/gov-feed-core'
import { dateOf, employmentOf, posting, stateIn, type BoardJob } from '@/lib/jobs/board-discovery-rules'

export const WORKABLE_SEARCH = 'https://jobs.workable.com/api/v1/jobs?location=United%20States'
export const WORKABLE_VIEW_PREFIX = 'https://jobs.workable.com/view/'
/**
 * Workable answers 429 for about a day (Retry-After 85,532 s, 2026-12-21) after ~390 pages read back to back. One page every
 * WORKABLE_GAP_MS and at most WORKABLE_PAGES_PER_RUN a run: ~1,600 jobs a run, a full pass of the ~73k US jobs in about two days.
 */
export const WORKABLE_GAP_MS = 3000
export const WORKABLE_PAGES_PER_RUN = 75

type WorkableJob = {
  id?: string; title?: string; url?: string; state?: string; description?: string; requirementsSection?: string; benefitsSection?: string
  employmentType?: string; created?: string; workplace?: string
  location?: { city?: string; subregion?: string; countryName?: string } | null
  company?: { title?: string } | null
}

/** One page of Workable's US job search, as board jobs (published US jobs with a title, an employer and an address). */
export function workableJobs(data: { jobs?: WorkableJob[] } | null): BoardJob[] {
  return (data?.jobs ?? []).flatMap((j) => {
    if (!j.url?.startsWith(WORKABLE_VIEW_PREFIX) || !j.title || !j.company?.title || (j.state && j.state !== 'published')) return []
    if (j.location?.countryName && j.location.countryName !== 'United States') return []
    const place = [j.location?.city, j.location?.subregion].filter(Boolean).join(', ')
    const location = place ? `${place}, United States` : j.workplace === 'remote' ? 'Remote, United States' : 'United States'
    const id = workableViewId(j.url)
    if (!id) return []
    return [{
      id,
      url: j.url,
      urls: [j.url],
      posting: posting({
        title: j.title,
        employer: j.company.title,
        location,
        state: stateIn(place),
        city: j.location?.city?.trim() || null,
        description: [j.description, j.requirementsSection, j.benefitsSection].map((h) => htmlToText(h ?? '')).filter(Boolean).join('\n\n'),
        postedAt: dateOf(j.created),
        employmentType: employmentOf(j.employmentType),
      }),
    }]
  })
}

/** The job's id in a jobs.workable.com/view/<id>/<slug> address: the same job under a renamed slug is the same job. */
export function workableViewId(url: string): string | null {
  return /^https:\/\/jobs\.workable\.com\/view\/([A-Za-z0-9]+)/.exec(url)?.[1] ?? null
}

/** Where the last run stopped, from its recorded answer (CronRun.detail, the start of its JSON): the next page and any block. */
export function workableResume(detail: string | null | undefined): { pageToken: string | null; blockedUntil: Date | null } {
  const token = /"nextPageToken":"([A-Za-z0-9+/=_-]+)"/.exec(detail ?? '')?.[1] ?? null
  const until = /"blockedUntil":"([^"]+)"/.exec(detail ?? '')?.[1]
  const d = until ? new Date(until) : null
  return { pageToken: token, blockedUntil: d && !Number.isNaN(d.getTime()) ? d : null }
}

/** When a 429 lets the feed read again: its Retry-After (seconds), at most two days, else an hour. */
export function workableBlockedUntil(retryAfter: string | null, now: Date): Date {
  const s = Number(retryAfter)
  const wait = Number.isFinite(s) && s > 0 ? Math.min(s, 2 * 86_400) : 3600
  return new Date(now.getTime() + wait * 1000)
}

/** The longest a run waits for a block to end rather than skip the run. */
export const WORKABLE_MAX_WAIT_MS = 120_000

/**
 * What a run does about the last 429: 0 (read now), the milliseconds to wait first, or null (skip the run). Workable's block after a
 * run's pages ends about an hour later, some 30 seconds after the next hourly run starts, so every other run was skipped
 * (2026-12-23 to 2027-01-02: 120 pages a day, a full pass of ~73k jobs in about 30 days, as long as a held row stays open).
 */
export function workableWait(blockedUntil: Date | null, now: Date): number | null {
  if (!blockedUntil || blockedUntil <= now) return 0
  const wait = blockedUntil.getTime() - now.getTime()
  return wait <= WORKABLE_MAX_WAIT_MS ? wait + 2_000 : null
}
