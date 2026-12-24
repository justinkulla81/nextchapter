// The jobs a visitor opened from a region board in the last day, kept in the browser (localStorage, no cookie, nothing sent), so
// the Apply button on our job page can count an Apply click for the board's state grant report (BoardApplyBeacon). Client-safe.

const KEY = 'nc_board_jobs'
const DAY = 86_400_000

type Marks = Record<string, { r: string; t: number }>

function read(): Marks {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Marks
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

/** Remembers that `jobId` was opened from `region`'s board (at most 50 jobs, a day each). */
export function markBoardJob(jobId: string, region: string, now = Date.now()) {
  try {
    const kept = Object.entries(read()).filter(([, m]) => now - m.t < DAY).sort((a, b) => b[1].t - a[1].t).slice(0, 49)
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([[jobId, { r: region, t: now }], ...kept])))
  } catch {
    // storage blocked: the Apply click is not counted
  }
}

/** The region whose board opened `jobId` in the last day, or null. */
export function boardOfJob(jobId: string, now = Date.now()): string | null {
  const m = read()[jobId]
  return m && now - m.t < DAY ? m.r : null
}

const SUB_KEY = 'nc_alert_sub'
const SUB_DAYS = 30

/**
 * A region job alert subscriber who came from their alert email: the email's links carry a signed token (`nca`), kept in this
 * browser for 30 days so an Apply click from the board can be tied to them and asked about in their next alert email
 * (src/lib/regions/apply-confirm.ts). Nothing is stored for anyone else.
 */
export function rememberAlertToken(search: string, now = Date.now()) {
  try {
    const t = new URLSearchParams(search).get('nca')
    if (t && /^[A-Za-z0-9_.-]{10,200}$/.test(t)) localStorage.setItem(SUB_KEY, JSON.stringify({ t, at: now }))
  } catch {
    // storage blocked: the click stays anonymous
  }
}

/** The remembered subscriber token, or null. */
export function alertToken(now = Date.now()): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(SUB_KEY) ?? 'null') as { t?: string; at?: number } | null
    return v?.t && typeof v.at === 'number' && now - v.at < SUB_DAYS * DAY ? v.t : null
  } catch {
    return null
  }
}

const withSub = (url: string) => {
  const t = typeof window === 'undefined' ? null : alertToken()
  return t ? `${url}&s=${encodeURIComponent(t)}` : url
}

export const jobEventUrl = (region: string, jobId: string, kind: 'click' | 'apply', direct = false) => {
  const url = `/api/region-board/${encodeURIComponent(region)}/job-event?id=${encodeURIComponent(jobId)}&k=${kind}${direct ? '&x=1' : ''}`
  return kind === 'apply' || direct ? withSub(url) : url
}

/** The posted-job beacon's address (BoardJobBeacon), with the subscriber token on an Apply click. */
export const boardJobEventUrl = (jobId: string, kind: 'view' | 'apply') => {
  const url = `/api/board-jobs/${encodeURIComponent(jobId)}/event?k=${kind}`
  return kind === 'apply' ? withSub(url) : url
}

export function sendJobEvent(url: string) {
  try {
    if (!navigator.sendBeacon?.(url)) void fetch(url, { method: 'POST', keepalive: true }).catch(() => {})
  } catch {
    // counting must never break the page
  }
}
