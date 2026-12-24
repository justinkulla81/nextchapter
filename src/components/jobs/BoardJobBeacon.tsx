'use client'

import { useEffect } from 'react'
import { boardJobEventUrl, rememberAlertToken } from '@/lib/regions/board-job-marks'

/**
 * On a job posted through an organization's board: counts one view, and one Apply click when a link to the job's apply address
 * is clicked, for the board owner's results (/api/board-jobs/<id>/event). Renders nothing; never breaks the page.
 */
export function BoardJobBeacon({ jobId, applyUrl }: { jobId: string; applyUrl: string }) {
  useEffect(() => {
    const send = (k: 'view' | 'apply') => {
      try {
        const url = boardJobEventUrl(jobId, k)
        if (!navigator.sendBeacon?.(url)) void fetch(url, { method: 'POST', keepalive: true }).catch(() => {})
      } catch {
        // counting must never break the page
      }
    }
    rememberAlertToken(window.location.search)
    send('view')
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a')
      if (a && a.getAttribute('href') === applyUrl) send('apply')
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [jobId, applyUrl])
  return null
}
