import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { regionBoardPath, regionBySlug } from '@/lib/regions/regions'
import { askForPage } from '@/lib/regions/apply-confirm-server'
import { SubscriberApplyAnswer } from '@/components/regions/SubscriberApplyAnswer'

export const metadata: Metadata = { title: 'Did you apply?', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

// The weekly region job alert's "Did you apply to <job>?" (src/lib/regions/apply-confirm.ts) opens here. A signed link, no login;
// the answer is saved on the button, never on opening the link. One headline, one primary action (the answer picked in the email).
export default async function SubscriberApplyPage({ params, searchParams }: { params: Promise<{ region: string }>; searchParams: Promise<{ t?: string; a?: string }> }) {
  const region = regionBySlug((await params).region)
  if (!region) notFound()
  const { t, a } = await searchParams
  const ask = await askForPage(t)
  const board = regionBoardPath(region.slug)
  return (
    <main className="mx-auto max-w-xl space-y-6 px-4 py-12">
      <p className="text-sm font-semibold">{region.orgName} · {region.name} jobs</p>
      {ask && t ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">Did you apply to {ask.job}?</h1>
          <SubscriberApplyAnswer token={t} picked={a === 'no' ? 'no' : 'yes'} answered={ask.answer === 'yes' || ask.answer === 'no' ? ask.answer : null} boardHref={board} />
          <p className="text-xs text-muted-foreground">{region.orgName} counts these answers, in total, in its reports. No names are reported.</p>
        </>
      ) : (
        <div className="space-y-2">
          <h1 className="text-xl font-semibold">This link has expired</h1>
          <p className="text-sm text-muted-foreground">Your next job email will ask again if there is anything to ask.</p>
          <Link href={board} className="text-sm font-medium text-primary underline underline-offset-4">See jobs in {region.name}</Link>
        </div>
      )}
    </main>
  )
}
