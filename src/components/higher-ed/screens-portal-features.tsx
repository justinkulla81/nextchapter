// Settings › Features (owner, 2026-12-22): the workforce portal's feature switches, each with what it adds and where, then the
// cards people see on their own home page (Admin › Services before). A switched-off feature's pages are hidden from the
// navigation and listed here, so nothing is lost: the code and the data stay.

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { PORTAL_FEATURES, PORTAL_FEATURE_KEYS, defaultPortalFeatureOn, portalFeaturesOf } from '@/lib/workforce/portal-features'
import { ORG_TYPE_LABELS } from '@/lib/higher-ed/workspaces'
import { PortalFeatureSwitch } from './PortalFeatureSwitch'

type Props = { ctx: WorkspaceContext; searchParams: object; base: string }

export async function PortalFeatureSwitches({ ctx }: Props) {
  const row = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const on = portalFeaturesOf(row?.enabledFeatures, ctx.institution.orgType)
  const disabledWhy = ctx.institution.isDemo || ctx.readOnly
    ? 'This demo is read-only.'
    : !ctx.tokens.has('INSTITUTION_ADMIN')
      ? 'Only an administrator can switch features.'
      : null
  const typeLabel = ctx.institution.orgType ? ORG_TYPE_LABELS[ctx.institution.orgType].toLowerCase() : 'organization'
  return (
    <section aria-labelledby="features-h" className="space-y-3">
      <h2 id="features-h" className="text-base font-semibold">
        Parts of NextChapter you use
      </h2>
      <p className="max-w-3xl text-sm text-muted-foreground">
        Each switch adds pages to the navigation. Off hides them; nothing is deleted, and switching back on brings them back as they were. The defaults are what a {typeLabel} usually uses.
      </p>
      {disabledWhy && (
        <p className="text-xs text-muted-foreground">
          {disabledWhy} {ctx.institution.isDemo ? 'In your real account an administrator turns these on and off here.' : 'Ask the director on your account to change one.'}
        </p>
      )}
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {PORTAL_FEATURE_KEYS.map((k) => (
          <li key={k} className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="min-w-0 flex-1 basis-72 space-y-0.5">
              <p className="text-sm font-medium">
                {PORTAL_FEATURES[k].label}
                <span className="ml-2 text-xs font-normal text-muted-foreground">{on[k] ? 'On' : 'Off'}{on[k] === defaultPortalFeatureOn(ctx.institution.orgType, k) ? ' (default)' : ''}</span>
              </p>
              <p className="text-sm text-muted-foreground">{PORTAL_FEATURES[k].line}</p>
            </div>
            <PortalFeatureSwitch slug={ctx.institution.slug} institutionId={ctx.institution.id} feature={k} label={PORTAL_FEATURES[k].label} on={on[k]} disabledWhy={disabledWhy} />
          </li>
        ))}
      </ul>
    </section>
  )
}
