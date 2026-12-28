import 'server-only'
// Reads for an invited person's short setup (invite-setup.ts). Every read is bounded: one Institution row, counts on indexed
// columns (rapid responses by institution, partner contacts by partner, member company contacts by company, jobs by the partial
// submittedByEmployerId index), one MemberCompanyProfile by key, and the region's GeoArea names (at most 60 rows). Built only
// for a signed-in invited person on their home screen, never for a public page: well under 0.01 GB a day.

import type { InstitutionUserRole } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { getSessionAal } from '@/lib/supabase/get-current-user'
import { memberCompanyFor } from './company-portal'
import { personPreset, type PersonPreset } from './access-presets'
import { regionAreas, readProfile } from '@/lib/higher-ed/profile'
import {
  inviteFinished, inviteSteps, inviteTodos, inviteWho, readInviteSetup,
  type InviteFacts, type InviteKind, type InviteSetupState, type InviteStep, type InviteTodo,
} from './invite-setup'
import { commitmentLabel, COMMITMENTS } from './ecosystem'

export interface InviteSetupData {
  kind: InviteKind
  slug: string
  orgId: string
  orgName: string
  /** Who it is for: a person's name or their organization's. */
  name: string
  demo: boolean
  readOnly: boolean
  steps: InviteStep[]
  state: InviteSetupState
  finished: boolean
  todos: InviteTodo[]
  role: Pick<PersonPreset, 'label' | 'sees' | 'does'> | null
  notices: { employer: string; employees: number | null; noticeDate: string | null }[]
  noticeCount: number | null
  counties: { fips: string; name: string }[]
  partner: { name: string; commitments: string[] } | null
  commitmentChoices: { key: string; label: string }[]
  company: { id: string; name: string; hasHiringLogin: boolean } | null
  hrefs: { home: string; layoffs: string; jobs: string; partner: string; employerPage: string; mfa: string; profile: string }
}

/** The preset that names a staff seat's role in plain words. */
function seatPreset(seats: { role: InstitutionUserRole; workspace: string | null }[]): { kind: InviteKind; preset: PersonPreset | null } | null {
  if (!seats.length || seats.some((s) => s.role === 'INSTITUTION_ADMIN')) return null
  if (seats.some((s) => s.role === 'EMPLOYER_RELATIONS')) return { kind: 'rapid_response', preset: personPreset('rapid_response') }
  if (seats.some((s) => s.role === 'WORKFORCE_PARTNER')) return { kind: 'staff', preset: personPreset('colleague_full') }
  if (seats.some((s) => s.role === 'VIEWER')) return { kind: 'staff', preset: personPreset('colleague_view') }
  return { kind: 'staff', preset: null }
}

/** Which setup this signed-in person gets on this screen, or null (an administrator gets the program builder instead). */
export async function inviteSetupFor(ctx: WorkspaceContext, where: 'hub' | 'partnerview' | 'employer'): Promise<InviteSetupData | null> {
  const id = ctx.institution.id
  const slug = ctx.institution.slug
  let kind: InviteKind
  let role: InviteSetupData['role'] = null
  let partnerId: string | null = null
  let company: Awaited<ReturnType<typeof memberCompanyFor>> = null
  if (where === 'hub') {
    const seat = seatPreset(ctx.staffUsers)
    if (!seat) return null
    kind = seat.kind
    role = seat.preset ? { label: seat.preset.label, sees: seat.preset.sees, does: seat.preset.does } : null
  } else if (where === 'partnerview') {
    partnerId = ctx.partnerIds?.[0] ?? null
    if (!partnerId) return null
    kind = 'partner'
  } else {
    company = await memberCompanyFor(ctx)
    if (!company) return null
    kind = 'employer'
  }
  const who = inviteWho(kind, { userId: ctx.userId, partnerId, companyId: company?.id })
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id }, select: { enabledFeatures: true, profile: true } })
  const state = readInviteSetup(inst.enabledFeatures, who)
  const base = `/i/${slug}`

  const facts: InviteFacts = {
    mfaRequired: !!ctx.staffMfaRequired, mfaVerified: false, regionNotices: null, rapidStarted: 0,
    partnerNamed: false, partnerColleagues: 0, partnerCommitments: 0,
    companyProfile: false, companyJobs: 0, openToRelocators: false, pledgeAvailable: false, companyColleagues: 0,
  }
  let notices: InviteSetupData['notices'] = []
  let counties: InviteSetupData['counties'] = []
  let partner: InviteSetupData['partner'] = null
  let companyOut: InviteSetupData['company'] = null
  let latestRapid: { id: string; employerName: string } | null = null

  if (kind === 'staff' || kind === 'rapid_response') {
    facts.mfaVerified = ctx.staffMfaRequired ? (await getSessionAal('org').catch(() => null)) === 'aal2' : false
    if (kind === 'rapid_response') {
      const { regionNotices } = await import('@/lib/higher-ed/rapid-response')
      const [list, started] = await Promise.all([
        regionNotices(id).catch(() => []),
        prisma.rapidResponse.findFirst({ where: { institutionId: id, createdBy: ctx.userId }, orderBy: { createdAt: 'desc' }, select: { id: true, employerName: true } }).catch(() => null),
      ])
      const since = Date.now() - 90 * 86_400_000
      const recent = list.filter((n) => n.noticeDate && n.noticeDate.getTime() >= since)
      facts.regionNotices = list.length ? recent.length : null
      facts.rapidStarted = started ? 1 : 0
      latestRapid = started
      notices = recent.slice(0, 3).map((n) => ({ employer: n.employer, employees: n.employees, noticeDate: n.noticeDate ? n.noticeDate.toISOString() : null }))
    }
  } else if (kind === 'partner' && partnerId) {
    const [p, contacts] = await Promise.all([
      prisma.ecosystemPartner.findFirst({ where: { id: partnerId, institutionId: id }, select: { name: true, website: true, commitments: true } }),
      prisma.ecosystemPartnerContact.count({ where: { partnerId, NOT: { email: (ctx.email ?? '').toLowerCase() } } }).catch(() => 0),
    ])
    if (!p) return null
    partner = { name: p.name, commitments: p.commitments }
    facts.partnerNamed = !!p.website
    facts.partnerColleagues = contacts
    facts.partnerCommitments = p.commitments.length
    const areas = regionAreas(readProfile(inst.profile).region)
    if (areas.length) {
      const rows = await prisma.geoArea.findMany({ where: { level: 'COUNTY', state: { in: areas.map((a) => a.state) } }, select: { id: true, name: true, state: true }, orderBy: { name: 'asc' }, take: 400 }).catch(() => [])
      const wanted = (r: { name: string; state: string }) => {
        const a = areas.find((x) => x.state === r.state)
        return !!a && (!a.counties.length || a.counties.some((c) => r.name.toLowerCase().replace(/ county$/, '') === c))
      }
      counties = rows.filter(wanted).slice(0, 60).map((r) => ({ fips: r.id, name: `${r.name}, ${r.state}` }))
    }
  } else if (kind === 'employer' && company) {
    const full = await prisma.memberCompany.findUnique({ where: { id: company.id }, select: { employerProfileId: true, profile: { select: { about: true, considersRelocation: true } } } })
    const [jobs, colleagues] = await Promise.all([
      full?.employerProfileId ? prisma.exclusiveJobPosting.count({ where: { submittedByEmployerId: full.employerProfileId, archivedAt: null } }).catch(() => 0) : Promise.resolve(0),
      prisma.memberCompanyContact.count({ where: { memberCompanyId: company.id } }).catch(() => 0),
    ])
    facts.companyProfile = !!full?.profile?.about
    facts.openToRelocators = !!full?.profile?.considersRelocation
    facts.companyJobs = jobs
    facts.companyColleagues = colleagues
    companyOut = { id: company.id, name: company.name, hasHiringLogin: !!full?.employerProfileId }
  }

  const steps = inviteSteps(kind, facts, state)
  const hrefs = {
    home: `${base}/${where === 'hub' ? 'hub' : where}`,
    layoffs: `${base}/employers/layoffs`,
    jobs: `${base}/jobs/approve`,
    partner: `${base}/partnerview/shared`,
    employerPage: `${base}/employer/page`,
    mfa: `/i/mfa?next=${encodeURIComponent(`${base}/hub`)}`,
    profile: `${base}/employer${companyOut ? `#profile-${companyOut.id}` : ''}`,
  }
  return {
    kind, slug, orgId: id,
    orgName: ctx.institution.programBrandName ?? ctx.institution.name,
    name: partner?.name ?? companyOut?.name ?? ctx.email ?? 'You',
    demo: ctx.institution.isDemo, readOnly: ctx.readOnly,
    steps, state, finished: inviteFinished(steps, state),
    todos: [
      ...inviteTodos(kind, steps, hrefs),
      // Their rapid response's people (the roster onboarding, #2093): invite them from the company's list and follow who signed up.
      ...(latestRapid ? [{ key: `roster:${latestRapid.id}`, title: `Invite ${latestRapid.employerName}’s people`, why: 'Paste or upload the company’s list: each person gets their own sign-up link, and you see who joined.', href: `${base}/employers/layoffs?response=${latestRapid.id}`, cta: 'Open the roster' }] : []),
    ],
    role, notices, noticeCount: facts.regionNotices, counties, partner,
    commitmentChoices: COMMITMENTS.map((c) => ({ key: c.key, label: commitmentLabel(c.key) })),
    company: companyOut, hrefs,
  }
}
