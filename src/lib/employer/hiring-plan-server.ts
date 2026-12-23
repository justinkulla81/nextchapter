import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { heldFeatureOn } from '@/lib/workforce/held-features'
import { memoTtl } from '@/lib/db/heavy'
import { orgAppUrl } from '@/lib/org-hosts'
import { ADMIN_NOTIFICATION_EMAIL } from '@/lib/admin/auth'
import { createResend } from '@/lib/email/resend-client'
import { emailDocument, escapeHtml } from '@/lib/help/email-layout'
import { OUTPLACEMENT_SEATS, OUTPLACEMENT_VOLUME_DISCOUNTS, PLANS_WITH_HIRING_SQL, billingLabel, hiringPlan, isBilling, priceFor, readPlan, usd, type Billing, type HiringPlanKey } from './hiring-plans'
import { directoryOrder, readEmployerPlanSettings, sponsorActive, type DirectoryEntry, type EmployerPlanSettings } from '@/lib/workforce/chamber-rules'

// Employer plans, stored (EmployerPlanSetting, prisma/manual/2026-12-21-employer-plans.sql), read and written with raw SQL so a
// database without the table yet answers "Free" instead of failing. Sponsorship is the existing featured-employer package on the
// company's InstitutionEmployer link (packageTier FEATURED, featuredUntil), which already puts its jobs first in the organization's
// job lists and shows "Featured until" on its page. The organization's own settings live in Institution.enabledFeatures.employerPlans.
//
// Data use: every read is one organization's rows by an indexed institutionId (a few hundred narrow rows at most, ~150 B each) on a
// portal view; the public member directory holds its read ten minutes per instance. Well under 0.01 GB a day.

export interface PlanRow {
  memberCompanyId: string
  plan: HiringPlanKey
  billing: Billing
  chamberMember: boolean
  requestedPlan: HiringPlanKey | null
  requestedBilling: Billing | null
  requestedAt: Date | null
  updatedAt: Date | null
}

type RawRow = { memberCompanyId: string; plan: string; billing: string; chamberMember: boolean; requestedPlan: string | null; requestedBilling: string | null; requestedAt: Date | null; updatedAt: Date | null }
const toRow = (r: RawRow): PlanRow => ({
  memberCompanyId: r.memberCompanyId,
  // HIRING_PRO (folded into Hiring, 2026-12-21) reads as Hiring; the row is not rewritten.
  plan: readPlan(r.plan) ?? 'FREE',
  billing: isBilling(r.billing) ? r.billing : 'MONTH',
  chamberMember: r.chamberMember !== false,
  requestedPlan: readPlan(r.requestedPlan),
  requestedBilling: isBilling(r.requestedBilling) ? r.requestedBilling : null,
  requestedAt: r.requestedAt,
  updatedAt: r.updatedAt,
})

/** A member company with no row: Free, and a member. A demo's companies show Hiring, so the demo shows the tracker. */
export const defaultPlanRow = (memberCompanyId: string, isDemo = false): PlanRow => ({
  memberCompanyId,
  plan: isDemo ? 'HIRING' : 'FREE',
  billing: 'MONTH',
  chamberMember: true,
  requestedPlan: null,
  requestedBilling: null,
  requestedAt: null,
  updatedAt: null,
})

/** Every stored plan row for one organization. */
export async function planRows(institutionId: string): Promise<Map<string, PlanRow>> {
  try {
    const rows = await prisma.$queryRaw<RawRow[]>`
      SELECT "memberCompanyId", "plan", "billing", "chamberMember", "requestedPlan", "requestedBilling", "requestedAt", "updatedAt"
      FROM "EmployerPlanSetting" WHERE "institutionId" = ${institutionId} LIMIT 2000`
    return new Map(rows.map((r) => [r.memberCompanyId, toRow(r)]))
  } catch {
    return new Map()
  }
}

/** One member company's plan. */
export async function planOf(memberCompanyId: string, isDemo = false): Promise<PlanRow> {
  try {
    const rows = await prisma.$queryRaw<RawRow[]>`
      SELECT "memberCompanyId", "plan", "billing", "chamberMember", "requestedPlan", "requestedBilling", "requestedAt", "updatedAt"
      FROM "EmployerPlanSetting" WHERE "memberCompanyId" = ${memberCompanyId} LIMIT 1`
    return rows[0] ? toRow(rows[0]) : defaultPlanRow(memberCompanyId, isDemo)
  } catch {
    return defaultPlanRow(memberCompanyId, isDemo)
  }
}

export async function orgPlanSettings(institutionId: string): Promise<EmployerPlanSettings> {
  const i = await prisma.institution.findUnique({ where: { id: institutionId }, select: { enabledFeatures: true } })
  return readEmployerPlanSettings(i?.enabledFeatures)
}

const NOT_ON = 'Employer plans are not switched on yet. Nothing was changed; try again later or tell your NextChapter contact.'

async function upsert(institutionId: string, memberCompanyId: string, set: Prisma.Sql, insert: { plan?: string; billing?: string; chamberMember?: boolean }, by: string): Promise<{ ok: true } | { error: string }> {
  try {
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO "EmployerPlanSetting" ("memberCompanyId", "institutionId", "plan", "billing", "chamberMember", "setBy", "updatedAt")
      VALUES (${memberCompanyId}, ${institutionId}, ${insert.plan ?? 'FREE'}, ${insert.billing ?? 'MONTH'}, ${insert.chamberMember ?? true}, ${by}, now())
      ON CONFLICT ("memberCompanyId") DO UPDATE SET ${set}, "setBy" = ${by}, "updatedAt" = now()`)
    return { ok: true }
  } catch (e) {
    console.error('[employer-plans] save failed', memberCompanyId, e)
    return { error: NOT_ON }
  }
}

/** Set a company's plan (NextChapter staff or the organization's admin). Reaching the requested plan answers the request. */
export async function setPlan(args: { institutionId: string; memberCompanyId: string; plan: HiringPlanKey; billing: Billing; by: string }) {
  return upsert(
    args.institutionId,
    args.memberCompanyId,
    Prisma.sql`"plan" = ${args.plan}, "billing" = ${args.billing}, "requestedPlan" = NULL, "requestedBilling" = NULL, "requestedAt" = NULL`,
    { plan: args.plan, billing: args.billing },
    args.by,
  )
}

export async function setChamberMember(args: { institutionId: string; memberCompanyId: string; member: boolean; by: string }) {
  return upsert(args.institutionId, args.memberCompanyId, Prisma.sql`"chamberMember" = ${args.member}`, { chamberMember: args.member }, args.by)
}

/** Merge the organization's employer-plan settings into enabledFeatures without touching any other key. */
export async function saveOrgPlanSettings(institutionId: string, settings: EmployerPlanSettings): Promise<void> {
  await prisma.$executeRaw(Prisma.sql`
    UPDATE "Institution" SET "enabledFeatures" = jsonb_set(COALESCE("enabledFeatures"::jsonb, '{}'::jsonb), '{employerPlans}', ${JSON.stringify(settings)}::jsonb, true)
    WHERE "id" = ${institutionId}`)
}

// ── Upgrade requests: no checkout. The owner gets an email and a to-do; the organization sees the request on its Employer plans page.

/**
 * An employer's request that only NextChapter can act on (a plan change, a careers site to read): a to-do for the owner and an
 * email to the owner. The same sourceRef twice files one to-do; a failed email leaves the to-do standing.
 */
export async function fileOwnerRequest(args: { title: string; notes: string; label: string; sourceRef: string }): Promise<void> {
  await prisma.crmTask
    .create({ data: { title: args.title.slice(0, 200), kind: 'ADMIN', area: 'sales-hiring', ownerEmail: ADMIN_NOTIFICATION_EMAIL, notes: args.notes, dueAt: new Date(Date.now() + 2 * 86_400_000), sourceRef: args.sourceRef } })
    .catch(() => null)
  try {
    const html = emailDocument({
      preheader: args.title,
      label: args.label,
      bodyHtml: args.notes
        .split('\n')
        .map((l) => `<p style="margin:0 0 12px">${escapeHtml(l)}</p>`)
        .join(''),
    })
    await createResend(process.env.RESEND_API_KEY, 'admin').emails.send({ from: 'NextChapter Support <support@launchyournextchapter.com>', to: ADMIN_NOTIFICATION_EMAIL, subject: args.title, html, text: args.notes })
  } catch (e) {
    console.error('[employer-plans] owner email failed', args.sourceRef, e)
  }
}

export async function requestUpgrade(args: {
  institutionId: string
  orgName: string
  orgSlug: string
  isDemo: boolean
  company: { id: string; name: string }
  plan: HiringPlanKey
  billing: Billing
  member: boolean
  memberDiscountPct: number
  by: string
}): Promise<{ ok: true; message: string } | { error: string }> {
  const label = hiringPlan(args.plan).label
  if (args.isDemo) return { ok: true, message: `On a demo nothing is sent. A real request for ${label} goes to NextChapter and ${args.orgName}.` }
  try {
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO "EmployerPlanSetting" ("memberCompanyId", "institutionId", "requestedPlan", "requestedBilling", "requestedAt", "setBy", "updatedAt")
      VALUES (${args.company.id}, ${args.institutionId}, ${args.plan}, ${args.billing}, now(), ${args.by}, now())
      ON CONFLICT ("memberCompanyId") DO UPDATE SET "requestedPlan" = EXCLUDED."requestedPlan", "requestedBilling" = EXCLUDED."requestedBilling", "requestedAt" = now(), "updatedAt" = now()`)
  } catch (e) {
    // No table yet: the email and the to-do below still carry the request.
    console.error('[employer-plans] request save failed', args.company.id, e)
  }
  const plan = hiringPlan(args.plan)
  const price = priceFor(args.plan, args.billing, { member: args.member, memberDiscountPct: args.memberDiscountPct })
  const asked =
    plan.pricing === 'fixed' && price
      ? `billed ${args.billing === 'YEAR' ? 'yearly' : 'monthly'}: ${usd(price.pays)} ${billingLabel(args.billing)}${price.discountPct ? ` (member rate, ${price.discountPct}% off ${usd(price.list)})` : ''}`
      : plan.pricing === 'per_seat'
        ? `priced per person: ${OUTPLACEMENT_SEATS.map((s) => `${s.label} ${usd(s.price)}`).join(', ')}; ${OUTPLACEMENT_VOLUME_DISCOUNTS.map((d) => `${d.pct}% off at ${d.seats} seats`).join(', ')}. Seats go on an outplacement contract (https://launchyournextchapter.com/support/admin/outplacement-contracts)`
        : 'no set price: agree the price with them'
  const title = `Employer plan request: ${args.company.name} (${args.orgName}) asks for ${label}`
  const notes = [
    `${args.company.name}, a member company of ${args.orgName}, asked for ${label}, ${asked}.`,
    `Asked by ${args.by}.`,
    `Set the plan in the organization's portal: Employers › Plans and directory (${orgAppUrl(args.orgSlug, 'workforce', '/employers/plans')}).`,
  ].join('\n')
  await fileOwnerRequest({ title, notes, label: 'Employer plan request', sourceRef: `employer-plan:${args.company.id}:${args.plan}:${new Date().toISOString().slice(0, 10)}` })
  return { ok: true, message: `Request sent. NextChapter and ${args.orgName} will set up ${label} and tell you when it is on. Nothing is charged until you agree the terms.` }
}

// ── Sponsorship: a featured-employer placement the organization grants (the company's InstitutionEmployer link).

/** Active sponsorships for an organization, by hiring account. */
export async function sponsorships(institutionId: string, now = new Date()): Promise<Map<string, Date>> {
  const rows = await prisma.institutionEmployer.findMany({
    where: { institutionId, packageTier: 'FEATURED', featuredUntil: { gt: now } },
    select: { employerProfileId: true, featuredUntil: true },
    take: 500,
  })
  return new Map(rows.map((r) => [r.employerProfileId, r.featuredUntil!]))
}

export async function setSponsorship(args: { institutionId: string; memberCompanyId: string; until: Date | null }): Promise<{ ok: true } | { error: string }> {
  const c = await prisma.memberCompany.findFirst({ where: { id: args.memberCompanyId, institutionId: args.institutionId }, select: { employerProfileId: true } })
  if (!c) return { error: 'That company is gone. Reload the page.' }
  if (!c.employerProfileId) return { error: 'Connect the company’s login first (Member companies, Portal access). A sponsorship features its jobs, so it needs its account.' }
  const r = await prisma.institutionEmployer.updateMany({
    where: { institutionId: args.institutionId, employerProfileId: c.employerProfileId },
    data: args.until ? { packageTier: 'FEATURED', featuredUntil: args.until } : { packageTier: 'BASIC', featuredUntil: null },
  })
  if (!r.count) return { error: 'The company’s login is not linked to your organization yet. Send the invite again from Member companies.' }
  return { ok: true }
}

// ── Filled through the board: hires the employers marked in their trackers.

export async function filledCounts(institutionId: string): Promise<{ total: number; byCompany: Map<string, number> }> {
  try {
    const rows = await prisma.$queryRaw<{ memberCompanyId: string | null; n: bigint }[]>`
      SELECT "memberCompanyId", count(*)::bigint AS n FROM "EmployerApplicant"
      WHERE "institutionId" = ${institutionId} AND "stage" = 'HIRED' GROUP BY "memberCompanyId"`
    const byCompany = new Map(rows.filter((r) => r.memberCompanyId).map((r) => [r.memberCompanyId!, Number(r.n)]))
    return { total: rows.reduce((s, r) => s + Number(r.n), 0), byCompany }
  } catch {
    return { total: 0, byCompany: new Map() }
  }
}

// ── The public member directory.

/** The organization's members for its public directory: on the list, not marked "not a member", sponsors first. Ten minutes per instance. */
export const memberDirectory = memoTtl(10 * 60_000, (institutionId: string) => institutionId, async (institutionId: string): Promise<DirectoryEntry[]> => {
  const [companies, plans, featured] = await Promise.all([
    prisma.memberCompany.findMany({
      where: { institutionId },
      orderBy: { name: 'asc' },
      take: 1000,
      select: { id: true, name: true, industry: true, city: true, state: true, employerProfileId: true, employerProfile: { select: { logoUrl: true } } },
    }),
    planRows(institutionId),
    sponsorships(institutionId),
  ])
  const profiles = new Map<string, { about: string | null; logoUrl: string | null; canonical: string | null; companyId: string | null }>()
  try {
    const rows = await prisma.$queryRaw<{ memberCompanyId: string; about: string | null; logoUrl: string | null; companyId: string | null; canonical: string | null }[]>`
      SELECT p."memberCompanyId", p."about", p."logoUrl", p."companyId", c."canonicalNameNormalized" AS canonical
      FROM "MemberCompanyProfile" p LEFT JOIN "Company" c ON c.id = p."companyId"
      WHERE p."institutionId" = ${institutionId} AND p."published" LIMIT 1000`
    for (const r of rows) profiles.set(r.memberCompanyId, r)
  } catch {
    /* no profiles table yet: names only */
  }
  // Companies on Hiring (or Enterprise) that published a careers page (prisma/manual/2026-12-22-employer-pro-tools.sql; none before it runs).
  const careers = new Set<string>()
  try {
    const rows = await prisma.$queryRaw<{ memberCompanyId: string }[]>`
      SELECT "memberCompanyId" FROM "EmployerPlanSetting" WHERE "institutionId" = ${institutionId} AND "plan" IN (${Prisma.join([...PLANS_WITH_HIRING_SQL])}) AND "careersPublished" LIMIT 1000`
    for (const r of rows) careers.add(r.memberCompanyId)
  } catch {
    /* no column yet */
  }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { slug: true, enabledFeatures: true } })
  const slug = inst?.slug
  // The Pro careers page is on hold (src/lib/workforce/held-features.ts): no careers links until the organization turns it on.
  if (!heldFeatureOn(inst?.enabledFeatures, 'proCareersPage')) careers.clear()
  const { employerPath } = await import('@/lib/seo/employer-pages')
  const entries = companies
    .filter((c) => plans.get(c.id)?.chamberMember !== false)
    .map((c): DirectoryEntry => {
      const p = profiles.get(c.id)
      return {
        id: c.id,
        name: c.name,
        industry: c.industry,
        city: c.city,
        state: c.state,
        sponsored: !!c.employerProfileId && sponsorActive(featured.get(c.employerProfileId)),
        about: p?.about ? p.about.slice(0, 280) : null,
        logoUrl: p?.logoUrl ?? c.employerProfile?.logoUrl ?? null,
        employerPath: p?.companyId && p.canonical ? employerPath(p.canonical, p.companyId) : null,
        careersPath: slug && careers.has(c.id) ? `/i/${slug}/members/${c.id}` : null,
      }
    })
  return directoryOrder(entries)
})
