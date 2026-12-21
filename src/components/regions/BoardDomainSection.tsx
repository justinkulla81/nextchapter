import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { cancelBoardDomain, recheckBoardDomain, requestBoardDomain } from '@/app/i/[slug]/(portal)/board-domain-actions'
import { readBoardDomain, showCredit } from '@/lib/regions/board-domain'
import { regionForOrg } from '@/lib/regions/region-org'
import { regionBoardPath } from '@/lib/regions/regions'
import { BoardDomainCard } from './BoardDomainCard'

/** Admin › Branding: the board-address card, for an organization that has a region board (nothing otherwise). */
export function BoardDomainSection({ ctx, enabledFeatures }: { ctx: WorkspaceContext; enabledFeatures: unknown }) {
  const region = regionForOrg(enabledFeatures)
  if (!region) return null
  const slug = ctx.institution.slug
  return (
    <BoardDomainCard
      institutionId={ctx.institution.id}
      domain={readBoardDomain(enabledFeatures)}
      regionName={region.name}
      boardUrl={`https://launchyournextchapter.com${regionBoardPath(region.slug)}`}
      credit={showCredit(ctx.institution.plan)}
      canEdit={ctx.tokens.has('INSTITUTION_ADMIN') && !ctx.readOnly && !ctx.units?.length}
      save={requestBoardDomain.bind(null, slug)}
      cancel={cancelBoardDomain.bind(null, slug)}
      recheck={recheckBoardDomain.bind(null, slug)}
    />
  )
}
