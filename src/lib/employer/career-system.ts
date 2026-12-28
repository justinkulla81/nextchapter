// Reading a member company's careers link into the job system behind it (free on every plan, pro-tools-server.ts). Pure, but server side:
// it reuses board discovery's key readers (common-crawl-index.ts), so a board we already know is the same DiscoveredBoard row.

import { parseBoardLink, type FeedProvider } from '@/lib/workforce/job-feeds'
import { DISCOVERY } from '@/lib/jobs/common-crawl-index'
import { JOB_SOURCE_UNREADABLE } from './job-source-copy'

// ── The company's job system ────────────────────────────────────────────────

export type JobSystem = 'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters' | 'workday' | 'other'

export const JOB_SYSTEM_LABEL: Record<JobSystem, string> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  smartrecruiters: 'SmartRecruiters',
  workday: 'Workday',
  other: 'Your own careers site',
}

export type CareerSystem =
  /** Greenhouse, Lever, Ashby: the organization's connected-board feed brings the jobs in now (waiting for review). */
  | { kind: 'feed'; system: JobSystem; provider: FeedProvider; token: string; boardId: string; url: string }
  /** SmartRecruiters, Workday: the national board reader picks the board up on its next pass. */
  | { kind: 'board'; system: JobSystem; key: string; boardId: string; url: string }

/**
 * A pasted careers link into the job system behind it. Greenhouse, Lever and Ashby use the connected-board reader
 * (parseBoardLink); every board system's id is the DiscoveredBoard id board discovery writes ("<system>:<key>", the key from
 * DISCOVERY in common-crawl-index.ts), so a board we already know is the same row. Any other link is refused with "Post your jobs
 * directly here" (owner, 2026-12-21: only the systems we read automatically; no hand-read careers sites).
 */
export function careerSystemOf(input: string): CareerSystem | { error: string } {
  const raw = input.trim()
  if (!raw) return { error: 'Paste the link to your careers page or job board.' }
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return { error: 'That does not look like a link. Paste the address of your careers page.' }
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { error: 'Paste a web address that starts with https://.' }
  const host = u.hostname.toLowerCase().replace(/^www\./, '')
  if (!host.includes('.')) return { error: 'That does not look like a link. Paste the address of your careers page.' }
  const url = `https://${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '')}`

  const feed = parseBoardLink(raw)
  if (!('error' in feed)) {
    const system = feed.provider === 'GREENHOUSE' ? 'greenhouse' : feed.provider === 'LEVER' ? 'lever' : 'ashby'
    const key = DISCOVERY[system].key(url) ?? feed.token
    return { kind: 'feed', system, provider: feed.provider, token: feed.token, boardId: `${system}:${key}`, url }
  }
  if (host === 'jobs.smartrecruiters.com' || host === 'careers.smartrecruiters.com') {
    const key = DISCOVERY.smartrecruiters.key(url)
    if (!key) return { error: 'The link needs your company’s name on SmartRecruiters, such as jobs.smartrecruiters.com/Acme.' }
    return { kind: 'board', system: 'smartrecruiters', key, boardId: `smartrecruiters:${key}`, url }
  }
  if (host.endsWith('.myworkdayjobs.com')) {
    const key = DISCOVERY.workday.key(url)
    if (!key) return { error: 'The link needs your Workday careers site, such as acme.wd5.myworkdayjobs.com/External.' }
    return { kind: 'board', system: 'workday', key, boardId: `workday:${key}`, url }
  }
  return { error: JOB_SOURCE_UNREADABLE }
}

/** What the company sees for its job system, from the DiscoveredBoard status (null: no board row, or a hand-read site). */
export function jobSystemStatus(system: JobSystem | null, boardStatus: string | null, feedError: string | null, lastSeen: number | null): string {
  if (!system) return 'Not connected'
  if (feedError) return feedError
  // A careers site saved before 2026-12-21, when other sites were read by hand: no longer read.
  if (system === 'other') return JOB_SOURCE_UNREADABLE
  if (lastSeen != null) return `${lastSeen} job${lastSeen === 1 ? '' : 's'} near you at the last daily read`
  if (boardStatus === 'live' || boardStatus === 'known') return 'Connected. Read daily.'
  if (boardStatus === 'empty') return 'Connected, but the board had no open jobs at the last read.'
  if (boardStatus === 'dead') return 'We couldn’t read that board at the last try. Check the link.'
  return 'Connected. The first read is in the next daily pass.'
}
