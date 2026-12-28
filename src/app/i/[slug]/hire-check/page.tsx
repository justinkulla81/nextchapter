import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { readableTextOn } from '@/lib/higher-ed/branding'
import { InstitutionMark } from '@/components/higher-ed/InstitutionMark'
import { HireCheckForm } from '@/components/workforce/HireCheckForm'
import { hireCheckFor } from '@/lib/regions/apply-confirm-server'
import { hireCheckQuestion } from '@/lib/regions/apply-confirm'
import { monthLabel } from '@/lib/workforce/move-verification'

export const metadata: Metadata = { robots: { index: false, follow: false }, title: { absolute: 'Did you hire through the board?' } }
export const dynamic = 'force-dynamic'

// A member employer's answer to the monthly mover note's "Did you hire anyone through the <org> board?" (src/lib/regions/apply-confirm.ts).
// Signed link, no login; recorded on "Send my answer", never on page load. A Yes names the job and, if they pick one, the person
// from the people they were introduced to; that person counts once as an employer-confirmed hire in the organization's report.
export default async function HireCheckPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string; a?: string }> }) {
  const { slug } = await params
  const { t, a } = await searchParams
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { name: true, programBrandName: true, logoUrl: true, accentColor: true } })
  if (!inst) notFound()
  const page = await hireCheckFor(slug, t)
  const org = inst.programBrandName ?? inst.name
  const accent = inst.accentColor ?? '#2e7d5b'
  return (
    <div className="min-h-screen bg-background" style={{ ['--primary' as string]: accent, ['--primary-foreground' as string]: readableTextOn(accent) }}>
      <main className="mx-auto max-w-xl space-y-6 px-4 py-10">
        <div className="flex items-center gap-3">
          <InstitutionMark name={inst.name} logoUrl={inst.logoUrl} />
          <p className="font-semibold">{org}</p>
        </div>
        {page && t ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{hireCheckQuestion(org, monthLabel(page.month) ?? page.month)}</h1>
            <p className="text-sm text-muted-foreground">For {page.companyName}.{page.answered.yes > 0 ? ` You told us about ${page.answered.yes} ${page.answered.yes === 1 ? 'hire' : 'hires'} for this month already; send another for each new one.` : ''}</p>
            <HireCheckForm slug={slug} token={t} initial={a === 'no' ? 'no' : a === 'yes' ? 'yes' : null} jobs={page.jobs} people={page.people} />
            <p className="text-xs text-muted-foreground">{org} counts hires, in total, in its report to the state. No names are reported.</p>
          </>
        ) : (
          <p className="text-sm">This link isn&apos;t valid any more. Next month&apos;s note will carry a new one, or reply to the email.</p>
        )}
        <p className="text-xs text-muted-foreground">powered by NextChapter</p>
      </main>
    </div>
  )
}
