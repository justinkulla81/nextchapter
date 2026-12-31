'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { posthog } from '@/lib/posthog/client'
import { InlineLoadingState } from '@/components/ui/spinner'
import { Button } from '@/components/ui/button'

const POLL_MS = 5_000
const MAX_POLLS = 18 // 90 s; building a list on a cold server takes 14-25 s

/**
 * Shown over a saved job list (src/lib/jobs/saved-job-list.ts) while a new one is built. The list never changes under the member:
 * when the new one has jobs this one doesn't, a button offers it. It takes the place of the full-page loading message.
 */
export function SavedListNotice({ savedAt, ids, first = false }: { savedAt: string; ids: string[]; /** Over a first, quick list (board-quick.ts): the new one adds to it, it is not newer. */ first?: boolean }) {
  const router = useRouter()
  const [state, setState] = useState<'checking' | 'done' | number>('checking')
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    let stopped = false
    let polls = 0
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      polls++
      try {
        const res = await fetch('/api/job-list/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ since: savedAt, ids }),
        })
        const answer = res.ok ? ((await res.json()) as { ready: boolean; added?: number }) : null
        if (stopped) return
        if (answer?.ready) return setState(answer.added ? answer.added : 'done')
      } catch {
        // The next poll tries again.
      }
      if (stopped) return
      if (polls >= MAX_POLLS) return setState('done')
      timer = setTimeout(poll, POLL_MS)
    }
    timer = setTimeout(poll, POLL_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
    // One watch per saved list: `ids` is a new array on every render of the same list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedAt])

  if (state === 'done') return null
  if (state === 'checking') return <InlineLoadingState label={first ? 'These are your best matches so far. Checking every job for more…' : 'Checking for new jobs…'} className="text-xs" />
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
      <span>
        {state} {first ? 'more' : 'new'} job{state === 1 ? '' : 's'} for you.
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => {
          posthog.capture('saved_job_list_updated', { savedAt, added: state, first })
          startTransition(() => router.refresh())
        }}
      >
        {pending ? 'Updating…' : first ? 'Show more jobs' : 'Show new jobs'}
      </Button>
    </div>
  )
}
