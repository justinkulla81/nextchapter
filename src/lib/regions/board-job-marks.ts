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

export const jobEventUrl = (region: string, jobId: string, kind: 'click' | 'apply', direct = false) =>
  `/api/region-board/${encodeURIComponent(region)}/job-event?id=${encodeURIComponent(jobId)}&k=${kind}${direct ? '&x=1' : ''}`

export function sendJobEvent(url: string) {
  try {
    if (!navigator.sendBeacon?.(url)) void fetch(url, { method: 'POST', keepalive: true }).catch(() => {})
  } catch {
    // counting must never break the page
  }
}
