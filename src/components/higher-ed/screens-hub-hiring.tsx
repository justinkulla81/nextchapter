import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { HiringTrendsPanel } from '@/components/regions/HiringTrendsPanel'
import { loadRegionHistory } from '@/lib/regions/hiring-history-server'
import { regionForOrg } from '@/lib/regions/region-org'
import { regionBoardPath } from '@/lib/regions/regions'

type Props = { ctx: WorkspaceContext; base: string }

// Talent Hub › Market › Hiring trends: the region board's monthly hiring history (src/lib/regions/hiring-history-server.ts).
export async function HubHiringTrends({ ctx }: Props) {
  const inst = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const region = regionForOrg(inst?.enabledFeatures)
  if (!region) {
    return <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">Hiring trends follow your region board. Ask NextChapter to set up a board for your region.</p>
  }
  const loaded = await loadRegionHistory(region.slug)
  if (loaded === null) {
    return <p className="rounded-lg border border-border p-6 text-sm">The hiring history could not be loaded just now. Reload the page in a minute.</p>
  }
  return <HiringTrendsPanel institutionId={ctx.institution.id} region={region} history={loaded.history} updatedAt={loaded.updatedAt} boardHref={regionBoardPath(region.slug)} />
}
