'use client'

import { useEffect } from 'react'
import { BOARD_VISIT_BOT, boardVisitSource } from '@/lib/regions/board-visits'
import { jobEventUrl, markBoardJob, rememberAlertToken, sendJobEvent } from '@/lib/regions/board-job-marks'

/**
 * Counts one visit to a region board, on the first board page a browser opens in a session (sessionStorage; no cookie), for the
 * owner's Monthly activity: the region and where the visit came from (a campaign tag, else the referring site's bucket), nothing
 * about the person. Skips crawlers and automated browsers. Renders nothing; never breaks the page.
 * It also counts a click on one of the board's jobs (a link inside data-board-job) for the state grant report: a job opened from the
 * board, and, for a job with no page of ours, an Apply click to the employer's site (src/lib/regions/board-job-clicks-server.ts).
 */
export function BoardVisitBeacon({ region, partners }: { region: string; partners: string[] }) {
  useEffect(() => {
    try {
      if (navigator.webdriver || BOARD_VISIT_BOT.test(navigator.userAgent)) return
      const key = `nc_board_visit_${region}`
      try {
        if (sessionStorage.getItem(key)) return
        sessionStorage.setItem(key, '1')
      } catch {
        // storage blocked (a strict iframe): count this page view, the server caps repeats
      }
      const body = JSON.stringify({ source: boardVisitSource({ search: window.location.search, referrer: document.referrer, partners }) })
      void fetch(`/api/region-board/${encodeURIComponent(region)}/visit`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {})
    } catch {
      // counting must never break the page
    }
  }, [region, partners])
  useEffect(() => {
    if (navigator.webdriver || BOARD_VISIT_BOT.test(navigator.userAgent)) return
    rememberAlertToken(window.location.search)
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('[data-board-job]')
      const id = el?.getAttribute('data-board-job')
      if (!id || !(e.target as Element).closest('a')) return
      const direct = el!.getAttribute('data-board-direct') === '1'
      if (!direct) markBoardJob(id, region)
      sendJobEvent(jobEventUrl(region, id, 'click', direct))
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [region])
  return null
}
