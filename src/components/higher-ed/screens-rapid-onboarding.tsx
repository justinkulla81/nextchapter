// The staff page for one rapid response's onboarding (owner brief, 2026-12-21), opened from Talent Hub › Layoff seats or
// Workforce board › Rapid response with ?response=<id>. Reads only that offer's people (rapidProgress: at most MAX_PEOPLE rows,
// held for a few minutes per instance).

import { EmptyState } from '@/components/ui/empty-state'
import { Users } from 'lucide-react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { mainOrigin } from '@/lib/org-hosts'
import { canOnboardRoster } from '@/lib/workforce/rapid-onboarding-shared'
import { rapidProgress, rapidSummary } from '@/lib/workforce/rapid-onboarding'
import { retrainingCounts } from '@/lib/workforce/ai-retraining-data'
import { inviteRapidRoster, previewRapidRoster, remindRapid } from '@/app/i/[slug]/(portal)/rapid-onboarding-actions'
import { RapidOnboardingView } from './RapidOnboarding'

export async function RapidOnboardingScreen({ ctx, id, ws, backHref }: { ctx: WorkspaceContext; id: string; ws: 'hub' | 'workforce'; backHref: string }) {
  const slug = ctx.institution.slug
  const summary = await rapidSummary(ctx.institution.id, id)
  if (!summary) return <EmptyState icon={Users} title="That offer is gone" description="It may have been removed. Go back to the list of layoffs." />
  const [people, retraining] = await Promise.all([rapidProgress(ctx.institution.id, id), retrainingCounts(id, summary.createdAt).catch(() => null)])
  return (
    <RapidOnboardingView
      slug={slug}
      summary={{ id: summary.id, title: summary.title, employer: summary.employer, seats: summary.seats, signedUpCount: summary.signedUpCount, isActive: summary.isActive, signUpUrl: `${mainOrigin()}/i/${slug}/rapid/${summary.id}` }}
      people={people}
      canEdit={canOnboardRoster(ctx.tokens, ctx.readOnly)}
      backHref={backHref}
      retraining={retraining}
      actions={{ check: previewRapidRoster.bind(null, slug, ws, id), invite: inviteRapidRoster.bind(null, slug, ws, id), remind: remindRapid.bind(null, slug, ws, id) }}
    />
  )
}
