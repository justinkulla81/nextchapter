// Higher Ed request gate: requireWorkspace(), which every /i/[slug] page,
// route handler and server action calls first (spec §4). Hiding a rail item
// is never the protection; this is. Resolution (./resolve.ts) reruns on
// every request, memoized only within one request by React cache().

import { openDemo } from '@/lib/higher-ed/open-demo'
import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getCurrentUser, getOrgUser, getSessionAal } from '@/lib/supabase/get-current-user'
import { EMPLOYER_ROLE_LABELS, employerCan, isReadOnlyIn, orgBasePath, type EmployerRole, type WorkspaceKey } from './workspaces'
import { DEMO_ALUM_COOKIE } from './demo-alumni-shared'
import { DEMO_START_COOKIE } from './demo-start-shared'
import { DEMO_PREVIEW_COOKIE, resolveDemoGuestAccess, resolveInstitutionAccess, WorkspaceAccessError, type InstitutionAccess } from './resolve'
import { DEMO_GUEST_COOKIE, guestSlugs } from './demo-guest'
import { staffMfaBlocks } from './staff-mfa'

export * from './resolve'

// Request-scoped: the session user, the demo "Preview as" cookie, then
// resolution. Null when signed out or the slug is unknown.
export const getInstitutionAccess = cache(async (slug: string): Promise<InstitutionAccess | null | 'signed-out'> => {
  // Staff, member companies and NextChapter admins sign in to the org
  // portal (its own cookie). Members can come from their candidate session,
  // which only ever opens their own Candidate workspace.
  const orgUser = await getOrgUser()
  const candidateUser = orgUser ? null : await getCurrentUser()
  const user = orgUser ?? candidateUser
  const cookieStore = await cookies()
  const persona = cookieStore.get(DEMO_PREVIEW_COOKIE)?.value ?? null
  const demoAlum = cookieStore.get(DEMO_ALUM_COOKIE)?.value ?? null
  const demoStart = cookieStore.get(DEMO_START_COOKIE)?.value ?? null
  // A prospect's guest pass to a demo they generated.
  const guest = async () => {
    if (!guestSlugs(cookieStore.get(DEMO_GUEST_COOKIE)?.value).includes(slug)) return null
    const g = await resolveDemoGuestAccess({ slug, demoPersona: persona, demoAlum, demoStart })
    return g ? { ...g, via: 'guest' as const } : null
  }
  if (!user) return (await guest()) ?? 'signed-out'
  const access = await resolveInstitutionAccess({
    slug,
    userId: user.id,
    email: user.email ?? null,
    demoPersona: persona,
    demoAlum,
    demoStart,
    memberOnly: !orgUser,
    aal: orgUser ? await getSessionAal('org') : null,
  })
  // Signed in as a candidate who isn't a member here: the guest pass, if any.
  if (access && !orgUser && access.workspaces.length === 0) return (await guest()) ?? { ...access, via: 'candidate' as const }
  return access ? { ...access, via: orgUser ? ('org' as const) : ('candidate' as const) } : null
})

export type WorkspaceContext = InstitutionAccess & {
  workspace: WorkspaceKey
  readOnly: boolean
}

// The gate. Call it first in every /i/[slug] page, route handler and server
// action. Signed out → login; unknown slug → 404; no access to this
// workspace → the institution root, which explains what's missing.
// `write: true` additionally refuses a read-only (VIEWER) seat.
export async function requireWorkspace(
  slug: string,
  workspace: WorkspaceKey,
  opts: { write?: boolean } = {},
): Promise<WorkspaceContext> {
  const access = await getInstitutionAccess(slug)
  // A demo that opens without a login takes a signed-out visitor through its public entry (owner rule 2026-11-18).
  if (access === 'signed-out') redirect((await openDemo(slug)) ? `/i/${slug}/guest` : `/i/login?next=${encodeURIComponent(`/i/${slug}/${workspace}`)}`)
  if (!access) notFound()
  if (!access.workspaces.includes(workspace)) redirect(`${orgBasePath(slug, access.institution.orgType)}?denied=${workspace}`)
  // The organization requires two-step login for staff: a staff seat's session must be at aal2 before any staff workspace
  // opens. The people it serves (members, member companies, partners) are not asked.
  if (staffMfaBlocks({ required: !!access.staffMfaRequired, mode: access.mode, via: access.via, staffSeats: access.staffUsers.length, workspace }) && (await getSessionAal('org')) !== 'aal2') {
    redirect(`/i/mfa?next=${encodeURIComponent(`/i/${slug}/${workspace}`)}`)
  }

  const readOnly = access.mode === 'demo-guest' || isReadOnlyIn(access.tokens, workspace)
  if (opts.write && readOnly) {
    throw new WorkspaceAccessError(`Read-only access to ${workspace} at ${slug}`)
  }
  return { ...access, workspace, readOnly }
}


// A write in a member company's view that belongs to one part of it (hiring or outplacement). The company's main login
// holds every part; a contact holds the roles the organization gave them. Hidden tabs are not the protection; this is.
// Null when the person holds the view but not this part of it: the action says so in words.
export async function requireEmployerRole(slug: string, role: EmployerRole): Promise<WorkspaceContext | null> {
  const ctx = await requireWorkspace(slug, 'employer', { write: true })
  return employerCan(ctx.tokens, role) ? ctx : null
}

export const employerRoleError = (role: EmployerRole) =>
  `This is for your company's ${EMPLOYER_ROLE_LABELS[role].toLowerCase()} contact. Ask the organization to add that role to your login.`
