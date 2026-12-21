import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { planAllows } from '@/lib/employer/hiring-plans'
import { planOf } from '@/lib/employer/hiring-plan-server'
import { careersPage } from '@/lib/employer/pro-tools-server'
import { CareersPublicView } from '@/components/employer-plans/CareersPublicView'
import { heldFeatureOn } from '@/lib/workforce/held-features'

// A member company's careers page on its organization's site (Hiring, owner 2026-12-21; Hiring Pro was folded into Hiring): its logo, colour and intro, and its open
// jobs (public jobs link to their job page; jobs its own job system brought in link to its listing). Shown once the company publishes
// it; a demo shows it for every company and is never indexed. One registration ask: the NextStepBox.
// Data use: one Institution row, one plan row, then the page held ten minutes per instance (careersPage, at most 50 narrow job rows).

type Params = { params: Promise<{ slug: string; company: string }> }

async function load(slug: string, company: string) {
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { id: true, name: true, programBrandName: true, logoUrl: true, isDemo: true, enabledFeatures: true } })
  // On hold (src/lib/workforce/held-features.ts) until the organization turns it on.
  if (!inst || !heldFeatureOn(inst.enabledFeatures, 'proCareersPage')) return null
  const page = await careersPage(inst.id, company)
  if (!page) return null
  const plan = await planOf(page.company.id, inst.isDemo)
  const live = planAllows(plan.plan, 'branded_careers') && page.settings.careersPublished
  if (!live && !inst.isDemo) return null
  return { inst, page }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, company } = await params
  const d = await load(slug, company)
  if (!d) return {}
  const org = d.inst.programBrandName ?? d.inst.name
  return {
    title: `Careers at ${d.page.company.name}`,
    description: d.page.settings.careersIntro?.slice(0, 155) ?? `Open jobs at ${d.page.company.name}, a member of ${org}.`,
    robots: d.inst.isDemo ? { index: false, follow: false } : undefined,
  }
}

export default async function CompanyCareersPage({ params }: Params) {
  const { slug, company } = await params
  const d = await load(slug, company)
  if (!d) notFound()
  const { inst, page } = d
  return (
    <CareersPublicView
      slug={slug}
      orgName={inst.programBrandName ?? inst.name}
      instName={inst.name}
      instLogoUrl={inst.logoUrl}
      isDemo={inst.isDemo}
      brandColor={page.settings.brandColor}
      intro={page.settings.careersIntro}
      company={page.company}
      jobs={page.jobs}
    />
  )
}
