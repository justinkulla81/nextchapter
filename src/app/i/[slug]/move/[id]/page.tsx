import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { readableTextOn } from '@/lib/higher-ed/branding'
import { InstitutionMark } from '@/components/higher-ed/InstitutionMark'
import { MoverAnswerForm } from '@/components/workforce/MoverAnswerForm'
import { findMoverForAnswer, moveRegionFor } from '@/lib/workforce/move-verification-data'
import { consentLine, countyValue, isJobAnswer, isMovedAnswer } from '@/lib/workforce/move-verification'

export const metadata: Metadata = { robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

// Landing from a mover check-in email (src/lib/workforce/move-verification.ts). The answers clicked in the email are preselected;
// nothing is recorded until "Send my answers". No login: the link is signed.
export default async function MoverCheckInPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ sig?: string; moved?: string; job?: string }> }) {
  const { slug, id } = await params
  const { sig, moved, job } = await searchParams
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { name: true, programBrandName: true, logoUrl: true, accentColor: true, profile: true } })
  if (!inst) notFound()
  const row = await findMoverForAnswer(slug, id, sig)
  const org = inst.programBrandName ?? inst.name
  const accent = inst.accentColor ?? '#2e7d5b'
  const region = moveRegionFor(inst)
  return (
    <div className="min-h-screen bg-background" style={{ ['--primary' as string]: accent, ['--primary-foreground' as string]: readableTextOn(accent) }}>
      <main className="mx-auto max-w-xl space-y-6 px-4 py-10">
        <div className="flex items-center gap-3">
          <InstitutionMark name={inst.name} logoUrl={inst.logoUrl} />
          <p className="font-semibold">{org}</p>
        </div>
        {row ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{row.member.firstName ? `${row.member.firstName}, did you make the move?` : 'Did you make the move?'}</h1>
            <MoverAnswerForm
              slug={slug}
              id={id}
              sig={sig!}
              org={org}
              regionName={region.name}
              counties={region.counties.map((c) => ({ value: countyValue(c), label: `${c.name}, ${c.state}` }))}
              initial={{
                moved: isMovedAnswer(moved) ? moved : isMovedAnswer(row.moved) ? row.moved : null,
                job: isJobAnswer(job) ? job : isJobAnswer(row.job) ? row.job : null,
                zip: row.newZip ?? '',
                county: row.newState && row.newCounty ? `${row.newState}:${row.newCounty}` : '',
                employer: row.employer ?? '',
                startMonth: row.startMonth ?? '',
                employerConsent: row.employerConsent,
              }}
            />
            <p className="text-xs text-muted-foreground">{consentLine(org)} You can change an answer any time from the same link.</p>
          </>
        ) : (
          <p className="text-sm">This check-in link isn&apos;t valid any more. Reply to the email and {org} will send a new one.</p>
        )}
        <p className="text-xs text-muted-foreground">powered by NextChapter</p>
      </main>
    </div>
  )
}
