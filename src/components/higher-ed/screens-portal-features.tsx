// Settings › Features (owner, 2026-12-22): the workforce portal's feature switches, each with what it adds and where, then the
// cards people see on their own home page (Admin › Services before). A switched-off feature's pages are hidden from the
// navigation and listed here, so nothing is lost: the code and the data stay.

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { PORTAL_FEATURES, PORTAL_FEATURE_KEYS, defaultPortalFeatureOn, portalFeaturesOf } from '@/lib/workforce/portal-features'
import { ORG_TYPE_LABELS, getWorkspace, regionSectionLabel } from '@/lib/higher-ed/workspaces'
import { readProfile } from '@/lib/higher-ed/profile'
import { SIMPLE_VIEW_PROTECTED, simpleViewHides, simpleViewOn } from '@/lib/workforce/simple-view'
import { loadSimpleViewSignals } from '@/lib/workforce/simple-view-data'
import { PortalFeatureSwitch } from './PortalFeatureSwitch'

type Props = { ctx: WorkspaceContext; searchParams: object; base: string }

export async function PortalFeatureSwitches({ ctx }: Props) {
  const row = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true, profile: true } })
  const on = portalFeaturesOf(row?.enabledFeatures, ctx.institution.orgType)
  // Simple view: the pages it takes out of the menu for this organization right now, each with why (simple-view.ts).
  const simpleOn = simpleViewOn(row?.enabledFeatures)
  const signals = await loadSimpleViewSignals(ctx.institution.id, row?.enabledFeatures ?? null, ctx.institution.orgType)
  const hidden = (['employers', 'partners', 'market', 'region'] as const).flatMap((section) => {
    const w = getWorkspace(section)
    const name = section === 'region' ? regionSectionLabel(readProfile(row?.profile).region?.name) : w?.label ?? section
    return (w?.tabs ?? []).filter((t) => !t.feature || on[t.feature]).flatMap((t) => {
      const why = simpleViewHides(section, t.key, signals, on)
      return why ? [{ key: `${section}:${t.key}`, page: `${name} › ${t.label}`, why }] : []
    })
  })
  const keep = SIMPLE_VIEW_PROTECTED.map((k) => getWorkspace(k)?.label ?? k).join(', ')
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
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card p-4">
        <div className="min-w-0 flex-1 basis-72 space-y-1">
          <p className="text-sm font-medium">
            Simple view
            <span className="ml-2 text-xs font-normal text-muted-foreground">{simpleOn ? 'On' : 'Off (default)'}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            Takes pages out of the menu that have nothing of yours on them yet. {keep} always stay. A hidden page still opens from its link, and switching Simple view off brings every page back.
          </p>
          {hidden.length > 0 ? (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">{simpleOn ? 'Hidden now' : 'It would hide'}: {hidden.length} {hidden.length === 1 ? 'page' : 'pages'}</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                {hidden.map((h) => <li key={h.key}><span className="text-foreground">{h.page}</span>: {h.why}</li>)}
              </ul>
            </details>
          ) : (
            <p className="text-sm text-muted-foreground">Every page has something of yours on it, so Simple view hides nothing right now.</p>
          )}
        </div>
        <PortalFeatureSwitch slug={ctx.institution.slug} institutionId={ctx.institution.id} feature="simpleView" label="Simple view" on={simpleOn} disabledWhy={disabledWhy} />
      </div>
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
