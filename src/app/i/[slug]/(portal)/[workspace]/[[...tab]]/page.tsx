import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Eye } from 'lucide-react'
import { cn } from '@/lib/utils'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { getWorkspace, getWorkspaceByPath, MOVED_TABS, SAME_SCREEN_HOME, labelFor, officeLabel, officeNamesOf, orgBasePath, orgKindOf, tabsFor, tabVisible, sourceChain, sectionHomeOf, isWorkforceSection, regionSectionLabel, type WorkspaceKey } from '@/lib/higher-ed/workspaces'
import { portalFeaturesOf } from '@/lib/workforce/portal-features'
import { NO_SIGNALS, navTabs, simpleViewOn } from '@/lib/workforce/simple-view'
import { loadSimpleViewSignals } from '@/lib/workforce/simple-view-data'
import { loadModules } from '@/components/higher-ed/screens-community'
import { LockedFeature } from '@/components/plans/LockedFeature'
import { PLAN_CONTACT_EMAIL, blockedScreen, trialForLock, trialState } from '@/lib/plans/entitlements'
import { ComingIn } from '@/components/higher-ed/ComingIn'
import { COMING_DESCRIPTIONS, WORKSPACE_SCREENS, type ScreenSearchParams } from '@/components/higher-ed/screens'
import { EmployerSiteFrame, ParticipantSiteFrame } from '@/components/higher-ed/SiteFrames'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { prisma } from '@/lib/prisma'
import { HubBanner } from '@/components/higher-ed/HubBanner'
import { readProfile } from '@/lib/higher-ed/profile'
import { heldFeatureOn } from '@/lib/workforce/held-features'
import { planAllows } from '@/lib/employer/hiring-plans'
import { planOf } from '@/lib/employer/hiring-plan-server'
import { completeItemForTab, completeMode, completeOpen } from '@/lib/regions/plan-items'
import { CompletePreview, CompleteTag } from '@/components/plans/CompleteParts'

// A rapid response roster sends up to 500 invitations from a server action on this page, one email at a time (about a minute).
export const maxDuration = 300

// Every workspace under /i/[slug]/<workspace>/<tab> (spec §4). One route,
// driven by the WORKSPACES config, so a new workspace is config plus a
// screen, not a new route tree. requireWorkspace() runs first, every time.
export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; workspace: string; tab?: string[] }>
  searchParams: Promise<ScreenSearchParams>
}) {
  const { slug, workspace, tab } = await params
  const config = getWorkspaceByPath(workspace)
  if (!config || config.release !== 'V1') notFound()

  const ctx = await requireWorkspace(slug, config.key as WorkspaceKey)
  const kind = orgKindOf(ctx.institution.orgType)
  const qsOf = async () => {
    const qs = new URLSearchParams(Object.entries(await searchParams).flatMap(([k, v]): [string, string][] => (typeof v === 'string' ? [[k, v]] : []))).toString()
    return qs ? `?${qs}` : ''
  }
  // A workforce organization works in 9 sections (owner, 2026-12-22): an old hub address (from an email, a feed item or a doc)
  // opens the page in its section.
  if (kind === 'workforce' && config.legacyFor === 'workforce' && (!tab || tab.length === 1)) {
    const to = sectionHomeOf(config.key as WorkspaceKey, tab?.[0])
    redirect(`${orgBasePath(slug, ctx.institution.orgType)}/${getWorkspace(to.workspace)!.homePath}${to.tab ? `/${to.tab}` : ''}${await qsOf()}`)
  }
  // A page that moved to another section (owner, 2026-11-18): the old address still works. Admin pages moved only for workforce organizations.
  const moved = tab?.length === 1 ? MOVED_TABS[config.key as WorkspaceKey]?.[tab[0]] : undefined
  if (moved && (!moved.orgKind || moved.orgKind === kind)) {
    redirect(`${orgBasePath(slug, ctx.institution.orgType)}/${getWorkspace(moved.workspace)!.homePath}/${moved.tab}${await qsOf()}`)
  }
  // A workforce program's staff open the participant and employer views as previews ("See it as"), drawn in the
  // frame of the real site each person uses (src/components/higher-ed/SiteFrames.tsx).
  const framed = kind === 'workforce' && ctx.workspaces.includes('hub') && (config.key === 'candidate' || config.key === 'employer')
  // The college's own name for this office (Admin › Branding), one small read.
  const instRow = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true, profile: true } })
  const officeNames = officeNamesOf(instRow?.enabledFeatures)
  const hubHero = readProfile(instRow?.profile).hubHeroes?.[config.key]
  const base0 = `${orgBasePath(slug, ctx.institution.orgType)}/${config.homePath}`
  // The applicant tracker is on hold (src/lib/workforce/held-features.ts): a member company on Free does not see the tab unless the
  // organization turned it on; a plan that includes it keeps it. Two small reads, on the employer view only.
  const showApplicants = config.key !== 'employer' || heldFeatureOn(instRow?.enabledFeatures, 'applicantTracker')
    || (await (async () => {
      const c = await memberCompanyFor(ctx).catch(() => null)
      return c ? planAllows((await planOf(c.id, ctx.institution.isDemo).catch(() => null))?.plan ?? 'FREE', 'applicant_tracker') : false
    })())
  // The same rules the rail uses (tabVisible), plus the workforce organization's feature switches (Settings › Features).
  const modules = await loadModules(ctx.institution.id)
  const vis = { tokens: ctx.tokens, workspaces: ctx.workspaces, kind, orgType: ctx.institution.orgType, isDemo: ctx.institution.isDemo, inUnit: !!ctx.units?.length, modules, features: kind === 'workforce' ? portalFeaturesOf(instRow?.enabledFeatures, ctx.institution.orgType) : undefined }
  const tabs = tabsFor(ctx.tokens, config.key, modules, kind).filter((t) => tabVisible(t, vis) && (t.key !== 'groups' || framed) && (t.key !== 'applicants' || showApplicants))
  const activeKey = tab?.[0] ?? tabs[0]?.key
  // A tab hidden here (a duplicate whose screen another open workspace holds, or an edge case hidden on a sales demo)
  // sends its old address to the copy that stays, or to the workspace's home, rather than a 404.
  if (tab?.length === 1 && !tabs.some((t) => t.key === activeKey) && config.tabs.some((t) => t.key === activeKey)) {
    const home = SAME_SCREEN_HOME[`${config.key}:${activeKey}`]
    redirect(home && ctx.workspaces.includes(home.workspace) ? `${orgBasePath(slug, ctx.institution.orgType)}/${getWorkspace(home.workspace)!.homePath}/${home.tab}` : base0)
  }
  const active = tabs.find((t) => t.key === activeKey)
  if (!active || (tab && tab.length > 1)) notFound()

  // A tab that shows another workspace's screen (`from`): its own screen if it has one (a section's part of a hub screen), else the
  // nearest source's. A section tab's screen runs as it does in its hub: that hub's access context and address, so its links,
  // read-only state and server actions are unchanged (its links to other hub pages redirect into the sections).
  const chain = sourceChain(active)
  const screenKey = [`${config.key}:${active.key}`, ...chain.map((c) => `${c.workspace}:${c.tab.key}`)].find((k) => k in WORKSPACE_SCREENS)
  const Screen = screenKey ? WORKSPACE_SCREENS[screenKey] : undefined
  const last = chain[chain.length - 1]
  // The free plan locks reporting, the CRM exchange, the activity log and WIOA reporting.
  const locked = blockedScreen(last ? `${last.workspace}:${last.tab.key}` : `${config.key}:${active.key}`, ctx.institution.plan)
  const src = isWorkforceSection(config.key) && active.from ? active.from : null
  const screenCtx = src ? await requireWorkspace(slug, src.workspace) : ctx
  const base = `${orgBasePath(slug, ctx.institution.orgType)}/${config.homePath}`
  const screenBase = src ? `${orgBasePath(slug, ctx.institution.orgType)}/${getWorkspace(src.workspace)!.homePath}` : base

  // The regional program's Complete parts (src/lib/regions/plan-items.ts): a demo shows them with a quiet "Complete" label; a real
  // economic development organization without Complete sees a short preview of what the page does instead of the page.
  const mode = completeMode({ plan: ctx.institution.plan, isDemo: ctx.institution.isDemo, orgType: ctx.institution.orgType, enabledFeatures: instRow?.enabledFeatures })
  const completeItem = mode === 'na' ? null : completeItemForTab(src?.workspace ?? config.key, src?.tab ?? active.key)
  const planLink = `${orgBasePath(slug, ctx.institution.orgType)}/settings/package`

  const screen = completeItem && !completeOpen(mode) ? (
    <CompletePreview orgId={ctx.institution.id} orgName={ctx.institution.name} item={completeItem.key} label={completeItem.label} line={completeItem.line} email={PLAN_CONTACT_EMAIL} planHref={planLink} />
  ) : locked ? (
    <LockedFeature feature={locked} slug={slug} plan={ctx.institution.plan} trial={trialForLock(ctx.institution)} />
  ) : Screen ? (
    <Screen ctx={screenCtx} searchParams={await searchParams} base={screenBase} />
  ) : (
    <ComingIn step={active.comingIn ?? 'a later step'} what={COMING_DESCRIPTIONS[`${config.key}:${active.key}`] ?? active.label} />
  )
  const groupName = ctx.institution.programBrandName ?? ctx.institution.name
  // The Region section carries the organization's own region name ("Louisville").
  const title = config.key === 'region' ? regionSectionLabel(readProfile(instRow?.profile).region?.name) : officeLabel(config, kind, officeNames)
  const sectionPage = isWorkforceSection(config.key)
  // Simple view (Settings › Features) trims the page rows the same way it trims the rail; the page itself is never refused, and
  // the open page keeps its own pill.
  const simple = kind === 'workforce' && sectionPage && simpleViewOn(instRow?.enabledFeatures)
    ? { on: true, signals: await loadSimpleViewSignals(ctx.institution.id, instRow?.enabledFeatures, ctx.institution.orgType), features: vis.features }
    : { on: false, signals: NO_SIGNALS }
  const navShown = new Set(navTabs(config.key, tabs, simple).map((t) => t.key))
  const navList = tabs.filter((t) => navShown.has(t.key) || t.key === active.key)
  const trial = trialState(ctx.institution.storedPlan ?? ctx.institution.plan, ctx.institution.trialStartedAt, ctx.institution.trialEndsAt)
  const header = (
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {completeItem && mode === 'demo' && <CompleteTag />}
      {trial.state === 'active' && (
        <a
          href={`mailto:${PLAN_CONTACT_EMAIL}?subject=${encodeURIComponent(`Keep the paid plan for ${slug}`)}`}
          className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/15"
        >
          Free trial: {trial.daysLeft} {trial.daysLeft === 1 ? 'day' : 'days'} left. Keep everything
        </a>
      )}
      {ctx.readOnly && (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
          <Eye className="size-3" aria-hidden="true" />
          Read-only
        </span>
      )}
    </div>
  )
  if (framed) {
    const frameTabs = tabs.map((t) => ({ key: t.key, label: labelFor(t, kind) }))
    if (config.key === 'candidate') {
      const member = ctx.memberId ? await prisma.institutionMember.findUnique({ where: { id: ctx.memberId }, select: { firstName: true } }) : null
      return (
        <div className="space-y-6">
          {header}
          <ParticipantSiteFrame base={base} tabs={frameTabs} active={active.key} firstName={member?.firstName ?? null} groupName={groupName} brand={{ name: ctx.institution.name, logoUrl: ctx.institution.logoUrl }}>
            {screen}
          </ParticipantSiteFrame>
        </div>
      )
    }
    const company = await memberCompanyFor(ctx)
    return (
      <div className="space-y-6">
        {header}
        <EmployerSiteFrame base={base} tabs={frameTabs} active={active.key} companyName={company?.name ?? null} groupName={groupName}>
          {screen}
        </EmployerSiteFrame>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {kind === 'workforce' && ['wfhub', 'business', 'education', 'partnerhub'].includes(config.key) && <HubBanner hub={config.key} title={officeLabel(config, kind, officeNames)} hero={hubHero} />}
      {header}
      {/* Every section and sub-section opens with one plain line on what to do there (owner, 2026-12-22). */}
      {sectionPage && (
        <div className="max-w-3xl space-y-1">
          {config.does && <p className="text-sm text-muted-foreground">{config.does}</p>}
          {active.does && (
            <p className="text-base">
              <span className="font-semibold">{labelFor(active, kind)}.</span> {active.does}
            </p>
          )}
        </div>
      )}

      {navList.length > 1 && (() => {
        const groups = [...new Set(navList.map((t) => t.group).filter((g): g is string => !!g))]
        const hrefOf = (t: (typeof tabs)[number]) => (t.key === tabs[0].key ? base : `${base}/${t.key}`)
        const shown = groups.length > 1 && active.group ? navList.filter((t) => t.group === active.group) : navList
        const link = (isActive: boolean) =>
          cn('-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors', isActive ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')
        return (
          // Talent Hub's areas and pages are in the left rail on wide screens (WorkspaceRail); phones keep these rows.
          <div className={cn('space-y-3', (['hub', 'business', 'education', 'wfhub', 'partnerhub'].includes(config.key) || sectionPage) && kind === 'workforce' && 'lg:hidden')}>
            {groups.length > 1 && (
              <nav aria-label={`${officeLabel(config, kind, officeNames)} areas`} className="flex flex-wrap gap-2">
                {groups.map((g) => {
                  const first = navList.find((t) => t.group === g)!
                  const isActive = g === active.group
                  return (
                    <Link
                      key={g}
                      href={hrefOf(first)}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn('rounded-full px-3 py-1.5 text-sm font-medium transition-colors', isActive ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground hover:bg-muted/70')}
                    >
                      {g}
                    </Link>
                  )
                })}
              </nav>
            )}
            {shown.length > 1 && (
              <nav aria-label={`${officeLabel(config, kind, officeNames)} sections`} className="flex flex-wrap gap-x-1 border-b border-border">
                {shown.map((t) => (
                  <Link key={t.key} href={hrefOf(t)} aria-current={t.key === active.key ? 'page' : undefined} className={link(t.key === active.key)}>
                    {labelFor(t, kind)}
                  </Link>
                ))}
              </nav>
            )}
          </div>
        )
      })()}

      {screen}
    </div>
  )
}
