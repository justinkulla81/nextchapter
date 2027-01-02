'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { pollFirstLook } from '@/app/dashboard/coach-actions'
import { InlineLoadingState } from '@/components/ui/spinner'

const POLL_MS = 4000
const POLL_LIMIT = 45

/** Waits for the first read of Gmail and Calendar, then reloads the page with what was found. */
export function FirstReadWait() {
  const router = useRouter()
  const [polls, setPolls] = useState(0)
  useEffect(() => {
    if (polls >= POLL_LIMIT) return
    const t = setTimeout(async () => {
      const r = await pollFirstLook().catch(() => ({ reading: true }))
      if (!r.reading) router.refresh()
      setPolls((n) => n + 1)
    }, POLL_MS)
    return () => clearTimeout(t)
  }, [polls, router])
  return polls < POLL_LIMIT ? (
    <div role="status" className="space-y-2">
      <InlineLoadingState label="Looking through your recent email and calendar…" />
      <p className="text-base text-ink">This usually takes a minute or two. You can leave this page. Everything we find will be on Home.</p>
    </div>
  ) : (
    <p role="status" className="text-base text-ink">It’s taking longer than usual. You can carry on, and everything we find will be on Home.</p>
  )
}
