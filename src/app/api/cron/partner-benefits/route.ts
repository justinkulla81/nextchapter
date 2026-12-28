import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runPartnerBenefits } from '@/lib/regions/partner-benefits-server'
import { checkGrowthPaths } from '@/lib/regions/growth-path-server'

// Daily (in bundle-market-data, after industry-layoffs): the region partners' benefits (src/lib/regions/partner-benefits.ts). Rebuilds
// the 'partner-benefits' figure the public layoff and comparison pages read, and once a month stores each partner's jobs report and
// posts it to the partner's feed. Rerun-safe: an edition already stored is skipped and the feed item is deduped. ~0.1 MB of fresh
// reads a run for one partner (the figures are listed at the top of partner-benefits-server.ts). Then the growth path check
// (src/lib/regions/growth-path-server.ts): one small aggregate per chamber and economic development organization, rerun-safe.
export const maxDuration = 300

export const GET = withCronRun('partner-benefits', async () => {
  const result = await runPartnerBenefits()
  const growthPath = await checkGrowthPaths().catch((e) => ({ error: String(e) }))
  return NextResponse.json({ ok: true, ...result, growthPath })
}, { recordResult: true })
