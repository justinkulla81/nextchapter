import type { Metadata } from 'next'
import { LouisvilleTalentDemo } from '@/components/demo/louisville/LouisvilleTalentDemo'
import { loadDemoSnapshot } from '@/lib/demo/louisville-talent-data'
import { isMarketKey, type MarketKey } from '@/lib/demo/louisville-talent'

// A prospect demo for One Louisville (owner, 2026-12): public, no login, not for search engines. It reads one stored snapshot
// (BoardFigure 'demo-louisville-talent', built twice a day by /api/cron/board-figures-roles), so a visit costs a primary-key
// read held in the cache, never a scan. Only before the cron's first run does a visit build it (about a minute), hence maxDuration.
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export const metadata: Metadata = {
  title: 'Recruiting professionals to Louisville: a three-market demo',
  description: 'Prepared for One Louisville: Louisville against Dallas, Nashville and Chicago, the laid-off professionals to recruit, and a tracked ad landing page.',
  robots: { index: false, follow: false },
}

type Query = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function LouisvilleTalentDemoPage({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams
  const market = one(q.market) ?? one(q.utm_source)
  const arrivedFrom: MarketKey | null = isMarketKey(market) ? market : null
  let snapshot
  try {
    snapshot = await loadDemoSnapshot()
  } catch (e) {
    console.error('louisville demo snapshot failed', e)
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <h1 className="text-2xl font-semibold">The demo&apos;s figures are being rebuilt</h1>
        <p className="mt-3 text-muted-foreground">We could not load the latest figures just now. Reload the page in a minute; nothing you need to do.</p>
      </main>
    )
  }
  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <LouisvilleTalentDemo snapshot={snapshot} initialMarket={arrivedFrom ?? 'dallas'} arrivedFrom={arrivedFrom} />
    </main>
  )
}
