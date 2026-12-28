import { notFound, redirect } from 'next/navigation'
import { openDemo } from '@/lib/higher-ed/open-demo'
import { getInstitutionAccess } from '@/lib/higher-ed/access'
import { getWorkspace, isWorkforceSection, lockedWorkspacesFor, orgBasePath, orgKindOf, tabsFor, tabVisible, TIER_LABELS, workspaceFeaturesOf, type WorkspaceKey } from '@/lib/higher-ed/workspaces'
import { prisma } from '@/lib/prisma'
import { ViewAsForm } from '@/components/higher-ed/ViewAsForm'

// /i/[slug]: straight to the first workspace this person holds (spec §4).
// With none, say so plainly; an nc_admin on a real tenant gets View-as.
export default async function InstitutionRootPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ denied?: string }>
}) {
  const { slug } = await params
  const { denied } = await searchParams
  const access = await getInstitutionAccess(slug)
  // A demo that opens without a login takes a signed-out visitor through its public entry (owner rule 2026-11-18).
  if (access === 'signed-out') redirect((await openDemo(slug)) ? `/i/${slug}/guest` : `/i/login?next=${encodeURIComponent(`/i/${slug}`)}`)
  if (!access) notFound()

  // A workforce organization lands on the first place staff work (the Workforce Hub); the participant and company previews are not where it starts.
  const PREVIEW_ONLY = ['candidate', 'employer', 'execed', 'workforce']
  // Its staff land on Home, the first of its 9 sections (owner, 2026-12-22); someone who opens only part of it lands on the first
  // section with a page for them. A hub is never a landing place: its addresses redirect into the sections.
  const kind = orgKindOf(access.institution.orgType)
  const vis = { tokens: access.tokens, workspaces: access.workspaces, kind, orgType: access.institution.orgType, isDemo: access.institution.isDemo, inUnit: !!access.units?.length }
  const workforceFirst = kind === 'workforce'
    ? access.workspaces.find((w) => isWorkforceSection(w) && tabsFor(access.tokens, w as WorkspaceKey, undefined, kind).some((t) => tabVisible(t, vis))) ??
      (access.workspaces.includes('hub') ? access.workspaces.find((w) => !PREVIEW_ONLY.includes(w)) : undefined)
    : undefined
  const first = workforceFirst ?? access.workspaces[0]
  const deniedLabel = denied ? (getWorkspace(denied)?.label ?? denied) : null
  if (first && !denied) redirect(`${orgBasePath(slug, access.institution.orgType)}/${getWorkspace(first)!.homePath}`)
  // A staff role whose workspaces the college's license doesn't include.
  const inst = first ? null : await prisma.institution.findUnique({ where: { id: access.institution.id }, select: { tier: true, enabledFeatures: true } })
  const locked = inst ? lockedWorkspacesFor(access.ownTokens, inst.tier, workspaceFeaturesOf(inst.enabledFeatures), orgKindOf(access.institution.orgType)) : []

  return (
    <div className="mx-auto max-w-xl space-y-4 py-8">
      {deniedLabel ? (
        <>
          <h1 className="text-xl font-semibold">You don&apos;t have access to {deniedLabel}</h1>
          <p className="text-sm text-muted-foreground">
            {first
              ? 'Use the workspaces on the left. An institution admin can give you this role from Admin › Staff.'
              : `Ask an administrator at ${access.institution.name} to give you a role.`}
          </p>
        </>
      ) : locked.length ? (
        <>
          <h1 className="text-xl font-semibold">{locked.map((w) => w.label).join(' and ')} isn&apos;t in {access.institution.name}&apos;s license yet</h1>
          <p className="text-sm text-muted-foreground">
            Your invite worked. {locked[0].label} comes with the {TIER_LABELS[locked[0].minTier!]} license; once {access.institution.name} upgrades, it opens here
            automatically. Your college admin can ask NextChapter at support@launchyournextchapter.com.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold">No workspace at {access.institution.name} yet</h1>
          <p className="text-sm text-muted-foreground">
            {access.via === 'candidate'
              ? `You're signed in to the job-seeker site as ${access.email}, and that login only opens a member's own page here.`
              : `You're signed in as ${access.email}, which doesn't hold a staff role, a membership or an approved employer seat here.`}{' '}
            If you were invited, open the invite link from your email. Otherwise ask an administrator at {access.institution.name}.
          </p>
          {access.via === 'candidate' && (
            <a href={`/i/login?next=${encodeURIComponent(`/i/${slug}`)}`} className="inline-block text-sm font-medium text-primary hover:underline">
              Staff, member companies and NextChapter: sign in to the organization portal
            </a>
          )}
        </>
      )}
      {access.isNcAdmin && !access.institution.isDemo && access.mode !== 'view-as' && <ViewAsForm slug={slug} institutionName={access.institution.name} />}
    </div>
  )
}
