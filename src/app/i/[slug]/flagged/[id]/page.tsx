import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { readableTextOn } from '@/lib/higher-ed/branding'
import { InstitutionMark } from '@/components/higher-ed/InstitutionMark'
import { flaggedDossier } from '@/lib/get-noticed/server'
import { FlaggedDossierView } from '@/components/employer-plans/FlaggedDossierView'
import { SeenBeacon } from './SeenBeacon'

export const metadata: Metadata = { robots: { index: false, follow: false }, title: { absolute: 'Candidate profile' } }
export const dynamic = 'force-dynamic'

// A member employer's signed link to the Dossier of someone from the board who applied in the employer's own system and chose to
// share it with this one company (Get noticed, src/lib/get-noticed/). No login. The link stops working when the person stops
// sharing, or 90 days after they flagged it. Opening it in a browser marks it Seen.
export default async function FlaggedDossierPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ s?: string }> }) {
  const { slug, id } = await params
  const { s } = await searchParams
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { name: true, programBrandName: true, logoUrl: true, accentColor: true } })
  if (!inst) notFound()
  const d = await flaggedDossier(slug, id, s)
  const org = inst.programBrandName ?? inst.name
  const accent = inst.accentColor ?? '#2e7d5b'
  return (
    <div className="min-h-screen bg-background" style={{ ['--primary' as string]: accent, ['--primary-foreground' as string]: readableTextOn(accent) }}>
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
        <div className="flex items-center gap-3">
          <InstitutionMark name={inst.name} logoUrl={inst.logoUrl} />
          <p className="font-semibold">{org}</p>
        </div>
        {d ? (
          <>
            <FlaggedDossierView d={{ ...d, appliedAt: d.appliedAt.toISOString() }} org={org} />
            <SeenBeacon slug={slug} id={id} sig={s!} first={!d.seenAt} />
          </>
        ) : (
          <div className="space-y-2">
            <h1 className="text-xl font-semibold">This candidate profile isn&apos;t shared any more</h1>
            <p className="text-sm text-muted-foreground">The person stopped sharing it, or the link is older than 90 days. Applicants who share their profile with you appear in your applicant tracker on {org}&apos;s portal.</p>
          </div>
        )}
        <p className="text-xs text-muted-foreground">powered by NextChapter</p>
      </main>
    </div>
  )
}
