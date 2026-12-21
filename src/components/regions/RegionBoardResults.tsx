'use client'

import { useEffect, useState } from 'react'
import { usePostHog } from '@/lib/posthog/client'
import { boardQuery, type BoardFilter } from '@/lib/regions/region-board'
import type { RegionBoardJob } from '@/lib/regions/region-board-server'
import { RegionBoardList } from './RegionBoardList'

type FitAnswer = { signedIn: false } | { signedIn: true; jobs: RegionBoardJob[]; total: number; pages: number }

/**
 * The board's list. "Best fit for me" is the member's own order, so it cannot come with the page (the CDN keeps one page for
 * everyone): the newest-first list shows at once, and the browser asks the fit route with the member's login for their order.
 * Signed out, the list stays newest first with a sign-in link; if the route fails, it says so and keeps the newest list.
 */
export function RegionBoardResults(props: {
  region: string
  jobs: RegionBoardJob[]
  total: number
  filter: BoardFilter
  pages: number
  basePath: string
  counties: { fips: string; name: string }[]
  fromName: string | null
  /** The fit route's address (on the member app's host when it has one). */
  fitUrl: string
  /** Where a signed-out visitor signs in, coming back to this board. */
  signInUrl: string
}) {
  const { filter, fitUrl, region } = props
  const posthog = usePostHog()
  const query = boardQuery(filter)
  // The fit route's answer for one address; the state shown is worked out from it, so a new address reads as loading at once.
  const [answer, setAnswer] = useState<{ query: string; kind: 'signed_out' | 'failed' | 'done'; fit?: Extract<FitAnswer, { signedIn: true }> } | null>(null)
  const state: 'idle' | 'loading' | 'signed_out' | 'failed' | 'done' = filter.sort !== 'fit' ? 'idle' : answer?.query === query ? answer.kind : 'loading'
  const fit = answer?.query === query ? answer.fit ?? null : null
  useEffect(() => {
    if (filter.sort !== 'fit') return
    let gone = false
    fetch(`${fitUrl}${query}`, { credentials: 'include', cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<FitAnswer>) : Promise.reject(new Error(String(r.status)))))
      .then((a) => {
        if (gone) return
        if (!a.signedIn) {
          setAnswer({ query, kind: 'signed_out' })
          posthog?.capture('region_board_fit_signed_out', { region })
          return
        }
        setAnswer({ query, kind: 'done', fit: a })
      })
      .catch(() => {
        if (!gone) setAnswer({ query, kind: 'failed' })
      })
    return () => {
      gone = true
    }
  }, [filter.sort, fitUrl, query, posthog, region])

  const countyName = (fips: string) => props.counties.find((c) => c.fips === fips)?.name ?? ''
  const shown = state === 'done' && fit ? fit : { jobs: props.jobs, total: props.total, pages: props.pages }
  return (
    <div aria-busy={state === 'loading'} className={state === 'loading' ? 'cursor-wait' : undefined}>
      {state === 'loading' && <p className="mb-3 text-sm text-ink" role="status">Putting the jobs that fit you best first…</p>}
      {state === 'signed_out' && (
        <p className="mb-3 rounded-lg bg-tint-sun px-4 py-3 text-sm text-ink" role="status">
          “Best fit for me” uses your NextChapter profile.{' '}
          <a href={props.signInUrl} className="font-semibold text-navy underline underline-offset-4">Sign in to see your best fits first</a>. Showing the newest jobs for now.
        </p>
      )}
      {state === 'failed' && (
        <p className="mb-3 rounded-lg bg-tint-sun px-4 py-3 text-sm text-ink" role="status">
          We could not rank these for you just now. Showing the newest jobs; reload the page in a minute to try again.
        </p>
      )}
      <div className={state === 'loading' ? 'opacity-60' : undefined}>
        <RegionBoardList
          region={region}
          jobs={shown.jobs}
          total={shown.total}
          filter={filter}
          pages={shown.pages}
          basePath={props.basePath}
          countyName={countyName}
          fromName={props.fromName}
          order={state === 'done' ? 'best fit for you first' : 'newest first'}
        />
      </div>
    </div>
  )
}
