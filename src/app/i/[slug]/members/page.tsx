import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { readableTextOn } from '@/lib/higher-ed/branding'
import { InstitutionMark } from '@/components/higher-ed/InstitutionMark'
import { NextStepBox } from '@/components/capture/NextStepBox'
import { MemberDirectory } from '@/components/employer-plans/MemberDirectory'
import { memberDirectory } from '@/lib/employer/hiring-plan-server'
import { readEmployerPlanSettings } from '@/lib/workforce/chamber-rules'
import { regionForOrg } from '@/lib/regions/region-org'
import { regionJobsByEmployer } from '@/lib/regions/region-board-server'
import { employerKey } from '@/lib/regions/board-owner'

// An organization's public member directory (owner, 2026-12-21): its member companies, sponsors first. On only when the organization
// turns it on (Talent Hub › Employer plans); a demo always shows it and is never indexed. One registration ask: the NextStepBox.
// Data use: one Institution row, then the member list held ten minutes per instance (memberDirectory, at most 1,000 narrow rows), and
// each member's open jobs counted from the region board's shared snapshot (no read of its own).

async function load(slug: string) {
  return prisma.institution.findUnique({ where: { slug }, select: { id: true, name: true, programBrandName: true, logoUrl: true, accentColor: true, isDemo: true, enabledFeatures: true } })
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const inst = await load((await params).slug)
  if (!inst) return {}
  const name = inst.programBrandName ?? inst.name
  return {
    title: `${name} members`,
    description: `The companies that are members of ${name}.`,
    robots: inst.isDemo || !readEmployerPlanSettings(inst.enabledFeatures).directory ? { index: false, follow: false } : undefined,
  }
}

export default async function MemberDirectoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const inst = await load(slug)
  if (!inst || (!inst.isDemo && !readEmployerPlanSettings(inst.enabledFeatures).directory)) notFound()
  // Each member's open jobs on the region board: counted from the board's shared snapshot (held an hour), no read of its own.
  const region = regionForOrg(inst.enabledFeatures)
  const [listed, jobsBy] = await Promise.all([memberDirectory(inst.id), region ? regionJobsByEmployer(region).catch(() => null) : Promise.resolve(null)])
  const entries = listed.map((e) => ({ ...e, openJobs: jobsBy ? jobsBy.get(employerKey(e.name)) ?? 0 : null }))
  const name = inst.programBrandName ?? inst.name
  const accent = inst.accentColor ?? '#2e7d5b'
  return (
    <div className="min-h-screen bg-background" style={{ ['--primary' as string]: accent, ['--primary-foreground' as string]: readableTextOn(accent) }}>
      {inst.isDemo && (
        <div role="note" className="bg-warn/25 px-4 py-2 text-center text-sm font-medium text-foreground">
          Demo. Everything here is sample data.
        </div>
      )}
      <main className="mx-auto max-w-4xl space-y-8 px-4 py-10">
        <div className="flex items-center gap-3">
          <InstitutionMark name={inst.name} logoUrl={inst.logoUrl} />
          <p className="font-semibold">{name}</p>
        </div>
        <section className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">{name} members</h1>
          <p className="max-w-2xl text-muted-foreground">The companies that are members of {name}. Featured members come first.</p>
        </section>
        <MemberDirectory slug={slug} orgName={name} entries={entries} />
        <NextStepBox audience="seeker" slug={`members_${slug}`} />
        <p className="text-xs text-muted-foreground">Powered by NextChapter</p>
      </main>
    </div>
  )
}
