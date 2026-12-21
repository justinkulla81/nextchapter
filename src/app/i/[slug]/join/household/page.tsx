import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { readableTextOn } from '@/lib/higher-ed/branding'
import { householdByToken } from '@/lib/workforce/household'
import { InstitutionMark } from '@/components/higher-ed/InstitutionMark'
import { HouseholdSignUpForm } from '@/components/higher-ed/HouseholdSignUpForm'

export const metadata: Metadata = { robots: { index: false, follow: false } }

// The link a participant shares with a partner who also needs a job (src/lib/workforce/household.ts). The partner signs
// up with name and email, then creates their account the usual way and is counted in the same household.
export default async function HouseholdJoinPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string }> }) {
  const { slug } = await params
  const { t } = await searchParams
  const h = t ? await householdByToken(slug, t) : null
  if (!h) notFound()
  const brand = h.inst.programBrandName ?? h.inst.name
  const accent = h.inst.accentColor ?? '#2e7d5b'
  return (
    <div className="min-h-screen bg-background" style={{ ['--primary' as string]: accent, ['--primary-foreground' as string]: readableTextOn(accent) }}>
      <main className="mx-auto max-w-xl space-y-6 px-4 py-10">
        <div className="flex items-center gap-3">
          <InstitutionMark name={h.inst.name} logoUrl={h.inst.logoUrl} />
          <p className="font-semibold">{brand}</p>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{h.inviterFirstName ? `${h.inviterFirstName} saved you a spot` : 'Your partner saved you a spot'}</h1>
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li>Free help finding work here: a clear read on the local job market and a plan for each week.</li>
          <li>Local employers first, and coaching when you want it.</li>
          <li>You sign up as one household, so {brand} can help you both.</li>
        </ul>
        <HouseholdSignUpForm slug={slug} token={t!} orgName={brand} />
        <p className="text-xs text-muted-foreground">
          Your search stays yours: {h.inst.name} sees only what you choose to share. powered by NextChapter
        </p>
      </main>
    </div>
  )
}
