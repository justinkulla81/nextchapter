'use client'

import { useEffect } from 'react'
import posthog from 'posthog-js'
import { boardOfJob, jobEventUrl, rememberAlertToken, sendJobEvent } from '@/lib/regions/board-job-marks'

/**
 * On a job page opened from a region board in the last day (src/lib/regions/board-job-marks.ts): counts an Apply click to the
 * employer's site for the board's state grant report. Jobs posted through a board use BoardJobBeacon instead. Renders nothing.
 */
export function BoardApplyBeacon({ jobId, applyUrl }: { jobId: string; applyUrl: string }) {
  useEffect(() => {
    rememberAlertToken(window.location.search)
    const region = boardOfJob(jobId)
    if (!region) return
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a')
      if (!a || a.getAttribute('href') !== applyUrl) return
      sendJobEvent(jobEventUrl(region, jobId, 'apply'))
      posthog.capture('region_board_apply_clicked', { region, jobId })
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [jobId, applyUrl])
  return null
}
