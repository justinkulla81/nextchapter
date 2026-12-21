import type { Metadata } from 'next'
import { LouisvilleTalentDemo } from '@/components/demo/louisville/LouisvilleTalentDemo'
import { loadDemoSnapshot, metroOptions, readMarketTracks } from '@/lib/demo/louisville-talent-data'
import { parseMarkets, resolveMarket } from '@/lib/demo/louisville-talent'
import { campaignHeadline } from '@/lib/workforce/program-builder-data'
import { loadRegionCoverage } from '@/lib/regions/region-board-server'
import { regionBySlug } from '@/lib/regions/regions'

// A prospect demo for One Louisville (owner, 2026-12): public, no login, not for search engines. It reads stored rows: Louisville's
// snapshot (BoardFigure 'demo-louisville-talent') and one row per tracked market ('metro-track:<cbsa>'), built twice a day by
// /api/cron/board-figures-roles for the three defaults and on first request for any other metro (the picker's server action). A
// visit costs primary-key reads held in the cache, never a scan. Only before the cron's first run does a visit build the snapshot.
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export const metadata: Metadata = {
  title: 'Recruiting professionals to Louisville: a market-tracking demo',
  description: 'Prepared for One Louisville: Louisville against any market you choose to track, the laid-off professionals to recruit, and a tracked ad landing page.',
  robots: { index: false, follow: false },
}

type Query = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function LouisvilleTalentDemoPage({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams
  const metros = await metroOptions()
  const codes = new Set(metros.map((m) => m.cbsa))
  const isMetro = (c: string) => codes.has(c)
  const markets = parseMarkets({ markets: one(q.markets), market: one(q.market) ?? one(q.utm_source) }, isMetro)
  const arrivedFrom = resolveMarket(one(q.market) ?? one(q.utm_source), isMetro)
  let snapshot
  let stored
  let headline: string | null = null
  // The board's coverage line: the Louisville region board's shared snapshot, held an hour (no read of its own on a warm cache).
  const louisville = regionBySlug('louisville-ky')
  const coverage = louisville ? await loadRegionCoverage(louisville).catch(() => null) : null
  try {
    // A program-builder campaign link (?pb=<org slug>&utm_campaign=pb-…) carries the headline its organization wrote.
    ;[snapshot, stored, headline] = await Promise.all([
      loadDemoSnapshot(),
      readMarketTracks(markets),
      campaignHeadline(one(q.pb), one(q.utm_campaign)).catch(() => null),
    ])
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
      <LouisvilleTalentDemo snapshot={snapshot} metros={metros} initialMarkets={markets} initialTracks={stored} arrivedFrom={arrivedFrom} headline={headline} coverage={coverage} />
    </main>
  )
}
