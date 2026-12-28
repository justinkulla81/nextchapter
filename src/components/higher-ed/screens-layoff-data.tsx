// Admin › Layoff data feed (Workforce Hub › Layoff data feed for a workforce organization): the organization's WARN notices
// for its own region as a CSV or JSON download, and webhooks that POST each new notice to its own systems.

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { orgRegion } from '@/lib/warn/region-export'
import { describeRegion, type RegionArea } from '@/lib/warn/region-export-rules'
import { listWebhooks, type WebhookView } from '@/lib/warn/webhooks'
import { displayUrl, MAX_SUBSCRIPTIONS_PER_ORG } from '@/lib/warn/webhook-rules'
import { WarnExportForm } from '@/components/warn/WarnExportForm'
import { WarnWebhooksPanel, type WebhookRow } from '@/components/warn/WarnWebhooksPanel'
import { createWarnWebhookAction, deleteWarnWebhookAction, setWarnWebhookActiveAction, testWarnWebhookAction } from '@/app/i/[slug]/(portal)/warn-webhook-actions'

type Props = { ctx: WorkspaceContext; base: string; searchParams: Record<string, string | undefined> }

/** The form's default fields for a region: "KY, IN" and "KY:jefferson, IN:clark" (just "jefferson" for one state). */
function regionDefaults(areas: RegionArea[]): { states: string; counties: string } {
  const single = areas.length === 1
  return {
    states: areas.map((a) => a.state).join(', '),
    counties: areas.flatMap((a) => a.counties.map((c) => (single ? c : `${a.state}:${c}`))).join(', '),
  }
}

export async function AdminLayoffData({ ctx }: Props) {
  const slug = ctx.institution.slug
  if (ctx.units?.length) return <p className="text-sm text-muted-foreground">Layoff data is set up for the whole organization. Ask your organization admin.</p>
  const region = await orgRegion(ctx.institution.id)
  const defaults = regionDefaults(region)
  const hint = region.length ? `Your region: ${describeRegion(region)}. You can narrow it, not widen it.` : 'Your organization has no region set yet, so type the states you serve. Ask NextChapter to set your region.'

  let webhooks: WebhookView[] | null = null
  try {
    webhooks = await listWebhooks(ctx.institution.id)
  } catch {
    webhooks = null
  }
  const rows: WebhookRow[] = (webhooks ?? []).map((w) => ({
    id: w.id,
    url: displayUrl(w.url),
    region: describeRegion(w.areas),
    events: w.events,
    active: w.active,
    createdAt: w.createdAt.toISOString(),
    deliveries: w.deliveries.map((d) => ({ ...d, createdAt: d.createdAt.toISOString(), nextAttemptAt: d.nextAttemptAt?.toISOString() ?? null })),
  }))

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Download layoff notices</h2>
          <p className="text-sm text-muted-foreground">
            WARN notices filed with the state for employers in your region: employer, location, dates, workers affected, industry and the state&apos;s record.
          </p>
        </div>
        <WarnExportForm endpoint={`/i/${slug}/export/warn-notices`} defaultStates={defaults.states} defaultCounties={defaults.counties} hint={region.length ? `Your region: ${describeRegion(region)}.` : undefined} />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Webhooks</h2>
          <p className="text-sm text-muted-foreground">
            Send each new layoff notice in your region, and if you pick them your sign-ups, introduction requests and confirmed moves, to your own system (a CRM, a case-management tool, Zapier or Make) as a signed JSON POST, within the hour. No names or emails are sent.
          </p>
        </div>
        {webhooks === null ? (
          <p role="alert" className="text-sm text-destructive">Your webhooks could not be loaded right now. Reload the page in a minute.</p>
        ) : (
          <WarnWebhooksPanel
            webhooks={rows}
            canEdit={!ctx.readOnly}
            defaultStates={defaults.states}
            defaultCounties={defaults.counties}
            regionHint={hint}
            max={MAX_SUBSCRIPTIONS_PER_ORG}
            actions={{
              create: createWarnWebhookAction.bind(null, slug),
              test: testWarnWebhookAction.bind(null, slug),
              setActive: setWarnWebhookActiveAction.bind(null, slug),
              remove: deleteWarnWebhookAction.bind(null, slug),
            }}
          />
        )}
      </section>
    </div>
  )
}
