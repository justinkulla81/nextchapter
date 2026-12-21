import 'server-only'
import { prisma } from '@/lib/prisma'
import { addContactToCrm } from '@/lib/crm/add-contact'
import { goalsForRoles } from '@/lib/crm/goals'
import { captureServerEvent } from '@/lib/posthog/server'
import { sendOrgClaimAdminEmail, sendOrgClaimLinkEmail } from '@/lib/email/send-org-claim-email'
import { orgSlug } from '@/lib/crm/org-slug'
import { employerSection, isEmployerSectionKey, type EmployerSectionKey } from '@/lib/employer/sections'
import { applySectionClaim, type SectionClaimOutcome } from './section-claim'
import { resolveClaimableOrg } from './org'
import { checkClaimEmail, cleanDomain } from './rules'
import { CLAIM_TOKEN_DAYS, hashClaimToken, hashIp, newClaimToken, tokenState } from './token'
import { SITE_URL } from './urls'
import { referralFor } from './related-orgs'
import { urlForAppPath } from '@/lib/portal-hosts'
import { signLink, verifyLink } from '@/lib/email/signed-links'
import { fileJobSourceLink, needsJobSource, type JobSourceResult } from '@/lib/employer/job-source-ask-server'

const JOB_SOURCE_CLAIM_PURPOSE = 'org-claim-job-source'

/** At most this many claim requests per IP and per email address in an hour. */
export const MAX_REQUESTS_PER_IP_PER_HOUR = 5
export const MAX_REQUESTS_PER_EMAIL_PER_HOUR = 3

export interface RequestClaimInput {
  slug: string
  name: string
  title: string
  email: string
  ip: string | null
  /** Hiring, Employees or Outplacement (employer organizations only). Left out, the claim is for the page as a whole, as before. */
  section?: string | null
  /** The related-organization invite token the claimant arrived with (/prepared/<slug>?via=...). */
  via?: string | null
  /** A university claim for one school or department rather than the whole institution. */
  unitSchool?: string | null
  unitDepartment?: string | null
}
export type RequestClaimResult = { ok: true; email: string; needsReview: boolean } | { ok: false; error: string }

const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL || SITE_URL).replace(/\/$/, '')

/**
 * Step 1: someone enters name, title and work email. Personal providers and addresses off the organization's known domain are
 * refused before anything is stored. Otherwise a one-time link (7 days, stored hashed) goes to that address.
 */
export async function requestOrgClaim(input: RequestClaimInput): Promise<RequestClaimResult> {
  const org = await resolveClaimableOrg(input.slug)
  if (!org) return { ok: false, error: 'This page is no longer available.' }
  const name = input.name.trim().replace(/\s+/g, ' ').slice(0, 120)
  const title = input.title.trim().slice(0, 120)
  if (name.split(' ').length < 2) return { ok: false, error: 'Enter your first and last name.' }
  if (title.length < 2) return { ok: false, error: 'Enter your title.' }

  const check = checkClaimEmail(input.email, org.emailDomain)
  if (!check.ok) {
    captureServerEvent(`org-claim:${org.id}`, 'org_claim_rejected', { orgId: org.id, slug: org.slug, reason: check.reason })
    return { ok: false, error: check.message }
  }

  const ipHash = input.ip ? hashIp(input.ip) : null
  const since = new Date(Date.now() - 3_600_000)
  const [byIp, byEmail] = await Promise.all([
    ipHash ? prisma.orgClaim.count({ where: { ipHash, createdAt: { gte: since } } }) : Promise.resolve(0),
    prisma.orgClaim.count({ where: { email: check.email, createdAt: { gte: since } } }),
  ])
  if (byIp >= MAX_REQUESTS_PER_IP_PER_HOUR || byEmail >= MAX_REQUESTS_PER_EMAIL_PER_HOUR) {
    captureServerEvent(`org-claim:${org.id}`, 'org_claim_rejected', { orgId: org.id, slug: org.slug, reason: 'rate_limited' })
    return { ok: false, error: 'Too many requests. Wait an hour and try again, or use the link in the email we already sent.' }
  }

  // Only an employer organization has sections; anything that is not one of the three keys is ignored.
  const section: EmployerSectionKey | null = org.orgTypes.includes('EMPLOYER') && isEmployerSectionKey(input.section) ? input.section : null

  const { token, tokenHash, expiresAt } = newClaimToken()
  // An older unconfirmed link for the same person and organization stops working; the newest one is the only live link.
  await prisma.orgClaim.updateMany({ where: { crmOrganizationId: org.id, email: check.email, verifiedAt: null, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } })
  // One school or department of a university (owner decision 2026-11-18): approval opens that unit's account.
  const unitSchool = org.orgTypes.includes('UNIVERSITY') ? (input.unitSchool ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) : ''
  const unitFields = unitSchool ? { unitSchool, unitDepartment: (input.unitDepartment ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || null } : {}
  // Invited by a related organization: kept on the claim so approval connects the two (related-orgs.ts).
  const referral = await referralFor(input.via, org.id).catch(() => null)
  const base = { crmOrganizationId: org.id, name, title, email: check.email, emailDomain: check.domain, tokenHash, expiresAt, needsReview: check.needsReview, ipHash, ...(referral ? { referredByPartnerId: referral.partnerId } : {}), ...unitFields }
  let claim: { id: string }
  let sectionSaved = !!section
  try {
    claim = await prisma.orgClaim.create({ data: section ? { ...base, section } : base, select: { id: true } })
  } catch (e) {
    // The section column is applied by hand (prisma/manual/2026-10-25-org-claim-section.sql). Until it is, a section claim
    // is stored as a whole-page claim rather than failing: it still verifies and still reaches the team.
    if (!section) throw e
    console.error('OrgClaim.section not saved; storing a whole-page claim', e)
    sectionSaved = false
    claim = await prisma.orgClaim.create({ data: base, select: { id: true } })
  }
  if (section) captureServerEvent(`org-claim:${org.id}`, 'employer_section_claim_requested', { orgId: org.id, section, claimId: claim.id, emailDomain: check.domain, needsReview: check.needsReview, sectionSaved })
  const sent = await sendOrgClaimLinkEmail({ to: check.email, name, orgName: org.name, verifyUrl: `${siteUrl()}/prepared/${org.slug}/verify/${token}`, days: CLAIM_TOKEN_DAYS })
  captureServerEvent(`org-claim:${org.id}`, 'org_claim_requested', { orgId: org.id, slug: org.slug, claimId: claim.id, emailDomain: check.domain, needsReview: check.needsReview, emailSent: sent, referredByPartnerId: referral?.partnerId ?? null })
  if (!sent) return { ok: false, error: 'We could not send the confirmation email. Try again in a few minutes.' }
  return { ok: true, email: check.email, needsReview: check.needsReview }
}

export type QuickClaimResult = { ok: true; email: string } | { ok: false; error: string }

const QUICK_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * The simple claim (owner, 2026-11-18): someone on the page enters only their email. No link to click and no name or title first:
 * the claim goes straight to NextChapter's claims queue (/support/admin/organizations/claims) with the CRM lead and the team email, the
 * same as a confirmed claim, and a person decides. Approval is what opens the workspace and emails the claimant a sign-in link, so
 * the address is proven to belong to them there. An address on the organization's own domain is marked a match; any other is
 * flagged for review, never refused. Same hourly limits per IP and per email as the full claim.
 */
export async function requestQuickClaim(input: { slug: string; email: string; ip: string | null }): Promise<QuickClaimResult> {
  const org = await resolveClaimableOrg(input.slug)
  if (!org) return { ok: false, error: 'This page is no longer available.' }
  const email = input.email.trim().toLowerCase()
  if (email.length > 254 || !QUICK_EMAIL.test(email)) return { ok: false, error: 'Enter your email, like name@organization.org.' }
  const domain = email.split('@')[1]
  const orgDomain = cleanDomain(org.emailDomain)
  const matches = !!orgDomain && (domain === orgDomain || domain.endsWith(`.${orgDomain}`))

  const ipHash = input.ip ? hashIp(input.ip) : null
  const since = new Date(Date.now() - 3_600_000)
  const [byIp, byEmail] = await Promise.all([
    ipHash ? prisma.orgClaim.count({ where: { ipHash, createdAt: { gte: since } } }) : Promise.resolve(0),
    prisma.orgClaim.count({ where: { email, createdAt: { gte: since } } }),
  ])
  if (byIp >= MAX_REQUESTS_PER_IP_PER_HOUR || byEmail >= MAX_REQUESTS_PER_EMAIL_PER_HOUR) {
    captureServerEvent(`org-claim:${org.id}`, 'org_claim_rejected', { orgId: org.id, slug: org.slug, reason: 'rate_limited' })
    return { ok: false, error: 'Too many requests from here. Try again in an hour.' }
  }

  const { tokenHash, expiresAt } = newClaimToken()
  const now = new Date()
  const name = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 120) || email
  const claim = await prisma.orgClaim.create({
    data: { crmOrganizationId: org.id, name, title: 'Not given (email-only claim)', email, emailDomain: domain, tokenHash, expiresAt, needsReview: !matches, ipHash, verifiedAt: now },
    select: { id: true },
  })
  captureServerEvent(`org-claim:${org.id}`, 'org_quick_claim_requested', { orgId: org.id, slug: org.slug, claimId: claim.id, emailDomain: domain, domainMatch: matches })
  try {
    await onClaimVerified({
      id: claim.id, crmOrganizationId: org.id, orgName: org.name, orgTypes: org.orgTypes.map(String), slug: org.slug, name, title: 'Not given (email-only claim)', email,
      emailDomain: domain, needsReview: !matches, verifiedAt: now, orgDomain: org.emailDomain ?? null, section: null,
    })
  } catch (e) {
    console.error('onClaimVerified failed for quick claim', claim.id, e)
  }
  return { ok: true, email }
}

/** The facts of a verified claim, as handed to onClaimVerified. */
export interface VerifiedClaim {
  id: string
  crmOrganizationId: string
  orgName: string
  orgTypes: string[]
  slug: string | null
  name: string
  title: string
  email: string
  emailDomain: string
  needsReview: boolean
  verifiedAt: Date
  /** The organization's known email domain, when it has one. */
  orgDomain?: string | null
  /** The employer section this claim is for. Absent for a whole-page claim. */
  section?: EmployerSectionKey | null
}

/**
 * ── HOOK: runs once, right after a claim is verified. ──
 * Today it only records the claimant in the CRM (a P0 lead due today) and emails the team.
 * A claim for a type with a free workspace then waits for NextChapter to approve it (owner decision 2026-11-17, replacing the
 * 2026-10-24 rule that set the workspace up at once on a domain match): the owner approves each one at
 * /support/admin/organizations/claims, and only then is the workspace created (approval.ts). It must stay safe to fail:
 * the claim is already verified when this runs.
 */
export async function onClaimVerified(claim: VerifiedClaim): Promise<{ provisioned: boolean; awaitingApproval: boolean; section?: { key: EmployerSectionKey; outcome: SectionClaimOutcome } }> {
  const roles = claim.orgTypes.includes('EMPLOYER') ? (['HIRING_MANAGER', 'OUTPLACEMENT_BUYER'] as const) : (['BD_PARTNER'] as const)
  const pageUrl = claim.slug ? `${SITE_URL}/prepared/${claim.slug}` : SITE_URL
  const r = await addContactToCrm({
    fullName: claim.name, title: claim.title, email: claim.email, orgId: claim.crmOrganizationId, orgName: claim.orgName,
    roles: [...roles], goals: goalsForRoles([...roles]), priority: 'P0',
    note: `Claimed the ${claim.orgName} page (${pageUrl}) with a verified work email at ${claim.emailDomain}.${claim.needsReview ? ' No email domain was on file for the organization, so this needs a person to confirm they work there.' : ''}`,
  })
  if (r.outcome !== 'removed') {
    await prisma.crmPerson.update({ where: { id: r.personId }, data: { nextFollowUpAt: new Date(), nextFollowUpNote: `Claimed the ${claim.orgName} page. Reply today.` } })
  }
  // The section claim (if any) runs before the team is emailed, so the email can say what it did. It never fails the claim.
  let sectionResult: { key: EmployerSectionKey; outcome: SectionClaimOutcome } | undefined
  if (claim.section) {
    try {
      const done = await applySectionClaim({
        id: claim.id, crmOrganizationId: claim.crmOrganizationId, orgName: claim.orgName, orgTypes: claim.orgTypes, orgDomain: cleanDomain(claim.orgDomain),
        section: claim.section, name: claim.name, title: claim.title, email: claim.email, emailDomain: claim.emailDomain, needsReview: claim.needsReview,
      })
      sectionResult = { key: done.section, outcome: done.outcome }
    } catch (e) {
      console.error('applySectionClaim failed for claim', claim.id, e)
    }
  }
  // A whole-page claim for a type with a free workspace, or an employer's section claim the claimant holds (or that waits
  // for review), waits for the owner (approval.ts).
  const awaitingApproval = claim.section ? sectionResult?.outcome === 'admin' || sectionResult?.outcome === 'review' : hasFreeWorkspace(claim.orgTypes)
  await sendOrgClaimAdminEmail({
    orgName: claim.orgName, name: claim.name, title: claim.title, email: claim.email, needsReview: claim.needsReview, pageUrl,
    ...(awaitingApproval ? { approveUrl: urlForAppPath('/support/admin/organizations/claims') } : {}),
    ...(sectionResult ? { section: { label: employerSection(sectionResult.key).label, outcome: sectionResult.outcome } } : {}),
  })
  return { provisioned: false, awaitingApproval, ...(sectionResult ? { section: sectionResult } : {}) }
}

// Organization types that get a free higher education or workforce workspace (src/lib/plans/provision.ts maps them to an
// Institution). Employers, coaches and recruiter firms have no free workspace yet, so their claims stay a CRM lead.
export const FREE_WORKSPACE_TYPES = ['UNIVERSITY', 'GOVERNMENT', 'WORKFORCE_PROVIDER', 'NONPROFIT', 'FOUNDATION']

/** The organization type whose free workspace a claim would open, or null when it has none. */
export function freeWorkspaceType(orgTypes: string[]): string | null {
  return FREE_WORKSPACE_TYPES.find((t) => orgTypes.includes(t)) ?? null
}
export const hasFreeWorkspace = (orgTypes: string[]) => freeWorkspaceType(orgTypes) !== null

export type ConfirmResult =
  | {
    status: 'verified'; orgName: string; slug: string | null; provisioned: boolean; awaitingApproval: boolean; section?: { key: EmployerSectionKey; outcome: SectionClaimOutcome }
    /** An employer with no job source we read: the "Where do you post jobs?" ask, signed to this claim (src/lib/employer/job-source-ask.ts). */
    jobSource?: { claimId: string; sig: string }
  }
  | { status: 'already'; orgName: string; slug: string | null }
  | { status: 'expired' | 'invalid' }

/**
 * Step 2: the claimant uses the link. Single use: the claim flips to verified in one conditional update, so two clicks
 * cannot both succeed. An expired, unknown or already-used link never runs the hook again.
 */
export async function confirmOrgClaim(token: string): Promise<ConfirmResult> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { status: 'invalid' }
  const tokenHash = hashClaimToken(token)
  // Explicit columns, so this keeps working before the section columns are applied (prisma/manual/2026-10-25-org-claim-section.sql).
  const found = await prisma.orgClaim.findUnique({
    where: { tokenHash },
    select: {
      id: true, crmOrganizationId: true, name: true, title: true, email: true, emailDomain: true, needsReview: true, expiresAt: true, verifiedAt: true,
      crmOrganization: { select: { name: true, canonicalNameNormalized: true, orgTypes: true, emailDomain: true } },
    },
  })
  if (!found) return { status: 'invalid' }
  const slug = orgSlug(found.crmOrganization.canonicalNameNormalized)
  const state = tokenState(found)
  if (state === 'used') return { status: 'already', orgName: found.crmOrganization.name, slug }
  if (state === 'expired') {
    captureServerEvent(`org-claim:${found.crmOrganizationId}`, 'org_claim_verify_failed', { orgId: found.crmOrganizationId, claimId: found.id, reason: 'expired' })
    return { status: 'expired' }
  }

  const now = new Date()
  const won = await prisma.orgClaim.updateMany({ where: { id: found.id, verifiedAt: null, expiresAt: { gt: now } }, data: { verifiedAt: now } })
  if (won.count !== 1) return { status: 'already', orgName: found.crmOrganization.name, slug }

  captureServerEvent(`org-claim:${found.crmOrganizationId}`, 'org_claim_verified', { orgId: found.crmOrganizationId, slug, claimId: found.id, emailDomain: found.emailDomain, needsReview: found.needsReview })
  // The section is read on its own so a missing column cannot break verification.
  let section: EmployerSectionKey | null = null
  try {
    const row = await prisma.orgClaim.findUnique({ where: { id: found.id }, select: { section: true } })
    section = isEmployerSectionKey(row?.section) ? row.section : null
  } catch {
    section = null
  }
  let provisioned = false
  let awaitingApproval = false
  let sectionResult: { key: EmployerSectionKey; outcome: SectionClaimOutcome } | undefined
  try {
    const hook = await onClaimVerified({
      id: found.id, crmOrganizationId: found.crmOrganizationId, orgName: found.crmOrganization.name, orgTypes: found.crmOrganization.orgTypes.map(String), slug,
      name: found.name, title: found.title, email: found.email, emailDomain: found.emailDomain, needsReview: found.needsReview, verifiedAt: now,
      orgDomain: found.crmOrganization.emailDomain ?? null, section,
    })
    provisioned = hook.provisioned
    awaitingApproval = hook.awaitingApproval
    sectionResult = hook.section
  } catch (e) {
    console.error('onClaimVerified failed', found.id, e)
  }
  // An employer we hold no job source for is asked once, here, where to find its jobs.
  const askJobs = found.crmOrganization.orgTypes.map(String).includes('EMPLOYER') && (await needsJobSource(found.crmOrganization.name).catch(() => false))
  const jobSource = askJobs ? { claimId: found.id, sig: signLink(JOB_SOURCE_CLAIM_PURPOSE, found.id) } : undefined
  return { status: 'verified', orgName: found.crmOrganization.name, slug, provisioned, awaitingApproval, ...(sectionResult ? { section: sectionResult } : {}), ...(jobSource ? { jobSource } : {}) }
}

/** The claimant's answer to "Where do you post jobs?", right after confirming: signed to the verified claim, filed for the readers. */
export async function answerClaimJobSource(claimId: string, sig: string, link: string): Promise<JobSourceResult> {
  if (!verifyLink(sig, JOB_SOURCE_CLAIM_PURPOSE, claimId)) return { ok: false, error: 'This page has expired. Post your jobs directly here.' }
  const claim = await prisma.orgClaim.findUnique({ where: { id: claimId }, select: { verifiedAt: true, crmOrganizationId: true, crmOrganization: { select: { name: true } } } })
  if (!claim?.verifiedAt) return { ok: false, error: 'This page has expired. Post your jobs directly here.' }
  return fileJobSourceLink({ employerName: claim.crmOrganization.name, raw: link, via: 'org_claim', distinctId: `org-claim:${claim.crmOrganizationId}` })
}
