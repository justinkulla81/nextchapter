'use server'

// "Share with an employer" (Talent › Skills): a one-page, no-names summary of the organization's candidates for one member employer,
// as a read-only link (a partner view, src/app/i/[slug]/view/[token]) and text to copy. NextChapter sends nothing: staff send it.
// Data use: the organization's people from loadSupply (held 30 minutes, shared with the Skills screen), one member company row,
// one insert. A few a week.

import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { orgHostKindOf } from '@/lib/higher-ed/workspaces'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { mainOrigin, orgAppUrl } from '@/lib/org-hosts'
import { loadSupply } from '@/lib/workforce/skills-supply'
import { viewUrl } from '@/lib/workforce/partner-views'
import { EMPLOYER_SUMMARY_SCOPE, SUMMARY_DAYS, employerSkillsSummary, employerSummaryText, introHow } from '@/lib/workforce/employer-skills-summary'

export type ShareResult = { error?: string; url?: string; text?: string; message?: string } | undefined

export async function shareSkillsSummary(slug: string, _prev: ShareResult, f: FormData): Promise<ShareResult> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  if (ctx.institution.isDemo) return { error: 'This is a demo: nothing is saved or shared. The sample below shows what an employer sees.' }
  const companyId = String(f.get('companyId') ?? '')
  const company = companyId ? await prisma.memberCompany.findFirst({ where: { id: companyId, institutionId: ctx.institution.id }, select: { id: true, name: true, employerProfileId: true } }) : null
  if (!company) return { error: 'Pick the member employer this is for.' }
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  const people = await loadSupply(ctx.institution.id).catch(() => [])
  const summary = employerSkillsSummary(people)
  const token = randomBytes(24).toString('base64url')
  const v = await prisma.partnerView
    .create({
      data: {
        institutionId: ctx.institution.id, token, partnerName: company.name, partnerKind: 'EMPLOYER', scopes: [EMPLOYER_SUMMARY_SCOPE], memberCompanyId: company.id,
        expiresAt: new Date(Date.now() + SUMMARY_DAYS * 86_400_000), createdBy: ctx.userId,
      },
      select: { id: true },
    })
    .catch(() => null)
  if (!v) return { error: 'We could not make the link just now. Try again in a minute.' }
  const url = viewUrl(mainOrigin(), slug, token)
  const employerView = company.employerProfileId ? orgAppUrl(slug, orgHostKindOf(ctx.institution.orgType), '/employer') : null
  const text = employerSummaryText({ org, employer: company.name, summary, url, introHow: introHow(org, employerView) })
  captureServerEvent(ctx.userId, 'skills_summary_shared', { institutionId: ctx.institution.id, employerId: company.id, viewId: v.id, connected: !!employerView, people: summary.people.n, skills: summary.skills.length })
  revalidatePath(`/i/${slug}`, 'layout')
  return { url, text, message: `Made for ${company.name}. Send the link or paste the text from your own email. It works for ${SUMMARY_DAYS} days; switch it off any time under Partner views.` }
}
