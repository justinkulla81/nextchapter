'use client'

import { useEffect } from 'react'
import { BOARD_VISIT_BOT, boardVisitSource } from '@/lib/regions/board-visits'

/**
 * Counts one visit to a region board, on the first board page a browser opens in a session (sessionStorage; no cookie), for the
 * owner's Monthly activity: the region and where the visit came from (a campaign tag, else the referring site's bucket), nothing
 * about the person. Skips crawlers and automated browsers. Renders nothing; never breaks the page.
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
  return null
}
