import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { readableTextOn } from '@/lib/higher-ed/branding'
import { InstitutionMark } from '@/components/higher-ed/InstitutionMark'
import { EmployerConfirmForm } from '@/components/workforce/EmployerConfirmForm'
import { findEmployerConfirmation } from '@/lib/workforce/move-verification-data'
import { isEmployerAnswer, monthLabel } from '@/lib/workforce/move-verification'

export const metadata: Metadata = { robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

// An employer's one-click confirmation that a person started (staff asked for it, with the person's agreement). Signed link, no
// login; the answer is recorded on "Send my answer", never on page load.
export default async function EmployerConfirmPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ sig?: string; a?: string }> }) {
  const { slug, id } = await params
  const { sig, a } = await searchParams
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { name: true, programBrandName: true, logoUrl: true, accentColor: true } })
  if (!inst) notFound()
  const row = await findEmployerConfirmation(slug, id, sig)
  const org = inst.programBrandName ?? inst.name
  const accent = inst.accentColor ?? '#2e7d5b'
  const month = monthLabel(row?.startMonth)
  const first = row?.member.firstName ?? 'your new hire'
  return (
    <div className="min-h-screen bg-background" style={{ ['--primary' as string]: accent, ['--primary-foreground' as string]: readableTextOn(accent) }}>
      <main className="mx-auto max-w-xl space-y-6 px-4 py-10">
        <div className="flex items-center gap-3">
          <InstitutionMark name={inst.name} logoUrl={inst.logoUrl} />
          <p className="font-semibold">{org}</p>
        </div>
        {row ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">Can you confirm {first} started{month ? ` on about ${month}` : ''}?</h1>
            <EmployerConfirmForm slug={slug} id={id} sig={sig!} initial={isEmployerAnswer(a) ? a : null} />
            <p className="text-xs text-muted-foreground">{org} counts confirmed hires, in total, in its report to the state. No names are reported.</p>
          </>
        ) : (
          <p className="text-sm">This confirmation link isn&apos;t valid any more. Reply to the email and {org} will send a new one.</p>
        )}
        <p className="text-xs text-muted-foreground">powered by NextChapter</p>
      </main>
    </div>
  )
}
